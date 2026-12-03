/**
 * 真实拍卖（LIVE）场次详情 · Server Component（U2）
 *
 * RSC 直读数据层并注入 props；登录态优先取 Bearer / token cookie，
 * 浏览器 localStorage 登录态由客户端组件再调 GET /api/auctions/live/[id] 补齐。
 * 两站全开放、无站点闸；总闸状态由数据层 fail-closed 读出。
 */
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { verifyToken } from "@/lib/auth";
import { getLiveDetail } from "@/lib/auction-live-data";
import { LiveAuctionDetail } from "@/components/auction/live/LiveAuctionDetail";

export const dynamic = "force-dynamic";

function getTokenFromHeaders(headersList: Headers): string | null {
  const auth = headersList.get("authorization");
  if (auth?.startsWith("Bearer ")) return auth.slice(7);
  const cookie = headersList.get("cookie");
  const match = cookie?.match(/token=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

export default async function LiveAuctionPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  if (!id) notFound();

  let viewerId: string | null = null;
  let isAdmin = false;
  try {
    const token = getTokenFromHeaders(headers());
    const payload = token ? verifyToken(token) : null;
    viewerId = payload?.userId ?? null;
    isAdmin = payload?.role === "admin" || payload?.role === "super_admin";
  } catch {
    viewerId = null;
    isAdmin = false;
  }

  let detail = null;
  try {
    detail = await getLiveDetail(id, viewerId, { isAdmin });
  } catch (error) {
    console.error("Live auction detail page lookup error:", error);
  }
  if (!detail) notFound();

  return <LiveAuctionDetail detail={detail} locale={locale} isAdmin={isAdmin} />;
}
