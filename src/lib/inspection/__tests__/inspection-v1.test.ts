/**
 * V1.0 送检链核心不变量：5 态状态机 + VOID 分母 + PII 白名单审计 + Zoho 站点守卫。
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/config/site", () => ({
  isCnSite: vi.fn(() => false),
  isComSite: vi.fn(() => true),
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    piiAuditLog: { create: vi.fn(async () => ({})) },
  },
}));

import { isCnSite, isComSite } from "@/config/site";
import { prisma } from "@/lib/db";
import {
  assertInspectionTransition,
  canCancelInspection,
  isConversionDenominatorStatus,
  isTerminalInspectionStatus,
  nextStatusForCancel,
  InspectionStateError,
  CONVERSION_STATUSES,
} from "../status-machine";
import { parseInspectionPii } from "../pii-whitelist";
import { buildZohoInspectionUrl, ZohoPrefillNotAllowedError } from "../zoho-url";

const VALID = {
  productId: "p_123",
  model: "John Deere 9500",
  year: 2020,
  hours: 1250,
  country: "DE",
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(isCnSite).mockReturnValue(false);
  vi.mocked(isComSite).mockReturnValue(true);
  vi.stubGlobal("fetch", vi.fn());
});

describe("状态机：5 态 + VOID", () => {
  it("正向链路 PENDING_SUBMIT→SUBMITTED→INSPECTING→REPORT_READY→PUBLISHED 全部合法", () => {
    const chain = ["PENDING_SUBMIT", "SUBMITTED", "INSPECTING", "REPORT_READY", "PUBLISHED"];
    for (let i = 0; i < chain.length - 1; i++) {
      expect(() => assertInspectionTransition(chain[i], chain[i + 1])).not.toThrow();
    }
    expect(canCancelInspection("PENDING_SUBMIT")).toBe(true);
    expect(canCancelInspection("SUBMITTED")).toBe(true);
  });

  it("只有 PENDING_SUBMIT/SUBMITTED 可取消，其余状态不可取消", () => {
    expect(nextStatusForCancel("SUBMITTED")).toBe("VOID");
    for (const s of ["INSPECTING", "REPORT_READY", "PUBLISHED", "VOID"]) {
      expect(canCancelInspection(s)).toBe(false);
      expect(() => nextStatusForCancel(s)).toThrow(InspectionStateError);
    }
  });

  it("终态不可逆：PUBLISHED/VOID 不能迁移，任何回退都被拒绝", () => {
    expect(isTerminalInspectionStatus("PUBLISHED")).toBe(true);
    expect(isTerminalInspectionStatus("VOID")).toBe(true);
    expect(() => assertInspectionTransition("PUBLISHED", "REPORT_READY")).toThrow();
    expect(() => assertInspectionTransition("VOID", "PENDING_SUBMIT")).toThrow();
    expect(() => assertInspectionTransition("INSPECTING", "SUBMITTED")).toThrow();
  });

  it("VOID 不计入转化率分母，其他 5 态计入", () => {
    expect(CONVERSION_STATUSES).toHaveLength(5);
    expect(CONVERSION_STATUSES).not.toContain("VOID");
    expect(isConversionDenominatorStatus("VOID")).toBe(false);
    for (const s of CONVERSION_STATUSES) {
      expect(isConversionDenominatorStatus(s)).toBe(true);
    }
  });
});

describe("PII 白名单", () => {
  it("合法 5 字段通过 strict 校验", async () => {
    const result = await parseInspectionPii(VALID, "u1");
    expect(result.ok).toBe(true);
    expect(prisma.piiAuditLog.create).not.toHaveBeenCalled();
  });

  it("多一个 phone 字段 → 400 + 审计留痕（只记字段名不记值）", async () => {
    const secretPhone = "13800138000";
    const result = await parseInspectionPii({ ...VALID, phone: secretPhone, name: "张三" }, "u1");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.status).toBe(400);
    expect(result.rejectedKeys).toEqual(expect.arrayContaining(["phone", "name"]));

    expect(prisma.piiAuditLog.create).toHaveBeenCalledTimes(1);
    const audit = vi.mocked(prisma.piiAuditLog.create).mock.calls[0][0] as {
      data: { actorId: string; field: string; action: string; purpose: string | null };
    };
    expect(audit.data.actorId).toBe("u1");
    expect(JSON.stringify(audit.data)).not.toContain(secretPhone);
    expect(JSON.stringify(audit.data)).not.toContain("张三");
    expect(audit.data.action).toContain("phone");
  });
});

describe("Zoho 预填 URL", () => {
  it("只含白名单 5 字段，域名固定 forms.zohopublic.eu，且无任何 PII", () => {
    const url = new URL(buildZohoInspectionUrl(VALID));
    expect(url.hostname).toBe("forms.zohopublic.eu");
    expect([...url.searchParams.keys()].sort()).toEqual(
      ["country", "hours", "model", "productId", "year"].sort()
    );
    expect(url.search).not.toMatch(/name|phone|email|address|contact/i);
    expect(url.searchParams.get("productId")).toBe("p_123");
    expect(url.searchParams.get("model")).toBe("John Deere 9500");
  });

  it(".cn 站点不生成 Zoho URL、不发起任何第三方请求", () => {
    vi.mocked(isCnSite).mockReturnValue(true);
    expect(() => buildZohoInspectionUrl(VALID)).toThrow(ZohoPrefillNotAllowedError);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("非 .com 站点同样禁止", () => {
    vi.mocked(isComSite).mockReturnValue(false);
    expect(() => buildZohoInspectionUrl(VALID)).toThrow(ZohoPrefillNotAllowedError);
  });
});
