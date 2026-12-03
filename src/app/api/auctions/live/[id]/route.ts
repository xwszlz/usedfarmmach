/**
 * 真实拍卖（LIVE）只读场次详情 · 拍卖 v2
 * GET /api/auctions/live/{id}
 *
 * C3：带登录 token（Authorization: Bearer 或 token cookie）时带出「我的报名态」。
 * C4：成功响应 { success: true, data: LiveDetail }；总闸关闭 → 403。
 * 无站点闸：.com / .cn / 小程序使用同一契约。
 */
import { NextRequest, NextResponse } from "next/server";
import { getTokenFromHeaders, verifyToken } from "@/lib/auth";
import { assertAuctionFeatureEnabled } from "@/lib/auction-live-guards";
import { getLiveDetail } from "@/lib/auction-live-data";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
): Promise<NextResponse> {
  const gate = await assertAuctionFeatureEnabled();
  if (!gate.ok) return gate.error;

  const id = typeof params?.id === "string" ? params.id.trim() : "";
  if (!id) {
    return NextResponse.json({ success: false, error: "缺少拍卖 id" }, { status: 400 });
  }

  try {
    const token = getTokenFromHeaders(request.headers);
    const payload = token ? verifyToken(token) : null;
    const viewerId = payload?.userId ?? null;
    const detail = await getLiveDetail(id, viewerId, {
      gateOpen: true,
      isAdmin: payload?.role === "admin" || payload?.role === "super_admin",
    });
    if (!detail) {
      return NextResponse.json({ success: false, error: "真实拍卖场次不存在" }, { status: 404 });
    }
    return NextResponse.json({ success: true, data: detail });
  } catch (error) {
    console.error("Live auction detail error:", error);
    return NextResponse.json({ success: false, error: "真实拍卖详情读取失败" }, { status: 500 });
  }
}
