"use client";

import { useState, useEffect } from "react";
import { useLocale } from "next-intl";
import Link from "next/link";
import { useTr } from "@/lib/i18n-tr";
import { translate } from "@/lib/i18n-runtime";
import { AuctionLicenseBadge } from "@/components/auction/auction-license-badge";
import {
  LicensedAgencyCredit,
  type LicensedAgencyCreditData,
} from "@/components/auction/licensed-agency-credit";
import { InternalTestBanner } from "@/components/auction/internal-test-banner";
import { formatCny } from "@/lib/rtl/format";

interface Bargain {
  id: string;
  bargainNo: string;
  title: string;
  askingPrice: number;
  status: string;
  acceptedPrice: number | null;
  totalBids: number;
  totalBidders: number;
  coverImage: string | null;
  viewCount: number;
  product: {
    id: string;
    modelName: string;
    year: number;
    workingHours: number | null;
    condition: string;
    location: string;
    priceCny: number | null;
    enginePower: number | null;
    driveSystem: string | null;
    brand: { nameZh: string; nameEn: string };
    images: { url: string }[];
  };
  seller: {
    id: string;
    companyName: string | null;
    username: string | null;
  };
  _count: { bids: number };
}

const STATUS_MAP: Record<string, { zh: string; en: string; bg: string; text: string }> = {
  active: { zh: "询价中", en: "Open", bg: "bg-emerald-500", text: "text-white" },
  accepted: { zh: "已成交", en: "Sold", bg: "bg-blue-500", text: "text-white" },
  cancelled: { zh: "已取消", en: "Cancelled", bg: "bg-gray-400", text: "text-white" },
};

const CONDITION_MAP: Record<string, { zh: string; en: string }> = {
  excellent: { zh: "优秀", en: "Excellent" },
  good: { zh: "良好", en: "Good" },
  fair: { zh: "一般", en: "Fair" },
  poor: { zh: "较差", en: "Poor" },
};

/** 真实拍卖上线后的差异化能力预览（P1 内部演示用，取证后陆续开放） */
const LIVE_PREVIEW_FEATURES: { icon: string; title: string; desc: string }[] = [
  {
    icon: "🤖",
    title: "AI 智能保留价",
    desc: "合法保留价机制，卖方净到手率 98%（扣除合作持牌机构 2% 佣金后），告别强制无底价对卖方的伤害。",
  },
  {
    icon: "🔍",
    title: "机况卡 2.0",
    desc: "AI 验机 + 结构化车况报告，单台成本 <¥200，车况透明可追溯。",
  },
  {
    icon: "⚡",
    title: "T+1 即时结算",
    desc: "全程中文 + 移动支付，落槌后次日结算，告别半个月账期。",
  },
  {
    icon: "🌾",
    title: "农业生态嵌入",
    desc: "展会 / 地头展 / 合作社 / 以旧换新 / 补贴，渠道即流量即信任。",
  },
  {
    icon: "📊",
    title: "农业数据护城河",
    desc: "竞价数据 → AI 基准价 → 保留价，越拍越准，形成数据飞轮。",
  },
  {
    icon: "🎯",
    title: "100% 农机垂直",
    desc: "只做二手农机，不做工程 / 运输混拍，专业度即壁垒。",
  },
];

export default function BargainsClient({
  auctionLicenseNo,
  agencyLicense,
  site,
  isAdmin,
}: {
  auctionLicenseNo: string | null;
  agencyLicense: LicensedAgencyCreditData | null;
  site: "com" | "cn";
  isAdmin: boolean;
}) {
  const locale = useLocale();
  const tr = useTr();
  const isCn = site === "cn";
  // F-09：DB 已核验机构优先，环境变量仅兜底；公示主体始终是合作持牌机构。
  const licenseNo = agencyLicense?.licenseNo ?? auctionLicenseNo;
  // 真实拍卖入口闸门：取证前仅管理员可见（合规红线：未取证不得对外展示）
  const canSeeLive = isCn && (isAdmin || !!licenseNo);
  const [bargains, setBargains] = useState<Bargain[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<string>("all");
  const [mode, setMode] = useState<"blind" | "live">("blind");

  useEffect(() => {
    fetchBargains();
  }, []);

  const fetchBargains = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/auctions?limit=50");
      if (res.ok) {
        const json = await res.json();
        if (json.success) setBargains(json.data || []);
      }
    } catch (err) {
      console.error("Failed to fetch bargains:", err);
    } finally {
      setLoading(false);
    }
  };

  // 获取所有询价（含已成交）用于统计
  const [allBargains, setAllBargains] = useState<Bargain[]>([]);
  useEffect(() => {
    fetch("/api/auctions?limit=100&status=all")
      .then((r) => r.json())
      .then((json) => {
        if (json.success) setAllBargains(json.data || []);
      })
      .catch(() => {});
  }, []);

  const filtered = filter === "all" ? bargains : bargains.filter((b) => b.status === filter);

  // 统计数据
  const activeCount = bargains.length;
  const minPrice = bargains.length > 0 ? Math.min(...bargains.map((b) => b.askingPrice || b.product.priceCny || 0)) : 0;
  const totalDeals = allBargains.filter((b) => b.status === "accepted").length;

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-700"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F9FAFC]">
      {/* Hero Header */}
      <div className="bg-[#1E40AF] px-6 py-10 md:px-12 md:py-12">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <div>
            <h1 className="text-3xl md:text-4xl font-bold text-white tracking-tight">
              {mode === "live" ? tr("真实拍卖") : tr("在线询价")}
            </h1>
            <p className="text-sm md:text-base text-blue-200 mt-2">
              {mode === "live"
                ? tr("由合作持牌拍卖机构依法举办，其拍卖师主持，价高者得")
                : tr("一对一报价，透明询价，高效成交高价值农机设备")}
            </p>
          </div>
          {mode === "blind" && (
            <div className="flex gap-8 md:gap-12">
              <div className="text-center">
                <p className="text-2xl md:text-3xl font-bold text-white font-mono">{activeCount}</p>
                <p className="text-xs text-blue-200 mt-1">{tr("正在询价")}</p>
              </div>
              <div className="text-center">
                <p className="text-2xl md:text-3xl font-bold text-white font-mono">{totalDeals}</p>
                <p className="text-xs text-blue-200 mt-1">{tr("已成交")}</p>
              </div>
              <div className="text-center">
                <p className="text-2xl md:text-3xl font-bold text-white font-mono">
                  {formatCny(minPrice > 0 ? Math.round(minPrice / 10000) : 0, locale)}
                  <span className="text-base">{tr("万")}</span>
                </p>
                <p className="text-xs text-blue-200 mt-1">{tr("起询价")}</p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 内部测试横幅：仅管理员可见，说明拍卖功能当前为 P1 占位（取证前勿宣传） */}
      {isAdmin && <InternalTestBanner site={site} />}

      {/* 拍卖经营资质公示（S4 / F-09，DB 已核验机构优先，仅 .cn 且已取证时渲染） */}
      <AuctionLicenseBadge licenseNo={licenseNo} variant="channel" />
      <LicensedAgencyCredit agency={agencyLicense} />

      {/* 模式切换（真实拍卖仅 .cn 展示） */}
      <div className="bg-white border-b border-gray-200 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-6 md:px-12 py-4 flex items-center justify-between">
          <div className="flex gap-2">
            <button
              onClick={() => setMode("blind")}
              className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                mode === "blind"
                  ? "bg-[#1E40AF] text-white"
                  : "bg-gray-100 text-gray-600 hover:bg-gray-200"
              }`}
            >
              {tr("在线询价")}
            </button>
            {canSeeLive && (
              <button
                onClick={() => setMode("live")}
                className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                  mode === "live"
                    ? "bg-[#1E40AF] text-white"
                    : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                }`}
              >
                {tr("真实拍卖")}
              </button>
            )}
          </div>
          {mode === "blind" && (
            <Link
              href={`/${locale}/auctions/rules`}
              className="text-sm text-gray-500 hover:text-[#1E40AF] flex items-center gap-1"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              {tr("询价规则")}
            </Link>
          )}
        </div>
      </div>

      {mode === "blind" || !canSeeLive ? (
        <>
          {/* Filter Bar */}
          <div className="bg-white border-b border-gray-200">
            <div className="max-w-7xl mx-auto px-6 md:px-12 py-4 flex items-center gap-2">
              {[
                { value: "all", label: tr("全部") },
                { value: "active", label: tr("询价中") },
                { value: "accepted", label: tr("已成交") },
              ].map((tab) => (
                <button
                  key={tab.value}
                  onClick={() => setFilter(tab.value)}
                  className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                    filter === tab.value
                      ? "bg-[#1E40AF] text-white"
                      : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Product Grid */}
          <div className="max-w-7xl mx-auto px-6 md:px-12 py-8">
            {filtered.length === 0 ? (
              <div className="text-center py-20 bg-white rounded-2xl border border-gray-200">
                <p className="text-gray-400 text-lg">
                  {tr("暂无询价商品")}
                </p>
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {filtered.map((bargain) => {
                  const status = STATUS_MAP[bargain.status] || STATUS_MAP.cancelled;
                  const displayPrice = bargain.acceptedPrice || bargain.askingPrice || bargain.product.priceCny || 0;
                  const p = bargain.product;
                  const subtitleParts = [
                    p.enginePower ? `${p.enginePower}${tr("马力")}` : null,
                    p.driveSystem || null,
                    p.workingHours ? `${p.workingHours}${tr("小时")}` : null,
                  ].filter(Boolean);

                  return (
                    <Link
                      key={bargain.id}
                      href={`/${locale}/products/${bargain.product.id}#bargain`}
                      className="bg-white rounded-2xl border border-gray-200 overflow-hidden hover:shadow-lg hover:border-blue-300 transition-all group"
                    >
                      {/* Image */}
                      <div className="relative h-[150px] bg-gray-100 overflow-hidden">
                        {bargain.coverImage || p.images[0]?.url ? (
                          <img
                            src={bargain.coverImage || p.images[0]?.url}
                            alt={bargain.title}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-blue-50 to-gray-100">
                            <span className="text-gray-300 text-4xl">🚜</span>
                          </div>
                        )}
                        <span className={`absolute top-3 start-3 px-3 py-1 rounded-full text-xs font-medium ${status.bg} ${status.text}`}>
                          {tr(status.zh)}
                        </span>
                      </div>

                      {/* Content */}
                      <div className="p-4 space-y-2">
                        {/* Title Row */}
                        <div className="flex items-center justify-between">
                          <h3 className="text-base font-semibold text-gray-900 truncate">{bargain.title}</h3>
                          <span className="text-xs text-gray-500 font-mono ms-2">{p.year}</span>
                        </div>

                        {/* Subtitle */}
                        {subtitleParts.length > 0 && (
                          <p className="text-sm text-gray-500">
                            {subtitleParts.join(" · ")}
                          </p>
                        )}

                        {/* Spec Tags */}
                        <div className="flex gap-2 flex-wrap">
                          {p.condition && (
                            <span className="px-2 py-0.5 bg-gray-100 rounded text-xs text-gray-600">
                              {translate(CONDITION_MAP[p.condition]?.zh ?? p.condition, locale)}
                            </span>
                          )}
                          {p.location && (
                            <span className="px-2 py-0.5 bg-gray-100 rounded text-xs text-gray-600 truncate max-w-[120px]">
                              {p.location}
                            </span>
                          )}
                        </div>

                        {/* Price Row */}
                        <div className="flex items-center justify-between pt-1">
                          <span className="text-xs text-gray-400">
                            {bargain.status === "accepted"
                              ? (tr("成交价"))
                              : (tr("卖家要价"))}
                          </span>
                          <span className={`text-lg font-bold font-mono ${
                            bargain.status === "accepted" ? "text-green-600" : "text-gray-900"
                          }`}>
                            {formatCny(displayPrice, locale)}
                          </span>
                        </div>

                        {/* Offer Row */}
                        <div className="flex items-center justify-between text-xs text-gray-500 pt-1 border-t border-gray-50">
                          <span>{tr("报价 {n} 人").replace("{n}", String(bargain._count.bids))}</span>
                          <span className="text-[#1E40AF] font-medium">
                            {bargain.seller.companyName || bargain.seller.username || (tr("平台撮合服务"))}
                          </span>
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        </>
      ) : (
        /* 真实拍卖占位（P1 骨架：合规公示 + 通道筹备说明 + 差异化预览，真实开拍在 P2） */
        <div className="max-w-7xl mx-auto px-6 md:px-12 py-8">
          <div className="bg-white rounded-2xl border border-gray-200 p-8 md:p-12">
            {/* 顶部合规提示 */}
            <div className="text-center pb-8 border-b border-gray-100">
              <div className="text-5xl mb-4">🔨</div>
              <p className="text-gray-800 text-2xl font-bold">{tr("真实拍卖通道")}</p>
              <p className="text-gray-500 mt-3 max-w-2xl mx-auto leading-relaxed">
                {tr("真实拍卖需持《拍卖经营批准证书》依法开展，通道筹备中")}
              </p>
              <p className="text-gray-400 mt-2 text-sm">
                {tr("正式开拍后，拍品将在此列出；当前仅作合规公示与内部预览")}
              </p>
            </div>

            {/* 拍卖收费标准（随资质徽章上线；取证前仅管理员预览） */}
            {(licenseNo || isAdmin) && (
              <div className="pt-8 border-t border-gray-100">
                <p className="text-center text-gray-700 font-semibold">{tr("拍卖收费标准")}</p>
                <p className="text-center text-gray-400 text-sm mt-1 mb-6 max-w-2xl mx-auto leading-relaxed">
                  {tr("本通道拍卖业务由持牌拍卖机构依法开展，佣金由其按下列标准收取；平台不收取交易佣金、不接触交易资金。以上标准自取得《拍卖经营批准证书》并正式开拍之日起适用。")}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-3xl mx-auto">
                  <div className="rounded-xl border border-gray-200 p-5">
                    <p className="text-xs text-gray-500">{tr("买方佣金")}</p>
                    <p className="text-lg font-bold text-gray-900 mt-1">{tr("落槌价的 3%（由买受人承担）")}</p>
                  </div>
                  <div className="rounded-xl border border-gray-200 p-5">
                    <p className="text-xs text-gray-500">{tr("卖方佣金")}</p>
                    <p className="text-lg font-bold text-gray-900 mt-1">{tr("落槌价的 2%（从成交款中扣除）")}</p>
                  </div>
                </div>
                <p className="text-center text-gray-500 text-sm mt-4">
                  {tr("费用示例：落槌价 ¥100,000 → 买受人实付 ¥103,000，委托人净得 ¥98,000。")}
                </p>
              </div>
            )}
            {/* 上线后将有 — 差异化能力预览（内部演示） */}
            <div className="pt-8">
              <p className="text-center text-gray-700 font-semibold">{tr("上线后将有")}</p>
              <p className="text-center text-gray-400 text-sm mt-1 mb-6">
                {tr("以下差异化能力将在取得资质后陆续开放（内部预览）")}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {LIVE_PREVIEW_FEATURES.map((f) => (
                  <div
                    key={f.title}
                    className="rounded-xl border border-gray-200 p-5 transition-colors hover:border-blue-300 hover:bg-blue-50/40"
                  >
                    <div className="text-3xl mb-2">{f.icon}</div>
                    <p className="font-semibold text-gray-800">{f.title}</p>
                    <p className="text-gray-500 text-sm mt-1 leading-relaxed">{f.desc}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
