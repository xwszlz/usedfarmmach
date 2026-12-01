/**
 * 短信验证码服务（`.cn` 站注册 / 找回密码 / 免密登录共用）
 *
 * 🔴 只在 `.cn` 生效：`.com` 面向境外买家，阿里云国内短信不支持境外号码，
 * 且 `.com` 的数据不出境红线与「境内发码」无冲突但无收益，故直接拒绝。
 *
 * 安全模型（四道闸）：
 *   1. 频次闸：同号同场景 60 秒 1 条、每小时 5 条；同 IP 每小时 20 条
 *   2. 时效闸：5 分钟过期
 *   3. 次数闸：累计 5 次校验失败即作废，必须重新发码
 *   4. 一次性闸：校验通过立即写 usedAt，同码不可复用
 *
 * 存储：库里只有 sha256 摘要，没有明文码。
 */
import { createHash, randomInt, timingSafeEqual } from "crypto";
import { prisma } from "@/lib/db";
import { isComSite } from "@/config/site";
import { sendSms } from "@/lib/sms";
import { normalizePhone, maskPhone } from "@/lib/phone";

// 归一化/脱敏是纯函数，放在 src/lib/phone.ts 便于单测与离线脚本复用（不牵连 Prisma）
export { normalizePhone, maskPhone };

/** 验证码有效期（毫秒） */
export const CODE_TTL_MS = 5 * 60 * 1000;
/** 同号码同场景最小发送间隔（毫秒） */
export const RESEND_COOLDOWN_MS = 60 * 1000;
/** 同号码同场景每小时上限 */
export const HOURLY_LIMIT_PER_PHONE = 5;
/** 同 IP 每小时上限 */
export const HOURLY_LIMIT_PER_IP = 20;
/** 单条验证码允许的最大失败次数 */
export const MAX_ATTEMPTS = 5;

/**
 * 验证码短信模板 CODE。
 *
 * 默认值 `SMS_337375383` 是阿里云控制台已审核通过的「验证码短信」模板，
 * 内容为 `您的验证码为：${code}，请勿泄露于他人！`，只有 `${code}` 一个变量。
 * 留默认值是刻意的：`.cn` 上用 `env_file` 注入，漏配一项就整条链路静默失效，
 * 而这个模板 CODE 是确定性事实，不该让人在部署时靠记忆补。
 * 需要换成别的模板时用 `ALIYUN_SMS_CODE_TEMPLATE_CODE` 覆盖。
 */
const CODE_TEMPLATE_CODE = process.env.ALIYUN_SMS_CODE_TEMPLATE_CODE || "SMS_337375383";

/** 摘要盐：优先专用盐，其次复用 JWT 密钥，最后回落常量（保证哈希不裸奔） */
function codeSalt(): string {
  return process.env.SMS_CODE_SALT || process.env.JWT_SECRET || "ufm-sms-code-salt";
}

/** 码摘要：sha256(phone + ":" + code + ":" + salt) */
function hashCode(phone: string, code: string): string {
  return createHash("sha256").update(`${phone}:${code}:${codeSalt()}`, "utf8").digest("hex");
}

/**
 * 手机号归一化与合法性校验。
 *
 * 实现已迁移到 `src/lib/phone.ts`（纯函数、无 Prisma 依赖），此处重新导出，
 * 保持既有 import 路径 `@/lib/sms-code` 不变。
 */

/** 发码场景 */
export type SmsScene = "register" | "reset" | "login";

const VALID_SCENES: SmsScene[] = ["register", "reset", "login"];

export function isValidScene(v: unknown): v is SmsScene {
  return typeof v === "string" && VALID_SCENES.includes(v as SmsScene);
}

/** 发码结果 */
export type IssueCodeResult =
  | { ok: true; cooldownSeconds: number }
  | {
      ok: false;
      reason: "not_supported" | "invalid_phone" | "too_soon" | "phone_hourly_limit" | "ip_hourly_limit" | "send_failed";
      retryAfterSeconds?: number;
    };

/**
 * 生成并发送验证码。
 *
 * 顺序刻意是「先做全部频次判定 → 再落库 → 再发短信」：
 * 如果先落库后判定，被限流的请求也会留下垃圾记录，反而污染限流统计。
 */
export async function issueCode(params: {
  phone: unknown;
  scene: SmsScene;
  ip?: string | null;
}): Promise<IssueCodeResult> {
  if (isComSite()) return { ok: false, reason: "not_supported" };

  const phone = normalizePhone(params.phone);
  if (!phone) return { ok: false, reason: "invalid_phone" };

  const now = Date.now();

  // 闸 1a：同号同场景 60 秒冷却
  const last = await prisma.smsCode.findFirst({
    where: { phone, scene: params.scene },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  if (last) {
    const elapsed = now - last.createdAt.getTime();
    if (elapsed < RESEND_COOLDOWN_MS) {
      return {
        ok: false,
        reason: "too_soon",
        retryAfterSeconds: Math.ceil((RESEND_COOLDOWN_MS - elapsed) / 1000),
      };
    }
  }

  // 闸 1b：同号同场景每小时 5 条
  const phoneHourCount = await prisma.smsCode.count({
    where: { phone, scene: params.scene, createdAt: { gte: new Date(now - 3600_000) } },
  });
  if (phoneHourCount >= HOURLY_LIMIT_PER_PHONE) {
    return { ok: false, reason: "phone_hourly_limit", retryAfterSeconds: 3600 };
  }

  // 闸 1c：同 IP 每小时 20 条（无 IP 时跳过，不因取不到 IP 阻断正常用户）
  if (params.ip) {
    const ipHourCount = await prisma.smsCode.count({
      where: { ip: params.ip, createdAt: { gte: new Date(now - 3600_000) } },
    });
    if (ipHourCount >= HOURLY_LIMIT_PER_IP) {
      return { ok: false, reason: "ip_hourly_limit", retryAfterSeconds: 3600 };
    }
  }

  // 生成 6 位数字码（randomInt 是密码学安全的，不用 Math.random）
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");

  const created = await prisma.smsCode.create({
    data: {
      phone,
      scene: params.scene,
      codeHash: hashCode(phone, code),
      expiresAt: new Date(now + CODE_TTL_MS),
      ip: params.ip || null,
    },
    select: { id: true },
  });

  const sent = await sendSms({
    phone,
    templateParams: { code },
    templateCode: CODE_TEMPLATE_CODE,
  });

  if (!sent.success) {
    // 发送失败就把这条码删掉，否则用户白等 60 秒冷却却什么也没收到
    await prisma.smsCode.delete({ where: { id: created.id } }).catch(() => undefined);
    // eslint-disable-next-line no-console
    console.error("[sms-code] 发送失败:", sent.error);
    return { ok: false, reason: "send_failed" };
  }

  return { ok: true, cooldownSeconds: Math.ceil(RESEND_COOLDOWN_MS / 1000) };
}

/** 校验结果 */
export type VerifyCodeResult =
  | { ok: true }
  | { ok: false; reason: "invalid_phone" | "no_code" | "expired" | "used" | "too_many_attempts" | "mismatch" };

/**
 * 校验验证码。
 *
 * 只认「该手机号 + 该场景」下**最新一条未使用**的记录：用户连点两次发码时，
 * 旧码自然失效，不会出现"两个码都能用"的窗口。
 */
export async function verifyCode(params: {
  phone: unknown;
  scene: SmsScene;
  code: unknown;
}): Promise<VerifyCodeResult> {
  const phone = normalizePhone(params.phone);
  if (!phone) return { ok: false, reason: "invalid_phone" };

  const input = typeof params.code === "string" ? params.code.trim() : "";
  if (!/^\d{6}$/.test(input)) return { ok: false, reason: "mismatch" };

  const rec = await prisma.smsCode.findFirst({
    where: { phone, scene: params.scene, usedAt: null },
    orderBy: { createdAt: "desc" },
  });

  if (!rec) return { ok: false, reason: "no_code" };
  if (rec.expiresAt.getTime() < Date.now()) return { ok: false, reason: "expired" };
  if (rec.attempts >= MAX_ATTEMPTS) return { ok: false, reason: "too_many_attempts" };

  const expected = Buffer.from(rec.codeHash, "hex");
  const actual = Buffer.from(hashCode(phone, input), "hex");
  // timingSafeEqual 要求等长；长度不同直接判不一致，天然免疫时序侧信道
  const matched = expected.length === actual.length && timingSafeEqual(expected, actual);

  if (!matched) {
    // 失败要计数。用 update 而不是 updateMany：这里 id 唯一，语义更直白
    const next = await prisma.smsCode.update({
      where: { id: rec.id },
      data: { attempts: { increment: 1 } },
      select: { attempts: true },
    });
    return {
      ok: false,
      reason: next.attempts >= MAX_ATTEMPTS ? "too_many_attempts" : "mismatch",
    };
  }

  // 通过：立刻作废，保证一次性
  await prisma.smsCode.update({ where: { id: rec.id }, data: { usedAt: new Date() } });
  return { ok: true };
}

/**
 * 清理过期验证码（供定时任务或低频调用）。
 * 保留 24 小时窗口而不是立刻删，是为了让频次统计在跨小时边界仍算得准。
 */
export async function purgeExpiredCodes(): Promise<number> {
  const res = await prisma.smsCode.deleteMany({
    where: { expiresAt: { lt: new Date(Date.now() - 24 * 3600_000) } },
  });
  return res.count;
}

/** 候选账号（脱敏后给前端展示，绝不返回邮箱/用户名原文） */
export interface MaskedAccount {
  userId: string;
  /** 脱敏后的账号标识：sa***@shendiaotech.cn 或 zha*** */
  masked: string;
  /** 账号角色，帮助同名用户区分是哪一条 */
  role: string;
  /** 注册时间（YYYY-MM），进一步帮助区分 */
  since: string;
}

/** 邮箱脱敏：sales@x.com → sa***@x.com */
function maskEmail(email: string): string {
  const at = email.indexOf("@");
  if (at <= 0) return "***";
  const name = email.slice(0, at);
  const domain = email.slice(at);
  const head = name.slice(0, Math.min(2, name.length));
  return `${head}***${domain}`;
}

/** 用户名脱敏：zhanglizhong → zh***ong */
function maskUsername(username: string): string {
  if (username.length <= 3) return `${username[0] ?? ""}***`;
  return `${username.slice(0, 2)}***${username.slice(-2)}`;
}

/**
 * 按手机号查候选账号。
 *
 * 🔴 历史数据里 phone 的写法不统一（有的存 `13800138000`，有的存 `+8613800138000`），
 * 所以用三种形态一起 OR 查，避免「明明填了这个号却查不到自己的账号」。
 * 返回按注册时间倒序，最近注册的排前面——用户更可能想找回刚注册的那个。
 */
export async function findUsersByPhone(phone: string) {
  return prisma.user.findMany({
    where: {
      OR: [{ phone }, { phone: `+86${phone}` }, { phone: `86${phone}` }],
      isActive: true,
    },
    select: {
      id: true,
      email: true,
      username: true,
      role: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
  });
}

/** 把候选账号转成脱敏展示结构 */
export function toMaskedAccounts(
  users: Awaited<ReturnType<typeof findUsersByPhone>>
): MaskedAccount[] {
  return users.map((u) => ({
    userId: u.id,
    masked: u.email ? maskEmail(u.email) : maskUsername(u.username || "user"),
    role: u.role,
    since: `${u.createdAt.getFullYear()}-${String(u.createdAt.getMonth() + 1).padStart(2, "0")}`,
  }));
}

