import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/db", () => ({ prisma: { auctioneer: {}, licensedAuctionAgency: {} } }));

import {
  auctionLicenseDenyResponse,
  checkAuctionAgencyLicense,
  type AgencyLicenseSnapshot,
} from "@/lib/auction-license-guards";

const NOW = new Date("2026-12-02T00:00:00.000Z");
const future = new Date("2027-12-02T00:00:00.000Z");
const past = new Date("2025-12-02T00:00:00.000Z");

function base(): AgencyLicenseSnapshot {
  return {
    name: "测试拍卖有限公司",
    licenseNo: "TEST-001",
    status: "ACTIVE",
    licenseVerifiedAt: new Date("2026-11-01T00:00:00.000Z"),
    licenseValidTo: future,
  };
}

describe("F-09 持牌拍卖商资质强校验", () => {
  it("三项齐全时放行", () => {
    expect(checkAuctionAgencyLicense(base(), NOW)).toEqual({ ok: true });
  });

  it.each([
    ["status 非 ACTIVE", { status: "SUSPENDED" }, "机构状态为 SUSPENDED"],
    ["自助入驻 PENDING 未核验", { status: "PENDING", licenseVerifiedAt: null }, "机构状态为 PENDING"],
    ["licenseVerifiedAt 空", { licenseVerifiedAt: null }, "资质未完成人工核验"],
    ["licenseValidTo 空", { licenseValidTo: null }, "证书有效期缺失"],
    ["licenseValidTo 过期", { licenseValidTo: past }, "已过期"],
    ["机构档案缺失", null, "持牌机构档案不存在"],
  ])("%s → 403", (_name, patch, expected) => {
    const agency = patch === null ? null : { ...base(), ...patch };
    const result = checkAuctionAgencyLicense(agency, NOW);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toContain(expected);
      expect(auctionLicenseDenyResponse(result.reason).status).toBe(403);
    }
  });
});
