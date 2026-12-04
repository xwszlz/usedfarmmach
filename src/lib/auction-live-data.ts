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
import { getImageUrl, getVideoUrl } from "@/lib/image-url";
import { buildBidderNoMap } from "@/lib/auction-bidder-no";
import type {
  LiveAuctionSurvey,
  LiveBidHistoryItem,
  LiveDetail,
  LiveListItem,
  LiveMyRegistration,
  LiveProductSummary,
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

/**
 * AI 决策面板（additive）：详情查询额外带上关联产品及其品牌/品类/图片/视频。
 * 列表查询仍用 AuctionWithCredits，不受影响。
 */
type AuctionWithProduct = Prisma.AuctionGetPayload<{
  include: {
    licensedAgency: true;
    auctioneer: true;
    product: {
      include: { brand: true; category: true; images: true; videos: true };
    };
    // 逐笔出价记录：详情级 include，列表查询不带上，避免 N+1 / 体积膨胀。
    bids: { orderBy: [{ createdAt: "desc" }, { id: "desc" }] };
  };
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

/**
 * AI 决策面板（additive）：从 Auction.product 关联抽出最小只读快照。
 *
 * - 品牌/品类名固定取 nameEn || nameZh：RSC 与 GET API 走同一函数、结果完全同形，
 *   不因 locale 差异导致客户端带 token 重取后文案跳变；AI 请求入参用英文名同样有效。
 * - 图片/视频统一走服务端 getImageUrl / getVideoUrl 归一化成绝对 URL，
 *   客户端卡片（估值 / 深度分析 / 视觉识别）直接消费，无需再拼 OSS 前缀。
 * - 图片按 sortOrder 升序（与产品详情页一致），避免 ISR 重新生成时顺序漂移。
 */
function toProductSummary(auction: AuctionWithProduct): LiveProductSummary | undefined {
  const p = auction.product;
  if (!p) return undefined;
  const brand = p.brand;
  const category = p.category;
  const images = [...p.images]
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id))
    .map((img) => getImageUrl(img.url))
    .filter(Boolean);
  const videos = [...p.videos]
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id))
    .map((video) => getVideoUrl(video.url))
    .filter(Boolean);
  return {
    brandName: brand?.nameEn || brand?.nameZh || "",
    modelName: p.modelName,
    categoryName: category?.nameEn || category?.nameZh || "",
    year: p.year,
    workingHours: p.workingHours,
    condition: p.condition,
    location: p.location,
    priceCny: p.priceCny,
    isChineseBrand: brand?.isChineseBrand === true,
    imageUrls: images,
    videoUrls: videos,
  };
}

/**
 * 逐笔出价记录（脱敏）：先 HMAC 派生场次级竞买号并做碰撞检测，
 * 任何失败一律整场留空；返回结构里不存在 bidderId 原值。
 */
function toBidHistory(auction: AuctionWithProduct): LiveBidHistoryItem[] {
  const noMap = buildBidderNoMap(auction.bids, auction.id);
  if (!noMap) return [];

  const winningBid =
    auction.bids.find((bid) => bid.isWinning) ??
    [...auction.bids].sort(
      (a, b) => b.amount - a.amount || b.createdAt.getTime() - a.createdAt.getTime()
    )[0];

  return auction.bids.flatMap((bid) => {
    const bidderNo = noMap.get(bid.id);
    if (!bidderNo) return [];
    const status: LiveBidHistoryItem["status"] =
      bid.status === "rejected" || bid.status === "invalid"
        ? "invalid"
        : bid.id === winningBid?.id
          ? "leading"
          : "outbid";
    return [
      {
        bidderNo,
        amount: bid.amount,
        createdAt: toIso(bid.createdAt) ?? bid.createdAt.toISOString(),
        status,
      },
    ];
  });
}

/** 竞品对齐调查表：只填已有 Product 字段，缺失项保留 null 由前端显示「—」。 */
function toSurvey(auction: AuctionWithProduct): LiveAuctionSurvey {
  const product = auction.product;
  return {
    coreComponentsModified: null,
    invoice: null,
    nameplate: null,
    certificate: null,
    fuelType: product?.engineType ?? null,
    // 设备来源（单台设备的产地来源）目前没有权威字段，恒为 null：
    // - product.country 由 location 自由文本解析，表示「设备所在地国家」，不是产地；
    // - product.brand.originCountry 是「品牌国别」，同样不能代表这一台设备的来源。
    // 德国品牌二手机放在中国山东，两种取法都会得出错误结论（CN 或 DE），属语义造假。
    // 无数据源一律留 null，前端显示「—」；保留字段占位，待未来接入权威字段再填。
    equipmentSource: null,
  };
}

/** C4：Auction + 我的报名 + 结算单 → 详情 */
export function toDetail(
  auction: AuctionWithProduct,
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
  const productSummary = toProductSummary(auction);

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
    productId: auction.productId,
    ...(productSummary ? { productSummary } : {}),
    bidHistory: toBidHistory(auction),
    // schema 无延时计数器，也无 endTime 变更审计；不推算、不编造，前端显示「—」。
    extensionCount: 0,
    // Auction.viewCount 是页面浏览量，不等于实时围观人数；无数据源时留 0。
    viewerCount: 0,
    // 当前无开拍提醒表/字段，留 0。
    reminderCount: 0,
    announcementHtml: auction.announcementHtml ?? null,
    contractHtml: auction.contractHtml ?? null,
    evaluationPrice: auction.evaluationPrice ?? null,
    knownFlaws: auction.knownFlaws ?? null,
    survey: toSurvey(auction),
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
      include: {
        licensedAgency: true,
        auctioneer: true,
        // AI 决策面板（additive）：图片按 sortOrder 升序，与产品详情页口径一致。
        product: {
          include: {
            brand: true,
            category: true,
            images: { orderBy: [{ sortOrder: "asc" as const }, { id: "asc" as const }] },
            videos: { orderBy: [{ sortOrder: "asc" as const }, { id: "asc" as const }] },
          },
        },
        // 逐笔出价：详情级只读 include，写完立即由 HMAC 脱敏，不向网络回传 bidderId。
        bids: { orderBy: [{ createdAt: "desc" }, { id: "desc" }] },
      },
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
