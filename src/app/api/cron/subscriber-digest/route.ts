/**
 * GET /api/cron/subscriber-digest?token=CRON_API_KEY
 *
 * Vercel Cron 入口：每周一向 com-home 订阅者群发上周《市场情报周报》。
 * 只发 source="com-home" 且 isActive=true（小程序来源由 .cn SES 另行处理，本路由不碰）。
 *
 * 幂等：按 (email, weekKey) 写 SubscriberSendLog；重跑时已发的直接跳过，不会重复投递。
 * 数据不出境边界：本路由仅在 .com（Vercel + Neon + Resend）运行，SITE!==com 时拒绝执行。
 */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import {
  isDomesticEmail,
  hasDomesticSmtpCredentials,
  createDomesticProvider,
} from "@/lib/email/domestic-routing";
import { matchInternalApiKey } from "@/lib/internal-api-key-auth";
import {
  buildWeeklyDigest,
  buildDigestEmail,
  signUnsubscribeToken,
} from "@/lib/subscriber-digest";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** 与 daily-report 完全一致的 fail-closed 鉴权：绝不设默认密钥兜底 */
function resolveValidTokens(): string[] {
  return [process.env.CRON_API_KEY, process.env.CRON_SECRET].filter(
    (k): k is string => Boolean(k)
  );
}
function isValidToken(token: string): boolean {
  if (!token) return false;
  if (resolveValidTokens().includes(token)) return true;
  return matchInternalApiKey(token) !== null;
}
function extractToken(req: NextRequest): string {
  return (
    req.nextUrl.searchParams.get("token") ||
    req.headers.get("Authorization")?.replace("Bearer ", "") ||
    ""
  );
}

export async function GET(request: NextRequest) {
  // fail-closed：任何密钥都没配 → 500 拒绝（不可退化成万能钥匙）
  const cronTokens = resolveValidTokens();
  const internalConfigured = Boolean(
    process.env.INTERNAL_API_KEY || process.env.INTERNAL_API_KEY_PREVIOUS
  );
  if (cronTokens.length === 0 && !internalConfigured) {
    return NextResponse.json(
      { ok: false, error: "Server misconfigured: no cron secret configured" },
      { status: 500 }
    );
  }
  if (!isValidToken(extractToken(request))) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  // 站点边界：周报只属于 .com；.cn 构建产物里不该有这个路由生效
  if (process.env.SITE && process.env.SITE !== "com") {
    return NextResponse.json(
      { ok: false, error: "subscriber digest is com-only" },
      { status: 403 }
    );
  }

  // 退订密钥缺失 → 无法生成合规退订链接 → 整期拒发（GDPR/CAN-SPAM 要求退订可用）
  if (!process.env.SUBSCRIBER_UNSUBSCRIBE_SECRET) {
    return NextResponse.json(
      { ok: false, error: "SUBSCRIBER_UNSUBSCRIBE_SECRET is not configured" },
      { status: 500 }
    );
  }

  try {
    const now = new Date();
    const digest = await buildWeeklyDigest(now);
    if (!digest) {
      return NextResponse.json({ ok: true, sent: 0, skipped: 0, reason: "no active intel this week" });
    }

    // 只取 .com 首页订阅的活跃地址
    const subscribers = await prisma.subscriber.findMany({
      where: { isActive: true, source: "com-home" },
      select: { id: true, email: true },
      orderBy: { email: "asc" },
    });
    if (subscribers.length === 0) {
      return NextResponse.json({ ok: true, sent: 0, skipped: 0, reason: "no com-home subscribers" });
    }

    // 本期已发过的 email（幂等）：重跑跳过
    const alreadySent = await prisma.subscriberSendLog.findMany({
      where: { weekKey: digest.weekKey },
      select: { email: true },
    });
    const sentSet = new Set(alreadySent.map((r) => r.email));

    let sent = 0;
    let skipped = 0;
    let failed = 0;
    const origin =
      process.env.SITE_ORIGIN ||
      (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "https://www.usedfarmmach.com");

    for (const sub of subscribers) {
      if (sentSet.has(sub.email)) {
        skipped++;
        continue;
      }
      const token = signUnsubscribeToken(sub.email);
      if (!token) {
        // 理论到不了这里（上面已校验密钥），防御性跳过
        skipped++;
        continue;
      }
      const unsubUrl = `${origin}/api/unsubscribe?email=${encodeURIComponent(sub.email)}&token=${token}`;
      const mail = buildDigestEmail(digest, unsubUrl);
      let status = "sent";
      let provider = "unknown";
      let error: string | null = null;
      try {
        // A2 域名分流：国内邮箱走境内 SMTP（企业邮），其余走 Resend。
        // 判定只依赖收件域名（客观事实），不依赖用户 country（可伪造）。
        // 凭证缺失时 createDomesticProvider() 返回 console provider → fail-closed，
        // 绝不悄悄回退 Resend（与 SITE=cn 红线一致）。
        const domestic = isDomesticEmail(sub.email);
        if (domestic && hasDomesticSmtpCredentials()) {
          const p = createDomesticProvider();
          const result = await p.send({
            to: sub.email,
            subject: mail.subject,
            html: mail.html,
            text: mail.text,
          });
          provider = result.provider; // tencent_ses
          if (!result.id) { status = "failed"; error = "domestic provider returned no messageId"; }
        } else {
          // legacy 签名（无 template 字段）返回 boolean：true=真发出，false=降级/失败
          const ok = await sendEmail({ to: sub.email, subject: mail.subject, html: mail.html, text: mail.text });
          provider = ok ? "resend" : "console";
          if (!ok) { status = "failed"; error = "sendEmail returned false (console fallback / provider failure)"; }
        }
      } catch (err: any) {
        status = "failed";
        error = err?.message || String(err);
      }

      try {
        await prisma.subscriberSendLog.create({
          data: {
            email: sub.email,
            weekKey: digest.weekKey,
            status,
            provider,
            intelCount: digest.items.length,
            error: error ? error.slice(0, 500) : null,
          },
        });
      } catch (logErr: any) {
        // 唯一约束冲突（并发重跑）：视为已发，跳过
        if (String(logErr?.message || "").includes("Unique constraint")) {
          skipped++;
          continue;
        }
        console.error("[subscriber-digest] 写发送日志失败:", logErr);
      }

      if (status === "failed") failed++;
      else sent++;
    }

    return NextResponse.json({
      ok: true,
      weekKey: digest.weekKey,
      intelCount: digest.items.length,
      recipients: subscribers.length,
      sent,
      failed,
      skipped,
    });
  } catch (err: any) {
    console.error("[subscriber-digest] 群发失败:", err);
    return NextResponse.json(
      { ok: false, error: err?.message || String(err) },
      { status: 500 }
    );
  }
}
