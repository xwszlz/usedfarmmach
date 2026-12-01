/**
 * 短信验证通过后的「一次性短时票据」。
 *
 * 为什么需要票据：验证码校验通过后，用户可能还要「选账号 + 设新密码」两步操作，
 * 这两步之间不能重新验一次码（码已作废）。所以要签发一个短时票据，
 * 把「这个手机号确实刚刚验过码」这个事实带过去。
 *
 * 🔴 票据里只放 phone + scene，不放 userId：
 * 用户从多个候选账号里选哪一个，由第二段接口用「ticket.phone == 该账号的 phone」
 * 来二次校验，杜绝「拿到别人的 ticket 改别人的 userId」这种越权。
 */
import jwt from "jsonwebtoken";

/** 票据有效期：10 分钟（够选账号 + 填两次密码，又不至于被长期重放） */
export const TICKET_TTL_SECONDS = 10 * 60;

export interface SmsTicketPayload {
  /** 固定标识，防止别的用途的 JWT 被当票据使用 */
  purpose: "sms_ticket";
  /** 已验码的手机号 */
  phone: string;
  /** 用途：reset（找回密码）| login（免密登录） */
  scene: "reset" | "login";
}

function secret(): string {
  const s = process.env.JWT_SECRET;
  if (!s) throw new Error("FATAL: JWT_SECRET environment variable is not set.");
  return s;
}

/** 签发票据 */
export function signSmsTicket(phone: string, scene: "reset" | "login"): string {
  const payload: SmsTicketPayload = { purpose: "sms_ticket", phone, scene };
  return jwt.sign(payload, secret(), { expiresIn: TICKET_TTL_SECONDS });
}

/**
 * 校验票据。
 * 返回 null 表示无效/过期/用途不符——调用方统一按「验证已失效，请重新获取验证码」处理。
 */
export function verifySmsTicket(token: unknown, expectedScene: "reset" | "login"): SmsTicketPayload | null {
  if (typeof token !== "string" || !token) return null;
  try {
    const decoded = jwt.verify(token, secret()) as Partial<SmsTicketPayload>;
    if (decoded?.purpose !== "sms_ticket") return null;
    if (decoded.scene !== expectedScene) return null;
    if (typeof decoded.phone !== "string" || !decoded.phone) return null;
    return decoded as SmsTicketPayload;
  } catch {
    return null;
  }
}
