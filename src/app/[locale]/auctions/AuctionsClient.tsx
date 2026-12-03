"use client";

import { useState, useEffect, useCallback } from "react";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { useTr } from "@/lib/i18n-tr";
import { translate } from "@/lib/i18n-runtime";
import type { LiveListItem } from "@/lib/auction-live-types";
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

function formatLiveDate(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(undefined, {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      }).format(date);
}

export default function BargainsClient({
  auctionLicenseNo,
  agencyLicense,
  site,
  isAdmin,
  liveGateOpen,
}: {
  auctionLicenseNo: string | null;
  agencyLicense: LicensedAgencyCreditData | null;
  site: "com" | "cn";
  isAdmin: boolean;
  liveGateOpen: boolean;
}) {
  const locale = useLocale();
  const tr = useTr();
  const t = useTranslations("auctionLive");
  // F-09：DB 已核验机构优先，环境变量仅兜底；公示主体始终是合作持牌机构。
  const licenseNo = agencyLicense?.licenseNo ?? auctionLicenseNo;
  // v2 两站全开放：入口唯一真源是 Server 注入的总闸；licenseNo 只用于资质公示。
  // 管理员在总闸关闭时保留调试态可见，但写 API 仍由后端 403 兜底。
  const canSeeLive = liveGateOpen || isAdmin;
  const [bargains, setBargains] = useState<Bargain[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<string>("all");
  const [mode, setMode] = useState<"blind" | "live">("blind");
  const [liveItems, setLiveItems] = useState<LiveListItem[]>([]);
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);

  const statusLabels: Record<string, string> = {
    LIVE_DRAFT: t("statusLIVE_DRAFT"),
    LIVE_OPEN: t("statusLIVE_OPEN"),
    LIVE_BIDDING: t("statusLIVE_BIDDING"),
    LIVE_HAMMERED: t("statusLIVE_HAMMERED"),
    LIVE_SETTLED: t("statusLIVE_SETTLED"),
    LIVE_PASSED: t("statusLIVE_PASSED"),
  };

  useEffect(() => {
    fetchBargains();
  }, []);

  // U1：真实拍卖列表走新增只读 API（总闸关闭时该 API 返回 403，前端也已不渲染入口）。
  const fetchLiveItems = useCallback(async () => {
    setLiveLoading(true);
    setLiveError(null);
    try {
      const res = await fetch("/api/auctions/live", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setLiveError(json?.error ?? t("gateClosed"));
        setLiveItems([]);
        return;
      }
      setLiveItems((json.data ?? []) as LiveListItem[]);
    } catch (error) {
      console.error("Failed to fetch live auctions:", error);
      setLiveError(t("gateClosed"));
      setLiveItems([]);
    } finally {
      setLiveLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (mode === "live" && canSeeLive) void fetchLiveItems();
  }, [mode, canSeeLive, fetchLiveItems]);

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

      {/* 内部测试横幅：仅管理员可见，普通访客不可见 */}
      {isAdmin && <InternalTestBanner site={site} />}

      {/* 拍卖经营资质公示：两站同口径；证书编号属于合作持牌机构，非平台自有资质 */}
      <AuctionLicenseBadge licenseNo={licenseNo} variant="channel" />
      <LicensedAgencyCredit agency={agencyLicense} />

      {/* 模式切换：入口由 Server 注入的总闸决定，两站逻辑一致 */}
      {!canSeeLive && (
        <div className="mx-auto max-w-7xl px-6 md:px-12 pt-4 text-xs text-gray-500">
          {t("gateClosed")} · {t("disclosure")}
        </div>
      )}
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
        <div className="max-w-7xl mx-auto px-6 md:px-12 py-8 space-y-6">
          {/* U12 合规主体表述：两站同口径，证书只归合作持牌机构 */}
          <div className="rounded-xl border border-blue-200 bg-blue-50 p-5 text-sm leading-relaxed text-blue-900">
            <p className="font-semibold">{t("agencyCreditLabel")}</p>
            <p className="mt-2">{t("disclosure")}</p>
            <p className="mt-1">{t("rules")}</p>
            <p className="mt-1">{t("offlineFunds")}</p>
          </div>

          {/* A1: 持牌机构自助入驻入口（两站同口径；入驻仅落 PENDING 待核验） */}
          <div className="rounded-xl border border-blue-200 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-gray-700">
                {tr("真实拍卖业务由合作持牌机构依法开展，佣金归机构；平台仅提供流量、技术与撮合服务。")}
              </p>
              <Link
                href={`/${locale}/auctions/agency-apply`}
                className="inline-flex rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-medium text-[#1E40AF] hover:bg-blue-100"
              >
                {tr("持牌拍卖机构自助入驻")}
              </Link>
            </div>
          </div>

          {/* U1：真实拍卖场次列表（只读 GET /api/auctions/live） */}
          {liveLoading ? (
            <div className="flex justify-center py-16">
              <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-700" />
            </div>
          ) : liveError ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-8 text-center text-sm text-amber-800">
              <p>{liveError}</p>
              <button
                onClick={() => void fetchLiveItems()}
                className="mt-3 rounded-lg bg-amber-700 px-4 py-1.5 text-white"
              >
                {tr("重试")}
              </button>
            </div>
          ) : liveItems.length === 0 ? (
            <div className="rounded-2xl border border-gray-200 bg-white py-20 text-center text-gray-400 text-lg">
              {t("emptyList")}
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {liveItems.map((item) => (
                <Link
                  key={item.id}
                  href={`/${locale}/auctions/live/${item.id}`}
                  className="group rounded-2xl border border-gray-200 bg-white overflow-hidden hover:shadow-lg hover:border-blue-300 transition-all"
                >
                  <div className="relative h-[150px] bg-gray-100 overflow-hidden">
                    {item.coverImage ? (
                      <img
                        src={item.coverImage}
                        alt={item.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-blue-50 to-gray-100">
                        <span className="text-gray-300 text-4xl">🚜</span>
                      </div>
                    )}
                    <span className="absolute top-3 start-3 rounded-full bg-[#1E40AF] px-3 py-1 text-xs font-medium text-white">
                      {statusLabels[item.status] ?? item.status}
                    </span>
                  </div>
                  <div className="p-4 space-y-2 text-sm">
                    <h3 className="truncate text-base font-semibold text-gray-900">{item.title}</h3>
                    <p className="text-xs text-gray-500">
                      {t("agency")}：{item.licensedAgency?.name ?? "—"}
                    </p>
                    <p className="text-xs text-gray-500">
                      {t("auctioneer")}：{item.auctioneerName ?? t("auctioneerPending")}
                    </p>
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-xs text-gray-400">{t("startPrice")}</span>
                      <span className="font-mono text-lg font-bold text-gray-900">
                        {formatCny(item.startPrice, locale)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs text-gray-500">
                      <span>{t("deposit")}：{formatCny(item.deposit, locale)}</span>
                      <span>{t("highestBid")}：{item.winningBid != null ? formatCny(item.winningBid, locale) : "—"}</span>
                    </div>
                    <div className="border-t border-gray-50 pt-2 text-xs text-gray-500">
                      {t("startTime")}：{formatLiveDate(item.startTime)}
                    </div>
                    <p className="text-[#1E40AF] font-medium text-xs">{t("viewDetails")} →</p>
                  </div>
                </Link>
              ))}
            </div>
          )}

          {/* 收费标准：买方 3% / 卖方 2% 全额归机构，平台零抽成 */}
          <div className="rounded-2xl border border-gray-200 bg-white p-6 md:p-8">
            <p className="text-center text-gray-700 font-semibold">{tr("拍卖收费标准")}</p>
            <p className="text-center text-gray-400 text-sm mt-1 mb-6 max-w-2xl mx-auto leading-relaxed">
              {t("feeNotice")} {t("offlineFunds")}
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
        </div>
      )}
    </div>
  );
}
