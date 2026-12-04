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

/** 逐笔出价记录：bidderNo 为服务端 HMAC 派生的场次级 8 位 hex，绝不含 bidderId 原值 */
export interface LiveBidHistoryItem {
  bidderNo: string;
  amount: number;
  createdAt: string;
  /** leading | outbid | invalid；至少区分领先与出局 */
  status: "leading" | "outbid" | "invalid";
}

/** 竞品对齐的结构化调查表：现有 Product 无字段来源时统一为 null，前端显示「—」 */
export interface LiveAuctionSurvey {
  coreComponentsModified: string | null;
  invoice: string | null;
  nameplate: string | null;
  certificate: string | null;
  fuelType: string | null;
  equipmentSource: string | null;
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

  /** 逐笔出价（脱敏）。无密钥 / 碰撞未消解时为空数组，不暴露原始竞买人 id。 */
  bidHistory: LiveBidHistoryItem[];
  /** 延时次数：当前 schema 无计数器也无审计可推算，恒为 0，前端显示占位。 */
  extensionCount: number;
  /** 围观人数：当前无独立数据源，恒为 0，前端显示占位。 */
  viewerCount: number;
  /** 开拍提醒人数：当前无数据源，恒为 0，前端显示占位。 */
  reminderCount: number;
  /** 附件 HTML（公告 / 竞买须知）与尽调要点 */
  announcementHtml: string | null;
  contractHtml: string | null;
  evaluationPrice: number | null;
  knownFlaws: string | null;
  survey: LiveAuctionSurvey;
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
