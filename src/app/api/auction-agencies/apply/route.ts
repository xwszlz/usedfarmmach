/**
 * 持牌拍卖机构自助入驻（A1 公开入口）
 *
 * POST /api/auction-agencies/apply — 登录用户提交机构资料，落库固定为 PENDING/未核验。
 *
 * 合规语义：
 *   - 入驻成功只是提交申请，不代表平台自身持有拍卖资质，也不代表该机构可开拍；
 *   - 必须先由 admin 人工核验（PATCH /api/admin/auction-agencies action=verify），
 *     再经 SystemConfig 全站总闸 + checkAuctionAgencyLicense() 逐商闸，才可进入真实拍卖；
 *   - 平台自身不申请拍卖资质、不做拍卖人。
 */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getTokenFromHeaders, verifyToken } from "@/lib/auth";
import { validateAgencyApply } from "@/lib/auction-agency-apply";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest): Promise<NextResponse> {
  const token = getTokenFromHeaders(req.headers);
  if (!token) {
    return NextResponse.json(
      { success: false, code: "LOGIN_REQUIRED", error: "请先登录后再提交入驻申请" },
      { status: 401 }
    );
  }
  const payload = verifyToken(token);
  if (!payload) {
    return NextResponse.json(
      { success: false, code: "INVALID_TOKEN", error: "登录状态无效，请重新登录" },
      { status: 401 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { success: false, code: "INVALID_JSON", error: "请求体解析失败" },
      { status: 400 }
    );
  }

  const validated = validateAgencyApply(body);
  if (!validated.ok) {
    const { status, code, error } = validated;
    return NextResponse.json({ success: false, code, error }, { status });
  }

  const { data } = validated;
  try {
    // data.licenseNo 已是归一大写值；查重必须大小写不敏感，兼容存量库中的混合大小写旧档案。
    const duplicate = await prisma.licensedAuctionAgency.findFirst({
      where: { licenseNo: { equals: data.licenseNo, mode: "insensitive" } },
      select: { id: true },
    });
    if (duplicate) {
      return NextResponse.json(
        {
          success: false,
          code: "LICENSE_NO_EXISTS",
          error: "该《拍卖经营批准证书》编号已登记，请勿重复提交",
        },
        { status: 409 }
      );
    }

    const trace = `自助入驻申请（提交用户：${payload.userId}）`;
    const created = await prisma.licensedAuctionAgency.create({
      data: {
        ...data,
        status: "PENDING",
        licenseVerifiedAt: null,
        licenseVerifiedBy: null,
        remark: data.remark ? `${data.remark}；${trace}`.slice(0, 1000) : trace,
      },
    });

    return NextResponse.json(
      {
        success: true,
        data: {
          id: created.id,
          name: created.name,
          licenseNo: created.licenseNo,
          status: created.status,
          licenseVerifiedAt: created.licenseVerifiedAt,
          createdAt: created.createdAt,
        },
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    if (err && typeof err === "object" && "code" in err && (err as { code?: string }).code === "P2002") {
      return NextResponse.json(
        {
          success: false,
          code: "LICENSE_NO_EXISTS",
          error: "该《拍卖经营批准证书》编号已登记，请勿重复提交",
        },
        { status: 409 }
      );
    }
    console.error("Auction agency self-service apply error:", err);
    return NextResponse.json(
      { success: false, code: "APPLY_FAILED", error: "入驻申请提交失败，请稍后再试" },
      { status: 500 }
    );
  }
}
