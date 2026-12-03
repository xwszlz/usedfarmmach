import { describe, it, expect } from "vitest";
import {
  isAllowedLicenseFileUrl,
  validateAgencyApply,
} from "@/lib/auction-agency-apply";
import { OSS_BUCKET_HOSTNAME } from "@/lib/net/oss-host";

const NOW = new Date("2026-12-03T00:00:00.000Z");

function validBody(patch: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    name: "河北某某拍卖有限公司",
    licenseNo: "HEB-AUC-2026-001",
    unifiedCreditCode: "91130100MA0ABCDEFG",
    licenseAuthority: "河北省商务厅",
    licenseValidTo: "2027-12-31",
    contactName: "张三",
    contactPhone: "13800138000",
    licenseFileUrl: "/uploads/auction-agency/license.pdf",
    ...patch,
  };
}

describe("A1 自助入驻参数校验", () => {
  it("合法提交返回白名单字段，且不接收 status / 核验字段", () => {
    const result = validateAgencyApply(
      { ...validBody(), status: "ACTIVE", licenseVerifiedAt: "2026-01-01" },
      NOW
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect("status" in result.data).toBe(false);
    expect("licenseVerifiedAt" in result.data).toBe(false);
    expect("licenseVerifiedBy" in result.data).toBe(false);
    expect(result.data.unifiedCreditCode).toBe("91130100MA0ABCDEFG");
    expect(result.data.licenseValidTo.toISOString()).toBe("2027-12-31T23:59:59.999Z");
  });

  it("过期证书 → 400", () => {
    const result = validateAgencyApply(validBody({ licenseValidTo: "2025-01-01" }), NOW);
    expect(result).toMatchObject({ ok: false, status: 400, code: "INVALID_OR_EXPIRED_LICENSE" });
  });

  it("重复编号之外的格式错误 → 400", () => {
    const result = validateAgencyApply(
      validBody({ unifiedCreditCode: "BAD-CODE", contactPhone: "abc" }),
      NOW
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(400);
  });

  it("证书扫描件只接受站内相对路径或自有 OSS/CDN https 地址", () => {
    expect(isAllowedLicenseFileUrl("/uploads/license.pdf")).toBe(true);
    expect(isAllowedLicenseFileUrl(`https://${OSS_BUCKET_HOSTNAME}/license.pdf`)).toBe(true);
    expect(isAllowedLicenseFileUrl("https://evil.example.com/license.pdf")).toBe(false);
    expect(isAllowedLicenseFileUrl("//evil.example.com/license.pdf")).toBe(false);
    expect(isAllowedLicenseFileUrl("http://example.com/license.pdf")).toBe(false);
  });

  it("外链证书扫描件 → 400", () => {
    const result = validateAgencyApply(
      validBody({ licenseFileUrl: "https://evil.example.com/license.pdf" }),
      NOW
    );
    expect(result).toMatchObject({ ok: false, status: 400, code: "INVALID_LICENSE_FILE_URL" });
  });
});
