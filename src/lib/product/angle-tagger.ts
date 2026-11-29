/**
 * 发布/补图后的异步角度识别 —— 给新上传的图片回填 angleLabel。
 *
 * 设计原则（务必保持）：
 *   1. 纯 fire-and-forget：本模块所有失败都被吞掉（记日志），绝不抛给调用方，
 *      更不能阻塞发布/补图响应。调用方只管 `fireAngleTagging(ids)` 不用 await。
 *   2. Node-only：依赖 @/lib/net/ssrf-guard（node:net / node:dns），
 *      不得被任何 "use client" 组件引用。
 *   3. 复用全站 AI 统一出口 chatCompletionDoubao + 安全下载 downloadGuardedImage，
 *      不新造 HTTP/鉴权/代理逻辑（.cn 境内直连、.com 代理均由 ark-client 处理）。
 *   4. 相对路径 URL（/uploads/...）没有 host，视觉模型必 400 —— 直接跳过，
 *      这是此前 104 张图识别失败的根因，不要在重试里浪费额度。
 *
 * 模型输出的角度标签与发布页 PHOTO_SUGGESTIONS 的 12 类保持一致。
 */
import { chatCompletionDoubao, getArkVisionModelId } from "@/lib/ai/ark-client";
import { downloadGuardedImage } from "@/lib/net/download-image";
import { MAX_IMAGE_BYTES } from "@/lib/net/ssrf-guard";
import { prisma } from "@/lib/db";

/** 与发布页 PHOTO_SUGGESTIONS / 审计口径一致的 12 类角度 */
export const PHOTO_ANGLES = [
  "整机全貌", "型号铭牌", "驾驶室", "发动机舱",
  "作业机构", "轮胎/底盘", "后视图", "仪表盘",
  "割台/附件", "侧面全身", "细节特写", "损伤部位",
] as const;

const ANGLE_PROMPT = `你是二手农机图片分类员。只看这一张图，判断它主要拍摄的是以下哪个角度。
只输出一个 JSON 对象，不要任何其它文字、说明或 markdown 标记：
{"angle":"从[整机全貌,型号铭牌,驾驶室,发动机舱,作业机构,轮胎/底盘,后视图,仪表盘,割台/附件,侧面全身,细节特写,损伤部位]中选一个最贴合的","is_full_machine":true或false,"brand_visible":true或false,"note":"一句话理由"}
判定要点：整机全貌=能看清整台机器主体；型号铭牌=品牌LOGO或型号铭牌特写；仪表盘=小时表/仪表盘读数特写；损伤部位=局部破损锈蚀特写。若都不贴合，选最接近的一项。`;

const DATA_URI_RE = /^data:image\//i;

async function toDataUrl(imageUrl: string): Promise<string | null> {
  const raw = imageUrl.trim();
  if (DATA_URI_RE.test(raw)) return raw;
  // 相对路径 / 无 scheme：视觉模型无法抓取，直接跳过（不重试、不烧额度）
  if (!/^https?:\/\//i.test(raw)) return null;
  try {
    const { buffer, contentType } = await downloadGuardedImage(raw, { maxBytes: MAX_IMAGE_BYTES });
    const mime = contentType.split(";")[0].trim().toLowerCase();
    return `data:${mime.startsWith("image/") ? mime : "image/jpeg"};base64,${buffer.toString("base64")}`;
  } catch {
    return null;
  }
}

interface TaggedAngle {
  angle: string;
  isFullMachine: boolean;
  brandVisible: boolean;
}

async function tagOne(imageUrl: string): Promise<TaggedAngle | null> {
  const dataUrl = await toDataUrl(imageUrl);
  if (!dataUrl) return null;
  try {
    const result = await chatCompletionDoubao({
      model: getArkVisionModelId(),
      maxTokens: 200,
      timeoutMs: 30_000,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: ANGLE_PROMPT },
            { type: "image_url", image_url: { url: dataUrl } },
          ],
        },
      ],
    });
    const text = (result.text || "").trim();
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start < 0 || end <= start) return null;
    const parsed = JSON.parse(text.slice(start, end + 1)) as {
      angle?: string;
      is_full_machine?: boolean;
      brand_visible?: boolean;
    };
    if (!parsed.angle || !(PHOTO_ANGLES as readonly string[]).includes(parsed.angle)) return null;
    return {
      angle: parsed.angle,
      isFullMachine: parsed.is_full_machine === true,
      brandVisible: parsed.brand_visible === true,
    };
  } catch {
    return null;
  }
}

/**
 * 把产品已识别为「仪表盘」的图挪到第 3 位（sortOrder = 1）。
 * 排序口径（全站统一按 sortOrder ASC）：封面 -1 → 第 2 张 0 → 第 3 张 1 → …
 *
 * 修复记录（2026-11-29）：旧实现把仪表盘设为 -2 并把 >= -2 的图整体 +1，
 * 这有两个错误：① -2 < -1，仪表盘会排到封面前面成为第 1 张；
 * ② 封面 -1 被 +1 变成 0，isPrimary 图失去首位。
 * 新实现只后移 >= 1 的图，封面(-1) 与第 2 张(0) 均不动。
 */
async function promoteDashboardImage(productId: string, imageId: string): Promise<void> {
  // 封面本身若被识别为仪表盘，不挪动，避免破坏 isPrimary 的首位。
  const dashboard = await prisma.productImage.findUnique({
    where: { id: imageId },
    select: { isPrimary: true, sortOrder: true },
  });
  if (!dashboard || dashboard.isPrimary) return;

  // 把原本在第 3 位及之后的图整体后移一位，给仪表盘腾出 sortOrder = 1。
  await prisma.$executeRaw`
    UPDATE "ProductImage" SET "sortOrder" = "sortOrder" + 1
    WHERE "productId" = ${productId} AND "sortOrder" >= 1 AND "id" <> ${imageId}
  `;
  await prisma.$executeRaw`
    UPDATE "ProductImage" SET "sortOrder" = 1 WHERE "id" = ${imageId}
  `;
}

/**
 * fire-and-forget 入口：给指定图片补角度标签。
 * 成功识别出仪表盘的图会被挪到第 3 位（sortOrder=1，封面 -1 与第 2 张 0 不受影响）。
 * 全部异常内部吞掉，绝不影响调用方的发布/补图流程。
 */
export function fireAngleTagging(imageIds: string[]): void {
  if (!imageIds.length) return;
  void (async () => {
    for (const id of imageIds) {
      try {
        const image = await prisma.productImage.findUnique({
          where: { id },
          select: { id: true, url: true, productId: true, angleLabel: true },
        });
        if (!image || image.angleLabel) continue; // 已打标不重复烧额度
        const tagged = await tagOne(image.url);
        if (!tagged) continue;
        await prisma.productImage.update({
          where: { id },
          data: { angleLabel: tagged.angle },
        });
        if (tagged.angle === "仪表盘") {
          await promoteDashboardImage(image.productId, id);
        }
      } catch (err) {
        console.error(`[angle-tagger] 跳过图片 ${id}:`, err instanceof Error ? err.message : String(err));
      }
    }
  })();
}
