/**
 * Zoho 表单预填 URL 生成器（F-06）
 *
 * 🔴 合规红线：
 *   - .cn 站禁止任何 Zoho / 第三方检验入口（isCnSite() || !isComSite() 双守卫）；
 *   - URL query 只允许 PII 白名单 5 字段，绝不拼 name/phone/email/address；
 *   - 生成前清掉基础 URL 自带 query，防止环境变量意外夹带 PII 参数。
 */
import { isCnSite, isComSite } from "@/config/site";
import { INSPECTION_PII_WHITELIST_KEYS, type InspectionPii } from "./pii-whitelist";

export const ZOHO_INSPECTION_FORM_BASE = "https://forms.zohopublic.eu/usedfarmmach/form/InternationalInspection/formPerMa/default";

export class ZohoPrefillNotAllowedError extends Error {
  readonly code = "SITE_NOT_ALLOWED";

  constructor(message = "Zoho 预填链接仅允许 .com 站点") {
    super(message);
    this.name = "ZohoPrefillNotAllowedError";
  }
}

/** 基础地址必须在 Zoho 官方域下，且强制 HTTPS，避免环境变量被改成收集页。 */
function resolveFormUrl(raw: string): URL {
  const url = new URL(raw);
  if (url.protocol !== "https:") {
    throw new Error("Zoho 表单地址必须使用 HTTPS");
  }
  if (url.hostname !== "forms.zohopublic.eu" && !url.hostname.endsWith(".zohopublic.eu")) {
    throw new Error("Zoho 表单地址域名不合法");
  }
  return url;
}

/**
 * 生成只含白名单字段的预填 URL。非 .com 站点直接抛错（调用方先 isComSite() 判断则不渲染 CTA）。
 */
export function buildZohoInspectionUrl(input: InspectionPii): string {
  if (isCnSite() || !isComSite()) {
    throw new ZohoPrefillNotAllowedError();
  }

  const url = resolveFormUrl(process.env.ZOHO_INSPECTION_FORM_URL || ZOHO_INSPECTION_FORM_BASE);
  // 只保留白名单字段；顺序固定，便于审计与测试断言。
  const params = new URLSearchParams();
  for (const key of INSPECTION_PII_WHITELIST_KEYS) {
    const value = input[key];
    params.set(key, value === undefined || value === null ? "" : String(value));
  }
  url.search = params.toString();
  return url.toString();
}
