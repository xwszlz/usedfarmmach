/**
 * V1.0 送检 API 集成测试：POST 白名单、GET 鉴权直读、取消终态、后台回填终态不可逆。
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/db", () => ({
  prisma: {
    piiAuditLog: { create: vi.fn(async () => ({})) },
    user: { findUnique: vi.fn() },
    product: { findUnique: vi.fn() },
    inspectionSubmission: {
      findMany: vi.fn(async () => []),
      count: vi.fn(async () => 0),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: "s1", ...data })),
      findUnique: vi.fn(),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: "s1", ...data })),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
  },
}));

vi.mock("@/lib/auth", () => ({
  getTokenFromHeaders: vi.fn(() => null),
  getUserFromToken: vi.fn(async () => null),
  verifyToken: vi.fn(() => null),
}));

vi.mock("@/lib/raw-listing/admin-auth", () => ({
  requireRawListingAdmin: vi.fn(async () => ({ ok: true, userId: "admin1", role: "admin" })),
}));

import { prisma } from "@/lib/db";
import { getTokenFromHeaders, getUserFromToken } from "@/lib/auth";
import { GET, POST } from "../route";
import { POST as CANCEL } from "../[id]/cancel/route";
import { PATCH } from "../../admin/inspections/[id]/route";

const VALID = {
  productId: "p_123",
  model: "Kuhn  boutique",
  year: 2019,
  hours: 900,
  country: "FR",
};

function req(url: string, body?: unknown, headers: Record<string, string> = {}) {
  return new NextRequest(url, {
    method: body === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json", ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

function sellerLogin() {
  vi.mocked(getTokenFromHeaders).mockReturnValue("token-u1");
  vi.mocked(getUserFromToken).mockResolvedValue({ id: "u1", role: "seller" } as any);
  vi.mocked(prisma.product.findUnique).mockResolvedValue({ id: "p_123", sellerId: "u1" } as any);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getTokenFromHeaders).mockReturnValue(null);
  vi.mocked(getUserFromToken).mockResolvedValue(null);
  vi.mocked(prisma.product.findUnique).mockResolvedValue({ id: "p_123", sellerId: "u1" } as any);
  vi.mocked(prisma.inspectionSubmission.findMany).mockResolvedValue([] as any);
  vi.mocked(prisma.inspectionSubmission.count).mockResolvedValue(0);
  delete process.env.MINIAPP_API_KEY;
});

describe("POST /api/inspections", () => {
  it("卖家可创建送检单，DB 只写白名单 + 提交人/状态", async () => {
    sellerLogin();
    const res = await POST(req("https://usedfarmmach.com/api/inspections", VALID));
    expect(res.status).toBe(201);
    expect(prisma.inspectionSubmission.create).toHaveBeenCalledTimes(1);
    const data = vi.mocked(prisma.inspectionSubmission.create).mock.calls[0][0].data as Record<string, unknown>;
    expect(Object.keys(data).sort()).toEqual(
      ["country", "hours", "inspectorId", "model", "productId", "status", "year"].sort()
    );
    expect(data.status).toBe("PENDING_SUBMIT");
    expect(data.inspectorId).toBe("u1");
  });

  it("夹带 phone/name → 400 + PiiAuditLog 越界告警，且不创建送检单", async () => {
    sellerLogin();
    const res = await POST(req("https://usedfarmmach.com/api/inspections", {
      ...VALID,
      phone: "13800138000",
      name: "张三",
    }));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.code).toBe("PII_WHITELIST_VIOLATION");
    expect(prisma.inspectionSubmission.create).not.toHaveBeenCalled();
    expect(prisma.piiAuditLog.create).toHaveBeenCalledTimes(1);
  });

  it("匿名 POST → 401", async () => {
    const res = await POST(req("https://usedfarmmach.com/api/inspections", VALID));
    expect(res.status).toBe(401);
  });
});

describe("GET /api/inspections", () => {
  it("卖家直读实时 DB，返回 6 状态且 no-store，无 public 接口语义", async () => {
    sellerLogin();
    vi.mocked(prisma.inspectionSubmission.findMany).mockResolvedValue([
      { id: "s1", status: "VOID", productId: "p_123" },
    ] as any);
    const res = await GET(req("https://usedfarmmach.com/api/inspections?productId=p_123"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const json = await res.json();
    expect(json.data).toHaveLength(1);
    expect(json.statuses).toEqual(
      expect.arrayContaining(["PENDING_SUBMIT", "SUBMITTED", "INSPECTING", "REPORT_READY", "PUBLISHED", "VOID"])
    );
  });

  it("匿名 GET → 401", async () => {
    const res = await GET(req("https://usedfarmmach.com/api/inspections?productId=p_123"));
    expect(res.status).toBe(401);
  });
});

describe("取消与后台回填", () => {
  it("PUBLISHED 终态不可取消 → 409；SUBMITTED 可取消为 VOID", async () => {
    sellerLogin();
    vi.mocked(prisma.inspectionSubmission.findUnique).mockResolvedValueOnce({
      productId: "p_123", status: "PUBLISHED",
    } as any);
    let res = await CANCEL(req("https://usedfarmmach.com/api/inspections/s1/cancel"), {
      params: Promise.resolve({ id: "s1" }),
    });
    expect(res.status).toBe(409);

    vi.mocked(prisma.inspectionSubmission.findUnique).mockResolvedValueOnce({
      productId: "p_123", status: "SUBMITTED",
    } as any);
    res = await CANCEL(req("https://usedfarmmach.com/api/inspections/s1/cancel"), {
      params: Promise.resolve({ id: "s1" }),
    });
    expect(res.status).toBe(200);
    expect(prisma.inspectionSubmission.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: "VOID" } })
    );
  });

  it("后台回填 5 字段 → REPORT_READY；PUBLISHED 终态回退 → 409", async () => {
    const patch = {
      reportNo: "R-2026-001",
      reportImg: "https://cdn.example.com/r.jpg",
      reportGrade: "A",
      reportDate: "2026-11-20T00:00:00.000Z",
      reportOrg: "SGS",
      status: "REPORT_READY",
    };
    const patchReq = () =>
      new NextRequest("https://usedfarmmach.com/api/admin/inspections/s1", {
        method: "PATCH",
        headers: { "content-type": "application/json", authorization: "Bearer admin" },
        body: JSON.stringify(patch),
      });

    vi.mocked(prisma.inspectionSubmission.findUnique).mockResolvedValueOnce({
      id: "s1", status: "SUBMITTED", reportNo: null, reportImg: null, reportGrade: null,
      reportDate: null, reportOrg: null,
    } as any);
    let res = await PATCH(patchReq(), { params: Promise.resolve({ id: "s1" }) });
    expect(res.status).toBe(200);
    expect(prisma.inspectionSubmission.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: "REPORT_READY", reportNo: "R-2026-001" }) })
    );

    vi.mocked(prisma.inspectionSubmission.findUnique).mockResolvedValueOnce({
      id: "s1", status: "PUBLISHED", reportNo: "R-2026-001", reportImg: "https://cdn.example.com/r.jpg",
      reportGrade: "A", reportDate: new Date("2026-11-20"), reportOrg: "SGS",
    } as any);
    res = await PATCH(patchReq(), { params: Promise.resolve({ id: "s1" }) });
    expect(res.status).toBe(409);
  });
});
