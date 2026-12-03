/**
 * 持牌拍卖机构自助入驻（A1）提交参数校验。
 *
 * 设计红线：
 *   - 本文件只产出「待核验」资料，不决定准入状态；status 由 route 显式写 PENDING。
 *   - licenseFileUrl 仅接受站内有 https 白名单的 OSS/CDN 地址，或同源相对路径；
 *     不接受任意外链，避免把用户输入的 URL 变成服务端可触达的 SSRF 入口。
 *   - 不读取/写入 SystemConfig 总闸；入驻成功 ≠ 可开拍，仍需 admin 显式核验。
 */
import { isOwnMediaUrl } from "@/lib/net/oss-host";

export interface AgencyApplyData {
  name: string;
  licenseNo: string;
  unifiedCreditCode: string;
  licenseAuthority: string;
  licenseValidTo: Date;
  contactName: string;
  contactPhone: string;
  licenseFileUrl: string;
  remark: string | null;
}

export type AgencyApplyValidation =
  | { ok: true; data: AgencyApplyData }
  | { ok: false; status: number; code: string; error: string };

const clean = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

function fail(status: number, code: string, error: string): AgencyApplyValidation {
  return { ok: false, status, code, error };
}

/**
 * 解析证书有效期：
 *   - `YYYY-MM-DD` 按当天 23:59:59.999Z 处理，避免当天证书被误判过期；
 *   - 其余必须带时区/ Z 的 ISO 时间串；
 *   - 已过期、无效、缺失一律 400。
 */
function parseLicenseValidTo(raw: string, now: Date): Date | null {
  if (!raw) return null;

  let parsed: Date;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    parsed = new Date(`${raw}T23:59:59.999Z`);
  } else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/.test(raw)) {
    parsed = new Date(raw);
  } else {
    return null;
  }

  if (Number.isNaN(parsed.getTime())) return null;
  if (parsed.getTime() <= now.getTime()) return null;
  return parsed;
}

/** 外链只认自有 OSS/CDN 白名单；站内相对路径也必须显式排除 `//` 协议相对形态。 */
export function isAllowedLicenseFileUrl(raw: string): boolean {
  const value = clean(raw);
  if (!value) return false;
  if (value.startsWith("/") && !value.startsWith("//") && !value.includes("\\")) return true;
  return isOwnMediaUrl(value);
}

/**
 * 校验自助入驻表单。故意不接收 status / licenseVerifiedAt / licenseVerifiedBy：
 * 这三个字段只能由服务端按 PENDING → admin verify/reject 流程写入。
 */
export function validateAgencyApply(
  body: Record<string, unknown>,
  now: Date = new Date()
): AgencyApplyValidation {
  const name = clean(body.name);
  // 证书编号与 unifiedCreditCode 同口径归一为大写，避免大小写两形绕过唯一约束。
  const licenseNo = clean(body.licenseNo).toUpperCase();
  const unifiedCreditCode = clean(body.unifiedCreditCode).toUpperCase();
  const licenseAuthority = clean(body.licenseAuthority);
  const licenseValidToRaw = clean(body.licenseValidTo);
  const contactName = clean(body.contactName);
  const contactPhone = clean(body.contactPhone);
  const licenseFileUrl = clean(body.licenseFileUrl);
  const remark = clean(body.remark) || null;

  if (name.length < 2 || name.length > 200) {
    return fail(400, "INVALID_NAME", "机构法定全称须为 2-200 个字符");
  }
  if (licenseNo.length < 4 || licenseNo.length > 100 || !/^[\w\u4e00-\u9fa5\-/]+$/.test(licenseNo)) {
    return fail(400, "INVALID_LICENSE_NO", "拍卖经营批准证书编号格式无效（4-100 位字母、数字、中文、-、_、/）");
  }
  if (!/^[0-9A-HJ-NPQRTUWXY]{18}$/.test(unifiedCreditCode)) {
    return fail(400, "INVALID_UNIFIED_CREDIT_CODE", "统一社会信用代码须为 18 位有效字符");
  }
  if (licenseAuthority.length < 2 || licenseAuthority.length > 200) {
    return fail(400, "INVALID_LICENSE_AUTHORITY", "发证机关须为 2-200 个字符");
  }
  if (contactName.length < 2 || contactName.length > 100) {
    return fail(400, "INVALID_CONTACT_NAME", "对接联系人须为 2-100 个字符");
  }
  if (!/^[\d+()\-\s]{6,30}$/.test(contactPhone)) {
    return fail(400, "INVALID_CONTACT_PHONE", "联系电话格式无效");
  }
  if (!isAllowedLicenseFileUrl(licenseFileUrl)) {
    return fail(
      400,
      "INVALID_LICENSE_FILE_URL",
      "证书扫描件须使用站内相对路径，或自有 OSS/CDN 的 https 地址"
    );
  }
  if (remark && remark.length > 500) {
    return fail(400, "INVALID_REMARK", "备注不得超过 500 个字符");
  }

  const licenseValidTo = parseLicenseValidTo(licenseValidToRaw, now);
  if (!licenseValidTo) {
    return fail(400, "INVALID_OR_EXPIRED_LICENSE", "证书有效期无效或已过期，不得提交入驻申请");
  }

  return {
    ok: true,
    data: {
      name,
      licenseNo,
      unifiedCreditCode,
      licenseAuthority,
      licenseValidTo,
      contactName,
      contactPhone,
      licenseFileUrl,
      remark,
    },
  };
}
