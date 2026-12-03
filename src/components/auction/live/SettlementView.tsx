"use client";

/**
 * U8 · 结算单（C7 / STUB）
 *
 * 金额口径：buyerPaid = 落槌价 + 买方 3%；commission = 买方 3% + 卖方 2%，
 * 全额归合作持牌拍卖机构；Settlement 无 platformFee，平台零抽成。
 * 付款状态只反映线下登记，不展示任何支付入口。
 */
import { useTranslations } from "next-intl";
import { formatCny } from "@/lib/rtl/format";
import type { LiveSettlementView } from "@/lib/auction-live-types";

export interface SettlementViewProps {
  settlement: LiveSettlementView;
  agencyName: string | null;
  auctionStatus: string | null;
  locale: string;
}

export function SettlementView({
  settlement,
  agencyName,
  auctionStatus,
  locale,
}: SettlementViewProps) {
  const t = useTranslations("auctionLive");
  const paidLabel =
    settlement.status === "SETTLED" ? t("statusLIVE_SETTLED") : t("resultPending");

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-6">
      <h2 className="text-lg font-semibold text-gray-900">{t("settlement")}</h2>
      <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
        <div className="rounded-xl border border-gray-100 bg-gray-50 p-4">
          <p className="text-xs text-gray-500">{t("hammerPrice")}</p>
          <p className="mt-1 font-mono text-lg font-semibold text-gray-900">
            {formatCny(settlement.hammerPrice, locale)}
          </p>
        </div>
        <div className="rounded-xl border border-gray-100 bg-gray-50 p-4">
          <p className="text-xs text-gray-500">{t("buyerPaid")}</p>
          <p className="mt-1 font-mono text-lg font-semibold text-gray-900">
            {formatCny(settlement.buyerPaid, locale)}
          </p>
        </div>
        <div className="rounded-xl border border-gray-100 bg-gray-50 p-4">
          <p className="text-xs text-gray-500">{t("commission")}</p>
          <p className="mt-1 font-mono text-lg font-semibold text-gray-900">
            {formatCny(settlement.commission, locale)}
          </p>
        </div>
        <div className="rounded-xl border border-gray-100 bg-gray-50 p-4">
          <p className="text-xs text-gray-500">{t("offlinePaymentStatus")}</p>
          <p className="mt-1 text-lg font-semibold text-gray-900">{paidLabel}</p>
        </div>
      </div>
      <p className="mt-4 text-sm leading-relaxed text-gray-600">{t("feeNotice")}</p>
      <p className="mt-1 text-sm leading-relaxed text-gray-600">{t("offlineFunds")}</p>
      {auctionStatus && (
        <p className="mt-3 text-xs text-gray-500">
          {t("confirmation", {
            agency: agencyName ?? "—",
            buyer: "—",
            price: formatCny(settlement.hammerPrice, locale),
          })}
        </p>
      )}
      <div className="mt-5 rounded-xl border border-blue-200 bg-blue-50 p-4">
        <p className="text-sm font-semibold text-blue-900">{t("pickupGuide")}</p>
        <p className="mt-1 text-sm text-blue-900">{t("pickupGuideDetail")}</p>
      </div>
    </section>
  );
}

export default SettlementView;
