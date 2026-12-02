/**
 * V1.0 国际检验送检单状态机（F-03~F-07）
 *
 * 5 个业务态 + 1 个作废态：
 *   PENDING_SUBMIT → SUBMITTED → INSPECTING → REPORT_READY → PUBLISHED
 *   任意可取消态 → VOID（仅 PENDING_SUBMIT / SUBMITTED 允许）
 *
 * 三条硬规则：
 *   1. 只有 PENDING_SUBMIT / SUBMITTED 可取消（VOID）；
 *   2. 终态（PUBLISHED / VOID）不可逆，且任何迁移禁止回退；
 *   3. VOID 不计入送检转化率分母（isConversionDenominatorStatus）。
 *
 * 借鉴 src/lib/subsidy/image-review.ts:156 的 assertReviewTransition 模式：
 * 非法迁移一律抛错，由调用方转成 HTTP 409，绝不静默写入。
 */

export const INSPECTION_STATUSES = [
  "PENDING_SUBMIT",
  "SUBMITTED",
  "INSPECTING",
  "REPORT_READY",
  "PUBLISHED",
  "VOID",
] as const;

export type InspectionStatus = (typeof INSPECTION_STATUSES)[number];

/** 5 个计入转化率的业务态（VOID 明确排除） */
export const CONVERSION_STATUSES: readonly InspectionStatus[] = [
  "PENDING_SUBMIT",
  "SUBMITTED",
  "INSPECTING",
  "REPORT_READY",
  "PUBLISHED",
];

export const CANCELLABLE_STATUSES: readonly InspectionStatus[] = [
  "PENDING_SUBMIT",
  "SUBMITTED",
];

export const TERMINAL_STATUSES: readonly InspectionStatus[] = ["PUBLISHED", "VOID"];

const ALLOWED_TRANSITIONS: ReadonlyArray<readonly [InspectionStatus, InspectionStatus]> = [
  ["PENDING_SUBMIT", "SUBMITTED"],
  ["PENDING_SUBMIT", "VOID"],
  ["SUBMITTED", "INSPECTING"],
  // 运营拿到机构报告时可能尚未单独标记「检验中」，允许直接跳过 INSPECTING 回填。
  ["SUBMITTED", "REPORT_READY"],
  ["SUBMITTED", "VOID"],
  ["INSPECTING", "REPORT_READY"],
  ["REPORT_READY", "PUBLISHED"],
];

export class InspectionStateError extends Error {
  readonly code = "INVALID_TRANSITION";

  constructor(message: string) {
    super(message);
    this.name = "InspectionStateError";
  }
}

export function isInspectionStatus(value: unknown): value is InspectionStatus {
  return typeof value === "string" && (INSPECTION_STATUSES as readonly string[]).includes(value);
}

/** 校验状态迁移；非法（含终态再迁移、任何回退）一律抛 InspectionStateError。 */
export function assertInspectionTransition(from: string, to: string): void {
  const ok = ALLOWED_TRANSITIONS.some(([f, t]) => f === from && t === to);
  if (!ok) {
    throw new InspectionStateError(`非法送检状态迁移：${from} → ${to}`);
  }
}

/** 仅 PENDING_SUBMIT / SUBMITTED 可取消；VOID / PUBLISHED 不可重复取消。 */
export function canCancelInspection(status: string): boolean {
  return (CANCELLABLE_STATUSES as readonly string[]).includes(status);
}

/** 终态不可逆。 */
export function isTerminalInspectionStatus(status: string): boolean {
  return (TERMINAL_STATUSES as readonly string[]).includes(status);
}

/** 送检转化率分母口径：VOID 不计入。 */
export function isConversionDenominatorStatus(status: string): boolean {
  return (CONVERSION_STATUSES as readonly string[]).includes(status);
}

/** 取消动作的目标状态（先做可取消校验，便于调用方给出 409）。 */
export function nextStatusForCancel(current: string): InspectionStatus {
  if (!canCancelInspection(current)) {
    throw new InspectionStateError(`当前状态 ${current} 不可取消`);
  }
  assertInspectionTransition(current, "VOID");
  return "VOID";
}
