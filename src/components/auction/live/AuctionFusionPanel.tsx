"use client";

/**
 * FR500 融合页参拍操作岛（薄壳）：复用独立拍卖页的报名 / 保证金 / 出价 / 结果 / 结算 / 管理台，
 * 并按同一权限口径在闸外渲染卖家策略卡。不新增任何拍卖业务逻辑。
 */
import AiSalesStrategyCard from "@/components/product/ai-sales-strategy-card";
import type { LiveDetail } from "@/lib/auction-live-types";
import { AdminLiveConsole } from "./AdminLiveConsole";
import { BidPanel } from "./BidPanel";
import { DepositPanel } from "./DepositPanel";
import { LiveAuctionBidHistory } from "./LiveAuctionBidHistory";
import { LiveAuctionDisclosureCard } from "./LiveAuctionDisclosureCard";
import { LiveResultPanel } from "./LiveResultPanel";
import { RegisterDialog } from "./RegisterDialog";
import { SettlementView } from "./SettlementView";
import { useLiveAuctionDetailClient } from "./use-live-auction-detail";

export function AuctionFusionPanel({
  detail,
  locale,
  isAdmin,
}: {
  detail: LiveDetail;
  locale: string;
  isAdmin: boolean;
}) {
  const zh = locale === "zh";
  const {
    t,
    current,
    isProductOwner,
    handleChanged,
    showActions,
    showResult,
  } = useLiveAuctionDetailClient(detail, isAdmin);

  return (
    <section className="mt-8 space-y-6" aria-label={zh ? "参拍操作岛" : "Auction actions"}>
      <LiveAuctionBidHistory detail={current} locale={locale} />
      <LiveAuctionDisclosureCard detail={current} locale={locale} />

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

      {/* 权限修正：卖家策略卡独立于参拍闸；总闸关闭时非 admin 卖家仍可见。 */}
      {(current.isAdmin || isAdmin || isProductOwner) && current.productId && (
        <section className="rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm md:p-8">
          <div className="mb-4 border-b border-emerald-100 pb-3">
            <h2 className="text-lg font-bold text-gray-900">
              {zh ? "AI 销售策略（卖家专用）" : "AI Sales Strategy (Seller Only)"}
            </h2>
            <p className="mt-1 text-xs text-gray-500">
              {zh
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
    </section>
  );
}

export default AuctionFusionPanel;
