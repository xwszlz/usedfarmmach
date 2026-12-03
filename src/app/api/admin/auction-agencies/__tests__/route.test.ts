import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/db", () => ({
  prisma: {
    licensedAuctionAgency: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
  },
}));

vi.mock("@/lib/auth", () => ({
  getTokenFromHeaders: vi.fn(),
  verifyToken: vi.fn(),
}));

import { prisma } from "@/lib/db";
import { getTokenFromHeaders, verifyToken } from "@/lib/auth";
import { PATCH } from "../route";
import { checkAuctionAgencyLicense } from "@/lib/auction-license-guards";

const NOW = new Date("2026-12-03T00:00:00.000Z");
const PENDING_AGENCY = {
  id: "agency-1",
  name: "河北某某拍卖有限公司",
  licenseNo: "HEB-AUC-2026-001",
  licenseFileUrl: "/uploads/auction-agency/license.pdf",
  licenseValidTo: new Date("2027-12-31T23:59:59.999Z"),
  status: "PENDING",
  licenseVerifiedAt: null,
  licenseVerifiedBy: null,
  remark: null,
};

function req(body: unknown, withAuth = true) {
  return new NextRequest("https://usedfarmmach.com/api/admin/auction-agencies", {
    method: "PATCH",
    headers: {
      "content-type": "application/json",
      ...(withAuth ? { authorization: "Bearer admin-token" } : {}),
    },
    body: JSON.stringify(body),
  });
}

function adminLogin() {
  vi.mocked(getTokenFromHeaders).mockReturnValue("admin-token");
  vi.mocked(verifyToken).mockReturnValue({ userId: "admin-1", role: "admin", tier: "free" });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getTokenFromHeaders).mockReturnValue(null);
  vi.mocked(verifyToken).mockReturnValue(null);
  vi.mocked(prisma.licensedAuctionAgency.findUnique).mockResolvedValue({ ...PENDING_AGENCY } as any);
  vi.mocked(prisma.licensedAuctionAgency.update).mockImplementation(({ data }: any) =>
    ({
      ...PENDING_AGENCY,
      ...data,
    }) as any
  );
});

describe("PATCH /api/admin/auction-agencies（A1 审核闭环）", () => {
  it("PENDING 机构天然被逐商闸拒绝", () => {
    const result = checkAuctionAgencyLicense(PENDING_AGENCY, NOW);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain("PENDING");
  });

  it("匿名审核 → 401", async () => {
    const res = await PATCH(req({ id: "agency-1", action: "verify" }, false));
    expect(res.status).toBe(401);
    expect(prisma.licensedAuctionAgency.update).not.toHaveBeenCalled();
  });

  it("verify 后 ACTIVE + 已核验，逐商闸放行", async () => {
    adminLogin();
    const res = await PATCH(req({ id: "agency-1", action: "verify" }));
    expect(res.status).toBe(200);
    const data = vi.mocked(prisma.licensedAuctionAgency.update).mock.calls[0][0].data as any;
    expect(data.status).toBe("ACTIVE");
    expect(data.licenseVerifiedAt).toBeInstanceOf(Date);
    expect(data.licenseVerifiedBy).toBe("admin-1");
    expect(checkAuctionAgencyLicense({ ...PENDING_AGENCY, ...data }, NOW)).toEqual({ ok: true });
  });

  it("REVOKED → verify 返回 409，状态不变", async () => {
    adminLogin();
    vi.mocked(prisma.licensedAuctionAgency.findUnique).mockResolvedValueOnce({
      ...PENDING_AGENCY,
      status: "REVOKED",
      licenseVerifiedBy: "admin-0",
    } as any);
    const res = await PATCH(req({ id: "agency-1", action: "verify" }));
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.error).toContain("已吊销机构不得直接核验");
    expect(prisma.licensedAuctionAgency.update).not.toHaveBeenCalled();
  });

  it("reject 后 REVOKED + 核验留痕，逐商闸仍拒绝", async () => {
    adminLogin();
    const res = await PATCH(req({ id: "agency-1", action: "reject" }));
    expect(res.status).toBe(200);
    const data = vi.mocked(prisma.licensedAuctionAgency.update).mock.calls[0][0].data as any;
    expect(data.status).toBe("REVOKED");
    expect(data.licenseVerifiedAt).toBeNull();
    expect(data.licenseVerifiedBy).toBe("admin-1");
    expect(checkAuctionAgencyLicense({ ...PENDING_AGENCY, ...data }, NOW).ok).toBe(false);
  });

  it("未知 action → 400", async () => {
    adminLogin();
    const res = await PATCH(req({ id: "agency-1", action: "approve" }));
    expect(res.status).toBe(400);
    expect(prisma.licensedAuctionAgency.update).not.toHaveBeenCalled();
  });
});
