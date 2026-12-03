import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/db", () => ({
  prisma: {
    licensedAuctionAgency: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
    },
  },
}));

vi.mock("@/lib/auth", () => ({
  getTokenFromHeaders: vi.fn(),
  verifyToken: vi.fn(),
}));

import { prisma } from "@/lib/db";
import { getTokenFromHeaders, verifyToken } from "@/lib/auth";
import { POST } from "../route";

const VALID = {
  name: "河北某某拍卖有限公司",
  licenseNo: "HEB-AUC-2026-001",
  unifiedCreditCode: "91130100MA0ABCDEFG",
  licenseAuthority: "河北省商务厅",
  licenseValidTo: "2027-12-31",
  contactName: "张三",
  contactPhone: "13800138000",
  licenseFileUrl: "/uploads/auction-agency/license.pdf",
};

function req(body: unknown, withAuth = true) {
  return new NextRequest("https://usedfarmmach.com/api/auction-agencies/apply", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(withAuth ? { authorization: "Bearer token-u1" } : {}),
    },
    body: JSON.stringify(body),
  });
}

function login() {
  vi.mocked(getTokenFromHeaders).mockReturnValue("token-u1");
  vi.mocked(verifyToken).mockReturnValue({ userId: "user-1", role: "seller", tier: "free" });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getTokenFromHeaders).mockReturnValue(null);
  vi.mocked(verifyToken).mockReturnValue(null);
  vi.mocked(prisma.licensedAuctionAgency.findUnique).mockResolvedValue(null);
  vi.mocked(prisma.licensedAuctionAgency.findFirst).mockResolvedValue(null);
  vi.mocked(prisma.licensedAuctionAgency.create).mockImplementation(({ data }: any) =>
    ({
      id: "agency-1",
      createdAt: new Date("2026-12-03T00:00:00.000Z"),
      ...data,
    }) as any
  );
});

describe("POST /api/auction-agencies/apply", () => {
  it("匿名提交 → 401", async () => {
    const res = await POST(req(VALID, false));
    expect(res.status).toBe(401);
    expect(prisma.licensedAuctionAgency.create).not.toHaveBeenCalled();
  });

  it("合法提交落 PENDING 且核验字段为空", async () => {
    login();
    const res = await POST(req(VALID));
    expect(res.status).toBe(201);
    const createArg = vi.mocked(prisma.licensedAuctionAgency.create).mock.calls[0][0] as any;
    expect(createArg.data.status).toBe("PENDING");
    expect(createArg.data.licenseVerifiedAt).toBeNull();
    expect(createArg.data.licenseVerifiedBy).toBeNull();
    expect(createArg.data.remark).toContain("user-1");
    const json = await res.json();
    expect(json.data.status).toBe("PENDING");
  });

  it("证书编号重复 → 409，不创建", async () => {
    login();
    vi.mocked(prisma.licensedAuctionAgency.findFirst).mockResolvedValueOnce({ id: "existing" } as any);
    const res = await POST(req(VALID));
    expect(res.status).toBe(409);
    expect(prisma.licensedAuctionAgency.create).not.toHaveBeenCalled();
  });

  it("licenseNo 大小写两形提交第二次 → 409，且出口归一为大写", async () => {
    login();
    vi.mocked(prisma.licensedAuctionAgency.findFirst)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: "existing-normalized" } as any);

    const first = await POST(req(VALID));
    expect(first.status).toBe(201);
    const createArg = vi.mocked(prisma.licensedAuctionAgency.create).mock.calls[0][0] as any;
    expect(createArg.data.licenseNo).toBe("HEB-AUC-2026-001");

    const second = await POST(req({ ...VALID, licenseNo: "heb-auc-2026-001" }));
    expect(second.status).toBe(409);
    expect(prisma.licensedAuctionAgency.create).toHaveBeenCalledTimes(1);
    const duplicateQuery = vi.mocked(prisma.licensedAuctionAgency.findFirst).mock.calls[1]?.[0] as any;
    expect(duplicateQuery?.where.licenseNo).toEqual({
      equals: "HEB-AUC-2026-001",
      mode: "insensitive",
    });
  });

  it("过期证书 → 400", async () => {
    login();
    const res = await POST(req({ ...VALID, licenseValidTo: "2025-01-01" }));
    expect(res.status).toBe(400);
    expect(prisma.licensedAuctionAgency.create).not.toHaveBeenCalled();
  });

  it("外链扫描件 → 400", async () => {
    login();
    const res = await POST(req({ ...VALID, licenseFileUrl: "https://evil.example.com/license.pdf" }));
    expect(res.status).toBe(400);
    expect(prisma.licensedAuctionAgency.create).not.toHaveBeenCalled();
  });
});
