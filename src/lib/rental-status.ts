/**
 * F-08 租赁「线下成交闭环」状态机（V1.0）
 *
 * 口径：租赁为线下成交，平台不接支付、不关联 EscrowOrder；
 * RentalListing.status 仅描述线下交易进度，押金字段仅作信息展示。
 *
 * 合法迁移（其余一律拒绝，含跨状态跳跃）：
 *   available -> rented    （线下达成租赁）
 *   rented    -> completed （线下归还 / 结算完成）
 *   rented    -> available （线下取消，重新可租）
 *   completed -> 终态
 * 同状态提交视为幂等 no-op，允许通过。
 */
export const RENTAL_STATUSES = ["available", "rented", "completed"] as const;
export type RentalStatus = (typeof RENTAL_STATUSES)[number];

const NEXT_STATUSES: Record<RentalStatus, readonly RentalStatus[]> = {
  available: ["rented"],
  rented: ["completed", "available"],
  completed: [],
};

export function isRentalStatus(value: unknown): value is RentalStatus {
  return typeof value === "string" && (RENTAL_STATUSES as readonly string[]).includes(value);
}

/** 是否允许从 from 迁移到 to；未知状态一律拒绝（存量脏数据不静默放行）。 */
export function canTransitionRentalStatus(from: unknown, to: unknown): boolean {
  if (!isRentalStatus(from) || !isRentalStatus(to)) return false;
  if (from === to) return true;
  return NEXT_STATUSES[from].includes(to);
}
