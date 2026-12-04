"use client";

/**
 * U3 · 真实拍卖详情主体 + 交互岛屿容器
 *
 * 展示：起拍价 / 保留价 / 加价幅度 / 保证金 / 时间 / 最高价 / 状态徽章 /
 *       合作持牌机构与主持拍卖师公示（证书编号归机构，非平台自有）。
 * 交互：报名、保证金线下登记、出价、结果、结算单、管理台均为独立子组件。
 * 刷新：写操作成功后 router.refresh() + 带 token 重取详情（localStorage 登录态）。
 */
import Link from "next/link";
import { formatCny } from "@/lib/rtl/format";
import type { LiveDetail } from "@/lib/auction-live-types";
import { AuctionLicenseBadge } from "@/components/auction/auction-license-badge";
import { LicensedAgencyCredit } from "@/components/auction/licensed-agency-credit";
import { InspectionReportCard } from "@/components/inspection/inspection-report-card";
import AiSalesStrategyCard from "@/components/product/ai-sales-strategy-card";
import AuctionAiDecisionPanel from "./AuctionAiDecisionPanel";
import { RegisterDialog } from "./RegisterDialog";
import { DepositPanel } from "./DepositPanel";
import { BidPanel } from "./BidPanel";
import { LiveAuctionBidHistory } from "./LiveAuctionBidHistory";
import { LiveAuctionDisclosureCard } from "./LiveAuctionDisclosureCard";
import { LiveResultPanel } from "./LiveResultPanel";
import { SettlementView } from "./SettlementView";
import { AdminLiveConsole } from "./AdminLiveConsole";
import {
  formatAuctionDate,
  useLiveAuctionDetailClient,
} from "./use-live-auction-detail";

export interface LiveAuctionDetailProps {
  detail: LiveDetail;
  locale: string;
  isAdmin: boolean;
}

export function LiveAuctionDetail({ detail, locale, isAdmin }: LiveAuctionDetailProps) {
  const {
    t,
    current,
    isProductOwner,
    handleChanged,
    statusLabels,
    agencyCredit,
    showActions,
    showResult,
  } = useLiveAuctionDetailClient(detail, isAdmin);

  return (
    <main className="min-h-screen bg-[#F9FAFC] py-8">
      <div className="mx-auto max-w-6xl space-y-6 px-6 md:px-12">
        <Link
          href={`/${locale}/auctions`}
          className="inline-block text-sm text-[#1E40AF] hover:underline"
        >
          ← {t("detailBack")}
        </Link>

        <AuctionLicenseBadge licenseNo={current.licenseNo} variant="channel" />
        <LicensedAgencyCredit agency={agencyCredit} />

        <section className="rounded-2xl border border-gray-200 bg-white p-6 md:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-gray-900">{current.title}</h1>
              <p className="mt-1 text-sm text-gray-500">{current.bargainNo}</p>
            </div>
            <span className="rounded-full bg-[#1E40AF] px-4 py-1.5 text-sm font-medium text-white">
              {statusLabels[current.status] ?? current.status}
            </span>
          </div>

          {current.coverImage && (
            <img
              src={current.coverImage}
              alt={current.title}
              className="mt-6 h-64 w-full rounded-xl object-cover"
            />
          )}
          {current.description && (
            <p className="mt-6 whitespace-pre-line text-sm leading-relaxed text-gray-600">
              {current.description}
            </p>
          )}

          <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4">
            <Info label={t("startPrice")} value={formatCny(current.startPrice, locale)} />
            <Info
              label={t("reservePrice")}
              value={current.reservePrice != null ? formatCny(current.reservePrice, locale) : "—"}
            />
            <Info label={t("priceIncrement")} value={formatCny(current.priceIncrement, locale)} />
            <Info label={t("deposit")} value={formatCny(current.deposit, locale)} />
            <Info label={t("startTime")} value={formatAuctionDate(current.startTime)} />
            <Info label={t("endTime")} value={formatAuctionDate(current.endTime)} />
            <Info
              label={t("highestBid")}
              value={current.winningBid != null ? formatCny(current.winningBid, locale) : "—"}
            />
            <Info
              label={t("auctioneer")}
              value={current.auctioneer?.realName ?? t("auctioneerPending")}
            />
          </div>

          <div className="mt-6 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm leading-relaxed text-blue-900">
            <p>{t("disclosure")}</p>
            <p className="mt-1">{t("rules")}</p>
          </div>
        </section>

        {/* AI 决策面板（additive）：位于 hero 之后、参拍闸/操作区之前。
            买家可见估值区间 + 买家向深度分析 + 视觉识别（非卖家自动只读）；
            含联系方式解锁的销售策略卡不在此处，只在下方卖家/admin 操作区按权限渲染。 */}
        <AuctionAiDecisionPanel detail={current} locale={locale} />

        <LiveAuctionBidHistory detail={current} locale={locale} />
        <LiveAuctionDisclosureCard detail={current} locale={locale} />
        {current.productId && (
          <InspectionReportCard productId={current.productId} locale={locale} />
        )}

        {!showActions ? (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-8 text-center text-sm text-amber-800">
            <p className="text-base font-semibold">{t("gateClosed")}</p>
            <p className="mt-2">{t("staffPending")}</p>
          </div>
        ) : (
          <div className="space-y-6">
            {current.status === "LIVE_OPEN" && (
              <RegisterDialog
                auctionId={current.id}
                registered={current.myRegistration !== null}
                onChanged={handleChanged}
              />
            )}
            {current.myRegistration && current.status === "LIVE_OPEN" && (
              <DepositPanel
                auctionId={current.id}
                deposit={current.deposit}
                agencyName={current.agency?.name ?? null}
                registrationId={current.myRegistration.id}
                paid={current.myRegistration.depositPaid}
                locale={locale}
                onChanged={handleChanged}
              />
            )}
            {current.status === "LIVE_BIDDING" && (
              <BidPanel
                auctionId={current.id}
                startPrice={current.startPrice}
                reservePrice={current.reservePrice}
                priceIncrement={current.priceIncrement}
                winningBid={current.winningBid}
                endTime={current.endTime}
                eligible={current.myRegistration?.eligible ?? false}
                registered={current.myRegistration !== null}
                locale={locale}
                onChanged={handleChanged}
              />
            )}
            {showResult && <LiveResultPanel detail={current} locale={locale} />}
            {current.settlement && (
              <SettlementView
                settlement={current.settlement}
                agencyName={current.agency?.name ?? null}
                auctionStatus={current.status}
                locale={locale}
              />
            )}
            {isAdmin && (
              <AdminLiveConsole
                auctionId={current.id}
                gateOpen={current.gateOpen}
                status={current.status}
                onChanged={handleChanged}
              />
            )}
          </div>
        )}

        {/* 权限修正：卖家策略卡独立于参拍闸，非 admin 卖家在总闸关闭时仍可见。 */}
        {(current.isAdmin || isAdmin || isProductOwner) && current.productId && (
          <section className="rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm md:p-8">
            <div className="mb-4 border-b border-emerald-100 pb-3">
              <h2 className="text-lg font-bold text-gray-900">
                {locale === "zh"
                  ? "AI 销售策略（卖家专用）"
                  : "AI Sales Strategy (Seller Only)"}
              </h2>
              <p className="mt-1 text-xs text-gray-500">
                {locale === "zh"
                  ? "该能力含买家线索联系方式解锁，仅产品卖家或管理员可用。"
                  : "Includes buyer-lead contact unlock — available to the product seller or admins only."}
              </p>
            </div>
            <AiSalesStrategyCard
              productId={current.productId}
              productName={
                `${current.productSummary?.brandName ?? ""} ${current.productSummary?.modelName ?? ""}`.trim() ||
                current.title
              }
              category={current.productSummary?.categoryName}
              imageUrls={current.productSummary?.imageUrls ?? []}
              videoUrls={current.productSummary?.videoUrls ?? []}
              locale={locale}
              isChineseBrand={current.productSummary?.isChineseBrand}
              brandName={current.productSummary?.brandName}
              modelName={current.productSummary?.modelName}
              year={current.productSummary?.year}
              region={current.productSummary?.location}
              sellerPrice={current.productSummary?.priceCny}
            />
          </section>
        )}
      </div>
    </main>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-gray-100 bg-gray-50 p-4">
      <p className="text-xs text-gray-500">{label}</p>
      <p className="mt-1 font-mono text-base font-semibold text-gray-900">{value}</p>
    </div>
  );
}

export default LiveAuctionDetail;
