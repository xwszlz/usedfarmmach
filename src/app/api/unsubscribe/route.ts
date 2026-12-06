/**
 * GET /api/unsubscribe?email=xxx&token=xxx
 *
 * 一键退订（无需登录）：HMAC token 校验通过后把 Subscriber.isActive 置 false。
 * token 由 cron 群发时用 SUBSCRIBER_UNSUBSCRIBE_SECRET 派生，邮件底部带链接。
 *
 * 防滥用：
 * - token 错/缺失 → 不泄露邮箱是否存在，统一回中性页面；
 * - 只对 com-home 生效（小程序来源由 .cn 另行处理）；
 * - 幂等：重复点击返回同样的成功页。
 */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { verifyUnsubscribeToken } from "@/lib/subscriber-digest";

export const dynamic = "force-dynamic";

function page(title: string, message: string, ok: boolean): NextResponse {
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<title>${title}</title></head><body style="font-family:Arial,sans-serif;max-width:560px;margin:60px auto;padding:24px;color:#111827;">` +
    `<h2 style="color:${ok ? "#16803c" : "#E34D2D"};">${title}</h2><p>${message}</p>` +
    `<p style="color:#9ca3af;font-size:12px;margin-top:32px;">UsedFarmMach · usedfarmmach.com</p>` +
    `</body></html>`;
  return new NextResponse(html, {
    status: ok ? 200 : 400,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

export async function GET(request: NextRequest) {
  const email = (request.nextUrl.searchParams.get("email") || "").trim().toLowerCase();
  const token = request.nextUrl.searchParams.get("token") || "";

  if (!email || !token || !verifyUnsubscribeToken(email, token)) {
    return page(
      "Unsubscribe link invalid",
      "This unsubscribe link is invalid or has expired. Please contact support if you need help.",
      false
    );
  }

  try {
    const sub = await prisma.subscriber.findUnique({ where: { email } });
    if (sub && sub.isActive) {
      await prisma.subscriber.update({
        where: { email },
        data: { isActive: false },
      });
    }
    // 无论邮箱是否存在/是否已退订，都回成功页（不泄露订阅状态）
    return page(
      "You have been unsubscribed",
      "You will no longer receive the UsedFarmMach weekly market digest. " +
        "You can re-subscribe any time on our homepage.",
      true
    );
  } catch (err: any) {
    console.error("[unsubscribe] 退订写入失败:", err);
    return page(
      "Something went wrong",
      "We could not complete your unsubscribe request. Please try again later.",
      false
    );
  }
}
