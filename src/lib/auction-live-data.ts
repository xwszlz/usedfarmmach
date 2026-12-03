/**
 * 真实拍卖（LIVE）只读数据层 · 拍卖 v2
 *
 * 供 RSC（频道页 / 详情页）与只读 GET API 共用，避免 Prisma 查询散落。
 * 不写库、不改总闸、不触碰支付网关：deposit / settle 始终由既有 STUB 写 API 处理。
 *
 * 总闸（SystemConfig key=auction_live_qualification_granted）缺省或读取失败一律 false，
 * fail-closed 与 assertAuctionFeatureEnabled() 的 403 口径一致。
 */

import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import type {
  LiveDetail,
  LiveListItem,
  LiveMyRegistration,
  LiveSettlementView,
} from "@/lib/auction-live-types";

export const LIVE_GATE_KEY = "auction_live_qualification_granted";

/**
 * 默认展示的 LIVE 状态：排除 LIVE_DRAFT，避免未发布场次对外可见。
 * 已完成 / 流拍场次保留在列表中，便于竞买人回到详情页查看结果与结算单。
 */
export const LIVE_DEFAULT_STATUSES: readonly string[] = [
  "LIVE_OPEN",
  "LIVE_BIDDING",
  "LIVE_HAMMERED",
  "LIVE_SETTLED",
  "LIVE_PASSED",
];

type AuctionWithCredits = Prisma.AuctionGetPayload<{
  include: { licensedAgency: true; auctioneer: true };
}>;

type RegistrationRow = {
  id: string;
  eligible: boolean;
  depositPaid: boolean;
};

type SettlementRow = {
  buyerPaid: number;
  hammerPrice: number;
  commission: number;
  status: string;
};

export interface LiveDetailOptions {
  /** 由 RSC / API 显式注入；不传时以总闸真实状态为准 */
  gateOpen?: boolean;
  /** 由 token 的 admin / super_admin 角色注入；不传时以 viewerId 对应 DB 角色为准 */
  isAdmin?: boolean;
}

function toIso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

/** C2：Auction + 机构/拍卖师 → 列表项（所有字段为可序列化值） */
export function toListItem(auction: AuctionWithCredits): LiveListItem {
  return {
    id: auction.id,
    bargainNo: auction.bargainNo,
    title: auction.title,
    coverImage: auction.coverImage,
    status: auction.status,
    auctionMode: auction.auctionMode,
    startPrice: auction.startPrice,
    reservePrice: auction.reservePrice,
    priceIncrement: auction.priceIncrement,
    deposit: auction.deposit,
    startTime: toIso(auction.startTime),
    endTime: toIso(auction.endTime),
    winningBid: auction.winningBid,
    totalBids: auction.totalBids,
    totalBidders: auction.totalBidders,
    licensedAgency: auction.licensedAgency
      ? {
          id: auction.licensedAgency.id,
          name: auction.licensedAgency.name,
          licenseNo: auction.licensedAgency.licenseNo,
        }
      : null,
    auctioneerName: auction.auctioneer?.realName ?? null,
  };
}

/** C4：Auction + 我的报名 + 结算单 → 详情 */
export function toDetail(
  auction: AuctionWithCredits,
  registration: RegistrationRow | null,
  settlement: SettlementRow | null,
  options: LiveDetailOptions = {}
): LiveDetail {
  const base = toListItem(auction);
  const agency = auction.licensedAgency;
  const myRegistration: LiveMyRegistration | null = registration
    ? {
        id: registration.id,
        eligible: registration.eligible,
        depositPaid: registration.depositPaid,
      }
    : null;
  const settlementView: LiveSettlementView | null = settlement
    ? {
        buyerPaid: settlement.buyerPaid,
        hammerPrice: settlement.hammerPrice,
        commission: settlement.commission,
        status: settlement.status,
      }
    : null;

  return {
    ...base,
    description: auction.description,
    // 与 C8 一致：证书编号属于合作机构，env 仅作存量兜底，绝不表示平台自有资质。
    licenseNo: agency?.licenseNo ?? null,
    agency: agency
      ? {
          name: agency.name,
          licenseNo: agency.licenseNo,
          licenseValidTo: toIso(agency.licenseValidTo),
          licenseFileUrl: agency.licenseFileUrl,
        }
      : null,
    auctioneer: auction.auctioneer
      ? { realName: auction.auctioneer.realName, licenseNo: auction.auctioneer.licenseNo }
      : null,
    settlement: settlementView,
    myRegistration,
    gateOpen: options.gateOpen ?? false,
    isAdmin: options.isAdmin ?? false,
  };
}

/**
 * 总闸状态（Server 直读，唯一前端真源）。
 * 缺省 / 读取失败 / 非 "true" 一律返回 false，与 API 403 一致。
 */
export async function getLiveGateOpen(): Promise<boolean> {
  try {
    const config = await prisma.systemConfig.findUnique({
      where: { key: LIVE_GATE_KEY },
      select: { value: true },
    });
    return config?.value === "true";
  } catch (error) {
    console.error("Auction live gate lookup error:", error);
    return false;
  }
}

/** C1/C2：只读 LIVE 场次列表；status 为逗号分隔的状态集合。 */
export async function getLiveList(status?: string | null): Promise<LiveListItem[]> {
  const requested = (status ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  const statuses = requested.length > 0 ? requested : LIVE_DEFAULT_STATUSES;

  const auctions = await prisma.auction.findMany({
    where: { auctionMode: "LIVE", status: { in: [...statuses] } },
    include: { licensedAgency: true, auctioneer: true },
    orderBy: [{ startTime: "desc" }, { createdAt: "desc" }],
    take: 50,
  });
  return auctions.map(toListItem);
}

/**
 * C3/C4：只读场次详情。viewerId 存在时带出「我的报名态」；
 * 场次不存在返回 null（由调用方决定 404 / notFound()）。
 */
export async function getLiveDetail(
  id: string,
  viewerId?: string | null,
  options: LiveDetailOptions = {}
): Promise<LiveDetail | null> {
  const [auction, registration, settlement, viewer] = await Promise.all([
    prisma.auction.findFirst({
      where: { id, auctionMode: "LIVE" },
      include: { licensedAgency: true, auctioneer: true },
    }),
    viewerId
      ? prisma.auctionRegistration.findUnique({
          where: { auctionId_bidderId: { auctionId: id, bidderId: viewerId } },
          select: { id: true, eligible: true, depositPaid: true },
        })
      : Promise.resolve(null),
    prisma.settlement.findUnique({
      where: { auctionId: id },
      select: { buyerPaid: true, hammerPrice: true, commission: true, status: true },
    }),
    viewerId
      ? prisma.user.findUnique({ where: { id: viewerId }, select: { role: true } })
      : Promise.resolve(null),
  ]);

  if (!auction) return null;

  const gateOpen = options.gateOpen ?? (await getLiveGateOpen());
  const viewerIsAdmin = viewer?.role === "admin" || viewer?.role === "super_admin";
  const isAdmin = options.isAdmin ?? viewerIsAdmin;

  return toDetail(auction, registration, settlement, { gateOpen, isAdmin });
}
