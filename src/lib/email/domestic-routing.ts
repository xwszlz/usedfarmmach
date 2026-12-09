/**
 * A2 · 按收件邮箱域名分流境内发信通道（2026-12-09）
 *
 * ── 为什么需要 ──
 * `.com` 国际站统一走 Resend（境外发信）。国内邮箱（163/qq/126/…）对境外
 * 发信的英文长邮件（带外链、表格、emoji）反垃圾极严，实测表现：
 *   - 同一 from（support@usedfarmmach.com）的中文短「订阅成功」信 → 收件箱
 *   - 同 from 的英文周报（表格 + 双外链）→ 收件箱/垃圾箱都没有
 * 加白名单只是用户侧个案解法，不能要求每个国内用户都做。
 *
 * ── 分流规则 ──
 * 命中国内邮箱域名 ⇒ 走 `TencentSesProvider`（smtp.exmail.qq.com:465 SSL，境内出口）
 * 其余 ⇒ 保持 Resend 不变（海外客户零影响）
 *
 * ── 🔴 三条不变量（改本文件前必读）──
 * 1. **只按收件域名判，不按 country/preferredLanguage**：周报 cron 只有 email，
 *    没有 user 记录；且注册页 country 可随便选，域名是客观事实。
 * 2. **凭证缺失一律 console 降级，绝不回退 Resend**：与 `SITE=cn` 的既有红线一致。
 *    A2 是境内通道的扩展，不是给 Resend 开后门。
 * 3. **from 必须用 shendiaotech.cn 域**：腾讯企业邮免费版只绑了这一个自有域名
 *    （名额被它占用，usedfarmmach.cn 因此没有 MX 是死信箱）。用 usedfarmmach.com
 *    当 from 会被腾讯拒发 535 或伪造发件人，绝不可行。
 *
 * ── 环境变量（Vercel .com 需新增）──
 *   DOMESTIC_SMTP_USER / DOMESTIC_SMTP_PASS  （= 企业邮客户端专用密码，与 .cn 同套）
 *   DOMESTIC_SMTP_HOST（可选，默认 smtp.exmail.qq.com）
 *   DOMESTIC_SMTP_PORT（可选，默认 465）
 *   DOMESTIC_SMTP_FROM（可选，默认 support@shendiaotech.cn）
 *
 * 复用 .cn 的 TENCENT_SES_* 而不新开一套也可以，但那会让两个环境耦合；
 * 显式 DOMESTIC_* 让 .com 的 Vercel 配置一眼可辨，故采用独立变量名。
 */
import { emailDomainOf } from "./undeliverable";
import { ConsoleProvider, TencentSesProvider } from "./provider";
import type { EmailProvider } from "./provider";

/** 境内主流邮箱收件域（小写、精确匹配主域及子域）。 */
export const DOMESTIC_EMAIL_DOMAINS: readonly string[] = [
  "163.com",
  "126.com",
  "yeah.net",
  "163.net",
  "qq.com",
  "foxmail.com",
  "sina.com",
  "sina.cn",
  "sohu.com",
  "139.com",
  "189.cn",
  "21cn.com",
  "aliyun.com",
  "outlook.cn",
];

/** 该收件地址是否应走境内通道。非法/无域名 → false（格式问题由 zod 负责报）。 */
export function isDomesticEmail(raw: string | null | undefined): boolean {
  const domain = emailDomainOf(raw);
  if (!domain) return false;
  return DOMESTIC_EMAIL_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`));
}

/** 境内通道凭证是否已配置（只判断存在性，绝不打印明文）。 */
export function hasDomesticSmtpCredentials(): boolean {
  return Boolean(
    process.env.DOMESTIC_SMTP_USER &&
      process.env.DOMESTIC_SMTP_PASS &&
      process.env.DOMESTIC_SMTP_FROM
  );
}

/**
 * 构造境内发信 provider。
 * 凭证缺失 ⇒ ConsoleProvider（fail-closed，绝不回退 Resend）。
 * from 默认 shendiaotech.cn（企业邮唯一绑定域，见文件头不变量 3）。
 */
export function createDomesticProvider(): EmailProvider {
  const user = process.env.DOMESTIC_SMTP_USER;
  const pass = process.env.DOMESTIC_SMTP_PASS;
  const from = process.env.DOMESTIC_SMTP_FROM || "support@shendiaotech.cn";
  if (!user || !pass || !from) return new ConsoleProvider(from);

  return new TencentSesProvider({
    user,
    pass,
    host: process.env.DOMESTIC_SMTP_HOST || "smtp.exmail.qq.com",
    port: Number(process.env.DOMESTIC_SMTP_PORT || "465"),
    from,
    fromName: "神雕农机",
    replyTo: from,
  });
}
