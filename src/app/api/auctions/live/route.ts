/**
 * 真实拍卖（LIVE）只读场次列表 · 拍卖 v2
 * GET /api/auctions/live?status=LIVE_OPEN,LIVE_BIDDING
 *
 * C1：总闸关闭（SystemConfig 缺省或非 "true"）→ 403「拍卖业务尚未开放」。
 * C2：成功响应 { success: true, data: LiveListItem[] }。
 * 两站全开放：无站点闸，只有总闸与逐拍卖商资质闸（后者用于写 API）。
 */
import { NextRequest, NextResponse } from "next/server";
import { assertAuctionFeatureEnabled } from "@/lib/auction-live-guards";
import { getLiveList } from "@/lib/auction-live-data";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const gate = await assertAuctionFeatureEnabled();
  if (!gate.ok) return gate.error;

  try {
    const status = new URL(request.url).searchParams.get("status");
    const data = await getLiveList(status);
    return NextResponse.json({ success: true, data });
  } catch (error) {
    console.error("Live auction list error:", error);
    return NextResponse.json({ success: false, error: "真实拍卖场次读取失败" }, { status: 500 });
  }
}
