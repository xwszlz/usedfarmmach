/**
 * Normalize a raw Product.condition value into the canonical i18n suffix used by
 * messages/{locale}/products.detail.condition{Excellent,Good,Fair,Poor}.
 *
 * The DB stores `condition` as a free-form string (Prisma `String`, not an enum).
 * It historically held English grades ("Good", "excellent"), but the migrated
 * data contains Chinese grades ("良", "良好", …). The old code did:
 *   t(`condition${value.charAt(0).toUpperCase() + value.slice(1)}`)
 * which produced keys like `condition良` that don't exist in any locale →
 * next-intl MISSING_MESSAGE (en product pages crashed / logged errors).
 *
 * This maps both English and Chinese variants to the canonical suffix and returns
 * the trimmed raw value when nothing matches, so callers can fall back to showing
 * the raw string instead of throwing.
 */
const CONDITION_MAP: Record<string, string> = {
  // English variants (case-insensitive)
  excellent: "Excellent",
  good: "Good",
  fair: "Fair",
  poor: "Poor",
  new: "Excellent",
  // Chinese variants
  "优": "Excellent",
  "优秀": "Excellent",
  "全新": "Excellent",
  "良": "Good",
  "良好": "Good",
  "中": "Fair",
  "一般": "Fair",
  "差": "Poor",
  "较差": "Poor",
};

const CANONICAL = new Set(["Excellent", "Good", "Fair", "Poor"]);

export function normalizeCondition(raw?: string | null): string {
  if (!raw) return "";
  const key = raw.trim();
  const mapped = CONDITION_MAP[key.toLowerCase()] ?? CONDITION_MAP[key];
  if (mapped) return mapped;
  const titled = key.charAt(0).toUpperCase() + key.slice(1);
  if (CANONICAL.has(titled)) return titled;
  return key;
}

/** 数据库存储的成色标准值（小写英文），与 condition.ts 的历史归一口径一致。 */
export const VALID_CONDITIONS = ["excellent", "good", "fair", "poor"] as const;
export type ValidCondition = (typeof VALID_CONDITIONS)[number];

/**
 * 发布侧成色校验：把英文标准值 + 中文别名归一成 DB 标准值（小写），
 * 非法值返回 null 让调用方 400 拒绝。
 * 这样既堵住「优/良/中/良好」等脏值回流，又不打断老卖家传中文的习惯。
 */
export function normalizePublishCondition(raw?: string | null): ValidCondition | null {
  if (!raw || !raw.trim()) return "good"; // 缺省与发布主路现状一致
  const key = raw.trim();
  const mapped = CONDITION_MAP[key.toLowerCase()] ?? CONDITION_MAP[key];
  const candidate = (mapped ?? key).toLowerCase();
  return (VALID_CONDITIONS as readonly string[]).includes(candidate)
    ? (candidate as ValidCondition)
    : null;
}
