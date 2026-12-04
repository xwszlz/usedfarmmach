/**
 * 真实拍卖（LIVE）Web / 小程序共享数据契约 · 拍卖 v2
 *
 * 对应架构文档 §8.1 C1–C8。所有时间统一序列化为 ISO-8601 字符串，
 * 金额统一为 number（人民币元），保证 RSC props 与 HTTP JSON 完全同形。
 *
 * 合规铁律：
 * - licensedAgency / agency 表示**合作持牌拍卖机构**，不是平台自有资质；
 * - Settlement 只有 commission（全额归机构），没有 platformFee / platformCommission；
 * - LIVE 列表/详情不涉及支付网关，前端不得把任何字段渲染成可支付入口。
 */

import type { LicensedAgencyCreditData } from "@/components/auction/licensed-agency-credit";

/** C2：列表项里的合作机构最小公示信息 */
export interface LiveAgencySummary {
  id: string;
  name: string;
  licenseNo: string;
}

/** C2：GET /api/auctions/live 的单项数据 */
export interface LiveListItem {
  id: string;
  bargainNo: string;
  title: string;
  coverImage: string | null;
  status: string;
  auctionMode: string;
  startPrice: number;
  reservePrice: number | null;
  priceIncrement: number;
  deposit: number;
  startTime: string | null;
  endTime: string | null;
  winningBid: number | null;
  totalBids: number;
  totalBidders: number;
  licensedAgency: LiveAgencySummary | null;
  auctioneerName: string | null;
}

/** C4：持牌机构完整公示信息（证书编号归机构） */
export interface LiveAgencyCredit {
  name: string;
  licenseNo: string;
  licenseValidTo: string | null;
  licenseFileUrl: string | null;
}

/** C4：主持拍卖师公示信息（拍卖师后补，可为空） */
export interface LiveAuctioneerCredit {
  realName: string;
  licenseNo: string;
}

/** C4：当前访客的报名 / 保证金资格状态 */
export interface LiveMyRegistration {
  id: string;
  eligible: boolean;
  depositPaid: boolean;
}

/** C4 / C7：结算单视图；无平台抽成字段 */
export interface LiveSettlementView {
  buyerPaid: number;
  hammerPrice: number;
  commission: number;
  status: string;
}

/**
 * AI 决策面板（additive）：拍卖关联产品的最小只读快照。
 *
 * 图片/视频 URL 在服务端经 getImageUrl / getVideoUrl 归一化为绝对地址，
 * 保证 RSC props 与 HTTP JSON 完全同形；仅承载展示与 AI 请求入参，
 * 不携带任何资金/佣金/归属字段。
 */
export interface LiveProductSummary {
  brandName: string;
  modelName: string;
  categoryName: string;
  year: number;
  workingHours: number | null;
  condition: string;
  location: string;
  priceCny: number;
  isChineseBrand: boolean;
  imageUrls: string[];
  videoUrls: string[];
}

/** C4：GET /api/auctions/live/[id] 的详情数据 */
export interface LiveDetail extends LiveListItem {
  description: string | null;
  licenseNo: string | null;
  agency: LiveAgencyCredit | null;
  auctioneer: LiveAuctioneerCredit | null;
  settlement: LiveSettlementView | null;
  myRegistration: LiveMyRegistration | null;
  gateOpen: boolean;
  isAdmin: boolean;
  /** AI 决策面板：本场次关联的产品 id（Auction.productId 非 nullable） */
  productId: string;
  /** AI 决策面板：关联产品快照；产品关联缺失时省略，前端据此不渲染面板 */
  productSummary?: LiveProductSummary;
}

/** C8：频道页 Server → Client 注入的展示闸 props */
export interface LiveGateProps {
  liveGateOpen: boolean;
  isAdmin: boolean;
  agencyLicense: LicensedAgencyCreditData | null;
  licenseNo: string | null;
  site: "com" | "cn";
}

/** 详情页 RSC → Client 注入的 props（C4 + locale） */
export interface LiveDetailPageProps {
  detail: LiveDetail;
  locale: string;
  isAdmin: boolean;
}
