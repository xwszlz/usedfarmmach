/**
 * 订阅周报核心逻辑（.com 境外订阅者专用，服务端专用）
 *
 * 设计铁律：
 * 1. 内容从 MarketIntel 表读（不是 public/*.json）—— 只有 DB 里的卡经过灌库守卫过滤，
 *    且能在运行时把汇率占位符替换成实时牌价；public 旧文件里有写死牌价，绝不能取。
 * 2. 零写死牌价：正文保留 {{EUR/CNY}} 等占位符，发出前用 exchangeRateService 实时替换；
 *    替换失败时原样保留占位符并跳过该卡，绝不用硬编码牌价兜底。
 * 3. 只处理 source="com-home" 的活跃订阅者（小程序来源由 .cn SES 另行处理，本模块不碰）。
 * 4. 退订用 HMAC token，无需登录；密钥来自服务端环境变量，绝不硬编码。
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/db";
import { exchangeRateService } from "@/lib/services/exchange-rate-service";

// ===== 汇率占位符（与 src/app/api/intelligence/route.ts 完全同规则）=====
const FX_PLACEHOLDER_RE = /\{\{(EUR\/CNY|USD\/CNY|GBP\/CNY|EUR\/RUB|RATE_DATE)\}\}/g;
const HAS_FX_PLACEHOLDER_RE = /\{\{(?:EUR\/CNY|USD\/CNY|GBP\/CNY|EUR\/RUB|RATE_DATE)\}\}/;
// 写死牌价检测：命中即跳过该卡（防止历史漏网卡带数字牌价出境）
const HARDCODED_FX_RE = /(?:EUR|USD|GBP)\/(?:CNY|RUB)[^\d]{0,12}\d+[.,]\d+/i;

export function resolveFxPlaceholders(
  content: string,
  rates: Record<string, number>,
  dataAt: string
): string {
  return content.replace(FX_PLACEHOLDER_RE, (token, key: string) => {
    const inverse = (currency: string) => {
      const perCny = rates[currency];
      return typeof perCny === "number" && Number.isFinite(perCny) && perCny > 0
        ? 1 / perCny
        : null;
    };
    if (key === "RATE_DATE") {
      const at = new Date(dataAt);
      return Number.isNaN(at.getTime()) ? token : at.toISOString().slice(0, 10);
    }
    if (key === "EUR/RUB") {
      const eur = rates.EUR;
      const rub = rates.RUB;
      if (
        typeof eur !== "number" || typeof rub !== "number" ||
        !Number.isFinite(eur) || !Number.isFinite(rub) || eur <= 0 || rub <= 0
      ) return token;
      return (rub / eur).toFixed(2);
    }
    const value = inverse(key.split("/")[0]);
    return value === null ? token : value.toFixed(2);
  });
}

/**
 * 把 Markdown 文本清洗成单行纯文本摘要。
 * 情报卡的 detailedContent 含 ## 标题、| 表格 |、**加粗**、> 引用等标记，
 * 直接拼进邮件正文会出现 "## Cu" 这类被截断一半的标题。
 * 本函数只剥离标记，不改数字/占位符——零写死牌价与占位符替换逻辑保持原样。
 */
export function toPlainText(md: string): string {
  return String(md || "")
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(/^\s*#{1,6}\s*/, "")            // ## 标题
        .replace(/^\s*>\s?/, "")                  // > 引用
        .replace(/^\s*[-*+]\s+/, "")              // - 列表
        .replace(/^\s*\|/, "")                    // | 表格行首
        .replace(/\|/g, " ")                      // 表格内分隔
        .replace(/\*\*([^*]+)\*\*/g, "$1")        // **加粗**
        .replace(/_([^_]+)_/g, "$1")              // _斜体_
        .replace(/`([^`]+)`/g, "$1")              // `代码`
        .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")  // [文字](链接)
        .trim()
    )
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

/** 在词边界安全截断，避免把单词或 Markdown 标记切一半 */
export function safeTruncate(text: string, max: number): string {
  const value = String(text || "");
  if (value.length <= max) return value;
  const cut = value.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  const body = lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut;
  return body.trimEnd() + "…";
}

export interface DigestItem {
  icon: string;
  regionEn: string;
  textEn: string;
  date: string;
}

export interface WeeklyDigest {
  weekKey: string;      // YYYY-MM-DD（UTC 周一）
  weekStart: string;    // 展示用
  weekEnd: string;
  items: DigestItem[];
  rateDate: string | null;
}

/** 计算 UTC 周一为起点的周 key（幂等键）*/
export function computeWeekKey(now: Date = new Date()): string {
  const d = new Date(now);
  const day = d.getUTCDay(); // 0=Sun
  const diff = day === 0 ? -6 : 1 - day;
  d.setUTCDate(d.getUTCDate() + diff);
  return d.toISOString().slice(0, 10);
}

/**
 * 读取最近 7 天的活跃市场情报，运行时替换汇率占位符。
 * 返回 null 表示本期无可用内容（全部被过滤或库空），调用方应跳过发送。
 */
export async function buildWeeklyDigest(now: Date = new Date()): Promise<WeeklyDigest | null> {
  const since = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const raw = await prisma.marketIntel.findMany({
    where: { isActive: true, date: { gte: since, lte: now } },
    orderBy: [{ date: "desc" }, { sortOrder: "asc" }],
  });
  if (raw.length === 0) return null;

  // 仅在正文真的带占位符时才取汇率，失败时不回退写死牌价
  const needsFx = raw.some((item: any) =>
    [item.text, item.textEn, item.textRu, item.detailedContent, item.detailedContentEn]
      .some((c) => typeof c === "string" && HAS_FX_PLACEHOLDER_RE.test(c))
  );
  let rates: Record<string, number> | null = null;
  let dataAt = "";
  if (needsFx) {
    try {
      const all = await exchangeRateService.getAllRates();
      rates = all.rates;
      dataAt = all.dataAt;
    } catch (err) {
      console.error("[subscriber-digest] 汇率占位符替换失败，跳过受影响卡:", err);
    }
  }

  const items: DigestItem[] = [];
  for (const item of raw as any[]) {
    let textEn: string = item.textEn || item.text || "";
    const detailEn: string = item.detailedContentEn || item.detailedContent || "";
    const combined = `${textEn} ${detailEn}`.trim();
    // 零写死牌价：带数字牌价的卡一律跳过（检测范围含详情，保持原有守卫不变）
    if (HARDCODED_FX_RE.test(combined)) continue;
    // 占位符替换；若替换后仍残留占位符（汇率服务不可用）→ 整卡跳过，绝不发半成品
    if (rates && HAS_FX_PLACEHOLDER_RE.test(combined)) {
      const resolved = resolveFxPlaceholders(combined, rates, dataAt);
      if (HAS_FX_PLACEHOLDER_RE.test(resolved)) continue;
    } else if (HAS_FX_PLACEHOLDER_RE.test(combined)) {
      // 有占位符但没取到汇率 → 跳过
      continue;
    }
    // 正文只取 textEn 摘要；详情是 Markdown 表格，拼进正文会出现 "## Cu" 这类半截标题。
    // 汇率占位符仍需在正文里替换（正文可能自带 {{EUR/CNY}}），替换后再清洗 + 安全截断。
    if (rates) textEn = resolveFxPlaceholders(textEn, rates, dataAt);
    textEn = safeTruncate(toPlainText(textEn), 280);
    if (!textEn) continue;
    items.push({
      icon: item.icon || "📰",
      regionEn: item.regionEn || item.region || "Global",
      textEn,
      date: new Date(item.date).toISOString().slice(0, 10),
    });
  }

  if (items.length === 0) return null;
  const weekKey = computeWeekKey(now);
  return {
    weekKey,
    weekStart: since.toISOString().slice(0, 10),
    weekEnd: now.toISOString().slice(0, 10),
    items,
    rateDate: rates ? dataAt.slice(0, 10) : null,
  };
}

// ===== 退订 token（HMAC，无需登录）=====
const UNSUB_SECRET_ENV = "SUBSCRIBER_UNSUBSCRIBE_SECRET";
const TOKEN_SALT = "usedfarmmach:subscriber-unsubscribe:v1";

function resolveUnsubSecret(): string | null {
  const secret = process.env[UNSUB_SECRET_ENV];
  return secret && secret.length > 0 ? secret : null;
}

/** 生成退订 token（email 的 HMAC-SHA256 hex）*/
export function signUnsubscribeToken(email: string): string | null {
  const secret = resolveUnsubSecret();
  if (!secret) return null;
  return createHmac("sha256", secret)
    .update(`${TOKEN_SALT}:${email.toLowerCase().trim()}`)
    .digest("hex");
}

/** 校验退订 token（时序安全比较）*/
export function verifyUnsubscribeToken(email: string, token: string): boolean {
  const expected = signUnsubscribeToken(email);
  if (!expected || !token || token.length !== expected.length) return false;
  try {
    return timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(token, "hex"));
  } catch {
    return false;
  }
}

/** 生成周报邮件正文（英文，.com 境外订阅者）*/
export function buildDigestEmail(
  digest: WeeklyDigest,
  unsubscribeUrl: string
): { subject: string; html: string; text: string } {
  const rows = digest.items
    .map(
      (it) =>
        `<tr><td style="padding:10px 8px;border-bottom:1px solid #e5e7eb;vertical-align:top;">` +
        `<span style="font-size:18px;">${it.icon}</span> <strong style="color:#374151;">${it.regionEn}</strong>` +
        `</td><td style="padding:10px 8px;border-bottom:1px solid #e5e7eb;color:#4b5563;">${it.textEn}</td></tr>`
    )
    .join("");

  const subject = `UsedFarmMach Weekly Market Digest — ${digest.weekStart} to ${digest.weekEnd}`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 680px; margin: 0 auto; padding: 20px; color:#111827;">
      <h2 style="color:#E34D2D;margin-bottom:4px;">Weekly Market Digest 🚜</h2>
      <p style="color:#6b7280;font-size:13px;margin-top:0;">
        ${digest.weekStart} – ${digest.weekEnd} · ${digest.items.length} updates` +
        (digest.rateDate ? ` · Exchange rates as of ${digest.rateDate}` : "") +
        `
      </p>
      <table style="width:100%;border-collapse:collapse;font-size:14px;">${rows}</table>
      <p style="color:#374151;margin-top:20px;">
        Full analysis and live listings: <a href="https://www.usedfarmmach.com/en/intelligence">usedfarmmach.com/en/intelligence</a>
      </p>
      <hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0;" />
      <p style="color:#9ca3af;font-size:12px;">
        You are receiving this because you subscribed at usedfarmmach.com.
        <a href="${unsubscribeUrl}">Unsubscribe</a> — no login required.
      </p>
    </div>
  `;
  const text =
    `UsedFarmMach Weekly Market Digest (${digest.weekStart} - ${digest.weekEnd})\n\n` +
    digest.items.map((it) => `${it.icon} [${it.regionEn}] ${it.textEn}`).join("\n\n") +
    `\n\nUnsubscribe: ${unsubscribeUrl}`;
  return { subject, html, text };
}
