/**
 * V1.0 送检链 PII 白名单（F-05 红线）
 *
 * 允许进入 Zoho 预填 URL / 送检单快照的字段只有 5 个：
 *   productId / model / year / hours / country
 * 姓名、电话、邮箱、地址等一律禁止。zod `.strict()` 多一个字段即 400，
 * 并写 PiiAuditLog 越界告警（只记字段名，绝不记字段值）。
 */
import { z } from "zod";
import { writePiiAuditLog } from "@/lib/audit";

export const INSPECTION_PII_WHITELIST_KEYS = [
  "productId",
  "model",
  "year",
  "hours",
  "country",
] as const;

export const inspectionPiiSchema = z
  .object({
    productId: z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/),
    model: z.string().trim().min(1).max(120),
    year: z.number().int().min(1900).max(2100),
    hours: z.number().int().min(0).max(1_000_000).nullable().optional(),
    country: z.string().trim().min(1).max(80),
  })
  .strict();

export type InspectionPii = z.infer<typeof inspectionPiiSchema>;

export type InspectionPiiParseResult =
  | { ok: true; data: InspectionPii }
  | { ok: false; status: 400; error: string; rejectedKeys: string[] };

/** 只把「字段名」写进审计，不落任何字段值（审计表本身不是 PII 垃圾桶）。 */
function sanitizeKeys(keys: string[]): string[] {
  return [...new Set(keys)]
    .slice(0, 10)
    .map((k) => String(k).replace(/[^A-Za-z0-9_.-]/g, "").slice(0, 40))
    .filter(Boolean);
}

export async function auditPiiWhitelistViolation(
  actorId: string | null | undefined,
  rejectedKeys: string[],
  purpose: string
): Promise<void> {
  const keys = sanitizeKeys(rejectedKeys);
  await writePiiAuditLog({
    actorId: actorId || "anonymous",
    field: "inspectionPiiWhitelist",
    action: `rejected:${keys.join(",") || "invalid"}`,
    purpose: purpose.slice(0, 80),
  });
}

/**
 * 严格解析送检白名单；越界（含未知字段/类型/范围）写审计并返回 400 结果。
 * actorId 用于审计留痕，允许匿名（未登录 POST 会在路由层先被 401 拦掉）。
 */
export async function parseInspectionPii(
  input: unknown,
  actorId: string | null | undefined,
  purpose = "inspection_prefill"
): Promise<InspectionPiiParseResult> {
  const parsed = inspectionPiiSchema.safeParse(input);
  if (parsed.success) {
    return { ok: true, data: parsed.data };
  }

  const rejectedKeys: string[] = [];
  for (const issue of parsed.error.issues) {
    if (issue.code === "unrecognized_keys") {
      rejectedKeys.push(...issue.keys);
    } else if (issue.path.length > 0) {
      rejectedKeys.push(String(issue.path[0]));
    }
  }
  await auditPiiWhitelistViolation(actorId, rejectedKeys, purpose);

  return {
    ok: false,
    status: 400,
    error: "仅允许 productId/model/year/hours/country 五个字段",
    rejectedKeys: sanitizeKeys(rejectedKeys),
  };
}
