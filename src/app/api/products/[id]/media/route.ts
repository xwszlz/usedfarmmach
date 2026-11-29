/**
 * 产品媒体管理 API — 添加图片/视频到已有产品
 * POST /api/products/[id]/media
 *
 * 请求格式: multipart/form-data
 *   - type: "image" | "video"
 *   - files: 一个或多个文件
 *
 * 权限（2026-10-29 调整）：产品 owner（发布者本人）或 admin / super_admin / editor。
 * 普通卖家可以给自己的产品补图补视频；editor 可对全站任意产品操作。
 */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { verifyToken, getTokenFromHeaders } from "@/lib/auth";
import { uploadBufferToOSS } from "@/lib/oss-upload";
import { createHash, randomUUID } from "crypto";
import {
  checkProductEditPermission,
  describeEditDenial,
} from "@/lib/product-edit-auth";
import {
  fireVideoModeration,
  MAX_VIDEOS_PER_PRODUCT,
  MAX_VIDEO_DURATION_SECONDS,
} from "@/lib/content-moderation";
import { fireAngleTagging } from "@/lib/product/angle-tagger";

async function authorize(req: NextRequest, productId: string) {
  const token = getTokenFromHeaders(req.headers);
  if (!token) {
    return { ok: false as const, status: 401, error: "请先登录" };
  }
  const payload = verifyToken(token);
  if (!payload) {
    return { ok: false as const, status: 401, error: "Token 无效" };
  }
  const permission = await checkProductEditPermission(payload.userId, productId);
  if (permission.outcome === "not_found") {
    return { ok: false as const, status: 404, error: describeEditDenial(permission) };
  }
  if (!permission.allowed) {
    return { ok: false as const, status: 403, error: describeEditDenial(permission) };
  }
  return { ok: true as const, payload, permission };
}

const MIME_MAP: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/bmp": "bmp",
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
};

function getExtension(mimeType: string): string {
  return MIME_MAP[mimeType] || "bin";
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await authorize(request, (await params).id);
  if (!auth.ok) {
    return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  }

  try {
    const { id } = await params;
    const product = await prisma.product.findUnique({
      where: { id },
      select: { id: true, modelName: true },
    });
    if (!product) {
      return NextResponse.json({ success: false, error: "产品不存在" }, { status: 404 });
    }

    const formData = await request.formData();
    const type = formData.get("type") as string; // "image" | "video"
    const files = formData.getAll("files") as File[];

    if (!type || !["image", "video"].includes(type)) {
      return NextResponse.json({ success: false, error: "type 必须为 image 或 video" }, { status: 400 });
    }
    if (!files || files.length === 0) {
      return NextResponse.json({ success: false, error: "没有上传文件" }, { status: 400 });
    }

    const results: Array<{ id: string; url: string; name: string }> = [];
    const folder = `uploads/products/${id}`;
    const now = Math.floor(Date.now() / 1000);
    let skippedDuplicates = 0;

    // 视频数量上限：与发布主路对齐（规范每个产品最多 3 条）
    if (type === "video") {
      const existingVideos = await prisma.productVideo.count({ where: { productId: id } });
      if (existingVideos + files.length > MAX_VIDEOS_PER_PRODUCT) {
        return NextResponse.json(
          { success: false, error: `每个产品最多 ${MAX_VIDEOS_PER_PRODUCT} 个视频，当前已有 ${existingVideos} 个，本次上传 ${files.length} 个`, code: "TOO_MANY_VIDEOS" },
          { status: 400 }
        );
      }
    }

    // 图片去重基准：库内已有 URL + 本次上传内容哈希（同一张图选两次只留一张）
    const existingImageUrls = type === "image"
      ? new Set((await prisma.productImage.findMany({ where: { productId: id }, select: { url: true } })).map((r) => r.url))
      : new Set<string>();
    const seenHashes = new Set<string>();
    const existingImages = type === "image"
      ? await prisma.productImage.count({ where: { productId: id } })
      : 0;
    const savedVideoRecords: { id: string; url: string }[] = [];
    const newImageIds: string[] = [];

    // 可选：前端若能读出视频时长就传 videoDurations（与发布主路一致），
    // 传了则校验上限并入库；没传保持 null，不阻塞上传。
    const durationsRaw = formData.get("videoDurations")?.toString();
    let durations: number[] = [];
    if (durationsRaw) {
      try { durations = JSON.parse(durationsRaw); } catch { /* 无效则忽略 */ }
    }
    if (durations.some((d) => typeof d === "number" && d > MAX_VIDEO_DURATION_SECONDS)) {
      return NextResponse.json(
        { success: false, error: `视频时长不能超过 ${MAX_VIDEO_DURATION_SECONDS} 秒`, code: "VIDEO_TOO_LONG" },
        { status: 400 }
      );
    }

    for (const file of files) {
      const buffer = Buffer.from(await file.arrayBuffer());

      if (type === "image") {
        const hash = createHash("sha256").update(buffer).digest("hex");
        if (seenHashes.has(hash)) {
          skippedDuplicates++;
          continue;
        }
        seenHashes.add(hash);
      }

      const ext = getExtension(file.type);
      const ossKey = `${folder}/${randomUUID()}.${ext}`;

      // 完整 HTTPS URL（uploadBufferToOSS 已保证 https + OSS 域名）。
      // 不要退回 `/${ossKey}` 相对路径：视觉识别/AI 估值会把它喂给服务端抓取，
      // 相对路径没有 host 直接 HTTP 400，这是此前 104 张图识别失败的根因。
      const url = await uploadBufferToOSS(ossKey, buffer, file.type);

      if (type === "image") {
        if (existingImageUrls.has(url)) {
          skippedDuplicates++;
          continue;
        }
        existingImageUrls.add(url);
        const isPrimary = existingImages + results.length === 0;
        const img = await prisma.productImage.create({
          data: {
            productId: id,
            url, // 完整 OSS URL（与发布主路 seller/products 一致）
            isPrimary,
            sortOrder: now + results.length,
          },
        });
        results.push({ id: img.id, url: img.url, name: file.name });
        newImageIds.push(img.id);
      } else {
        const vid = await prisma.productVideo.create({
          data: {
            productId: id,
            url, // 完整 OSS URL
            sortOrder: now + results.length,
            duration: typeof durations[results.length] === "number" ? durations[results.length] : null,
            moderationStatus: "pending",
          },
        });
        savedVideoRecords.push({ id: vid.id, url });
        results.push({ id: vid.id, url: vid.url, name: file.name });
      }
    }

    // 补视频触发内容审核、补图触发异步角度回填（均 fire-and-forget，不阻塞响应）
    if (savedVideoRecords.length > 0) fireVideoModeration(savedVideoRecords);
    if (newImageIds.length > 0) fireAngleTagging(newImageIds);

    return NextResponse.json({
      success: true,
      message: `成功上传 ${results.length} 个${type === "image" ? "图片" : "视频"}${skippedDuplicates > 0 ? `，跳过 ${skippedDuplicates} 个重复文件` : ""}`,
      data: results,
      skippedDuplicates,
    });
  } catch (error) {
    console.error("[products/media] upload error:", error);
    return NextResponse.json(
      { success: false, error: "上传失败" },
      { status: 500 }
    );
  }
}
