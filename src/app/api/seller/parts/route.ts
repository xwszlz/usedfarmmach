/**
 * 卖家零部件发布 API
 *
 * POST /api/seller/parts
 * - 登录校验
 * - 卖家角色 + 已通过认证校验
 * - sku 唯一
 * - componentGroupId 存在且启用
 * - 图片外链 SSRF 防护
 * - 微信内容安全机审
 * - 发布即 isActive=true 直接上架，不进 admin 审核
 *
 * 口径：平台提供信息撮合与担保交易技术服务；卖家发布的零部件归卖家所有。
 * .cn 数据不出境：本路由只写本站 Prisma 库，不调用境外端点/SDK。
 */
import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { verifyToken, getTokenFromHeaders } from "@/lib/auth";
import { assertSafeImageUrls } from "@/lib/net/ssrf-guard";
import { checkContent, isBlocked, isReview } from "@/lib/wechat-sec-check";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const MAX_IMAGES = 12;

function getSeller(request: NextRequest) {
  const token = getTokenFromHeaders(request.headers);
  if (!token) return null;
  return verifyToken(token);
}

function asTrimmedString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export async function POST(request: NextRequest) {
  const seller = getSeller(request);
  if (!seller) {
    return NextResponse.json({ success: false, error: "请先登录" }, { status: 401 });
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: seller.userId },
      select: { id: true, role: true, isActive: true },
    });
    if (!user || !user.isActive) {
      return NextResponse.json({ success: false, error: "登录状态无效，请重新登录" }, { status: 401 });
    }
    if (user.role !== "seller" && user.role !== "admin") {
      return NextResponse.json({ success: false, error: "请先完成卖家认证" }, { status: 403 });
    }

    const approvedCert = await prisma.certification.findFirst({
      where: {
        userId: user.id,
        status: "approved",
        OR: [{ validUntil: null }, { validUntil: { gt: new Date() } }],
      },
      select: { id: true },
    });
    if (!approvedCert) {
      return NextResponse.json({ success: false, error: "请先完成卖家认证" }, { status: 403 });
    }

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json({ success: false, error: "请求格式错误" }, { status: 400 });
    }

    const sku = asTrimmedString(body.sku);
    const nameZh = asTrimmedString(body.nameZh);
    const nameEn = asTrimmedString(body.nameEn);
    const brand = asTrimmedString(body.brand);
    const oemNumber = asTrimmedString(body.oemNumber);
    const componentGroupId = asTrimmedString(body.componentGroupId);
    const description = asTrimmedString(body.description || body.descriptionZh);

    const priceRaw = body.price;
    const price = typeof priceRaw === "number" || typeof priceRaw === "string" ? Number(priceRaw) : NaN;

    if (!sku || !nameZh || !nameEn || !brand || !componentGroupId) {
      return NextResponse.json(
        { success: false, error: "请填写完整信息（SKU、中文名称、英文名称、品牌、零部件分类为必填）" },
        { status: 400 }
      );
    }
    if (!Number.isFinite(price) || price <= 0) {
      return NextResponse.json({ success: false, error: "价格必须是大于 0 的数字" }, { status: 400 });
    }

    let images: string[] = [];
    if (body.images !== undefined) {
      if (!Array.isArray(body.images) || body.images.some((u) => typeof u !== "string")) {
        return NextResponse.json({ success: false, error: "images 必须是字符串数组" }, { status: 400 });
      }
      images = [...new Set(body.images.map((u) => (u as string).trim()).filter(Boolean))];
      if (images.length > MAX_IMAGES) {
        return NextResponse.json(
          { success: false, error: `最多上传 ${MAX_IMAGES} 张图片` },
          { status: 400 }
        );
      }
      try {
        await assertSafeImageUrls(images);
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        return NextResponse.json(
          { success: false, error: `图片地址不被接受：${reason}`, code: "INVALID_IMAGE_URL" },
          { status: 400 }
        );
      }
    }

    const componentGroup = await prisma.componentGroup.findUnique({
      where: { id: componentGroupId },
      select: { id: true, isActive: true },
    });
    if (!componentGroup || !componentGroup.isActive) {
      return NextResponse.json(
        { success: false, error: "零部件分类不存在或已停用，请重新选择" },
        { status: 400 }
      );
    }

    const duplicate = await prisma.part.findUnique({ where: { sku }, select: { id: true } });
    if (duplicate) {
      return NextResponse.json(
        { success: false, error: "该 SKU 已存在，请勿重复发布", code: "DUPLICATE_SKU" },
        { status: 409 }
      );
    }

    const secTextParts = [sku, nameZh, nameEn, brand, oemNumber, description]
      .filter(Boolean)
      .join("\n");
    try {
      const { text: textResult, images: imageResult } = await checkContent(secTextParts, images);
      if (isBlocked(textResult.suggest) || isReview(textResult.suggest)) {
        return NextResponse.json(
          { success: false, error: "发布内容含违规信息，请修改后重试", code: "CONTENT_SECURITY_VIOLATION" },
          { status: 400 }
        );
      }
      if (!imageResult.allPass) {
        return NextResponse.json(
          { success: false, error: "图片含违规信息，请修改后重试", code: "CONTENT_SECURITY_VIOLATION" },
          { status: 400 }
        );
      }
    } catch (secErr) {
      console.error(
        "[seller/parts] 内容安全检测异常（阻断发布）:",
        secErr instanceof Error ? secErr.message : String(secErr)
      );
      return NextResponse.json(
        {
          success: false,
          error: "内容校验暂不可用，请稍后重试",
          code: "CONTENT_SECURITY_UNAVAILABLE",
        },
        { status: 503 }
      );
    }

    const part = await prisma.part.create({
      data: {
        sku,
        nameZh,
        nameEn,
        brand,
        oemNumber: oemNumber || null,
        componentGroupId,
        sellerId: user.id,
        price,
        currency: "CNY",
        stockStatus: "in_stock",
        images,
        descriptionZh: description || null,
        isActive: true,
        dataSource: "seller_published",
        dataQuality: "seller_published",
      },
    });

    return NextResponse.json({ success: true, data: part });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json(
        { success: false, error: "该 SKU 已存在，请勿重复发布", code: "DUPLICATE_SKU" },
        { status: 409 }
      );
    }
    console.error("[seller/parts] 发布失败:", error);
    return NextResponse.json({ success: false, error: "发布失败，请稍后重试" }, { status: 500 });
  }
}
