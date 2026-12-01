/**
 * 手机号归一化与脱敏（纯函数，零依赖）。
 *
 * 🔴 单独成文件而不是塞在 sms-code.ts 里：sms-code.ts 顶层 `import prisma`，
 * 一旦被测试或脚本引用就会拉起 Prisma Client。纯函数放在这里，
 * 单测和离线脚本可以随便用，不会牵连数据库。
 */

/**
 * 归一化为中国大陆 11 位手机号。
 *
 * 兼容前端各种写法：`+86 138 0013 8000`、`008613800138000`、`86-13800138000`、
 * `13800138000`。返回 null 表示不是合法的大陆手机号。
 */
export function normalizePhone(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let digits = raw.replace(/[^\d]/g, "");
  // 剥掉国家码前缀（0086 / 86），只在剥完刚好剩 11 位时才剥，避免误伤以 86 开头的号码
  if (digits.startsWith("0086") && digits.length === 15) digits = digits.slice(4);
  else if (digits.length === 13 && digits.startsWith("86")) digits = digits.slice(2);
  if (!/^1[3-9]\d{9}$/.test(digits)) return null;
  return digits;
}

/** 脱敏：13800138000 → 138****8000 */
export function maskPhone(phone: string): string {
  if (phone.length !== 11) return phone;
  return `${phone.slice(0, 3)}****${phone.slice(7)}`;
}
