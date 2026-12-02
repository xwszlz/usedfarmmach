/**
 * RTL 数字 / 货币方向适配（V1.0 核心页）
 *
 * - 用 Intl.NumberFormat(locale) 输出本地化数字（含 ar/fa/he 的本地数字符号）；
 * - 用 Unicode bidi isolate（U+2068 / U+2069）包裹完整金额，避免 RTL 行中
 *   "¥ 1,234" 的货币符号与数字被浏览器重排到错误一侧。
 */
const FLOOR = new Intl.NumberFormat("en", { maximumFractionDigits: 0 });

export function formatNumber(value: number, locale: string): string {
  try {
    return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(value);
  } catch {
    return FLOOR.format(value);
  }
}

/** 金额展示：¥ + 本地化数字，整体 bidi isolate。 */
export function formatCny(value: number, locale: string): string {
  return `\u2068¥${formatNumber(value, locale)}\u2069`;
}
