/**
 * 持牌拍卖机构状态机共享常量（A1）
 *
 * 后端 PATCH /api/admin/auction-agencies 与 admin 页核验按钮共用同一份白名单，
 * 避免「后端可 verify、前端却隐藏」或「前端显示、后端 409」的状态漂移。
 *
 * REVOKED 不在白名单内：已吊销机构必须重新走入驻流程，不得直接核验复活。
 */
export const VERIFIABLE_AGENCY_STATUS = ["PENDING", "SUSPENDED", "EXPIRED"] as const;

export type VerifiableAgencyStatus = (typeof VERIFIABLE_AGENCY_STATUS)[number];

export function canVerifyAgencyStatus(status: string): boolean {
  return (VERIFIABLE_AGENCY_STATUS as readonly string[]).includes(status);
}
