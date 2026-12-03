"use client";

/**
 * U7 · 结果展示（合规优先）
 *
 * 落槌被 409/403 拦截时，DB 状态仍为 LIVE_BIDDING，本组件一律显示
 * "结果待确认"；即使状态已写入但拍卖师档案缺位，也不对外显示成交。
 * 绝不使用"已成交"字样；成交确认主体始终是持牌机构。
 */
import { useTranslations } from "next-intl";
import { formatCny } from "@/lib/rtl/format";
import type { LiveDetail } from "@/lib/auction-live-types";

export interface LiveResultPanelProps {
  detail: LiveDetail;
  locale: string;
}

export function LiveResultPanel({ detail, locale }: LiveResultPanelProps) {
  const t = useTranslations("auctionLive");

  // 拍卖师缺位 / 主体不合规时，任何看似成交的展示都必须收敛为"待确认"。
  const hammeredWithAuctioneer =
    (detail.status === "LIVE_HAMMERED" || detail.status === "LIVE_SETTLED") &&
    detail.auctioneer !== null;
  const passed = detail.status === "LIVE_PASSED";

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-6">
      <h2 className="text-lg font-semibold text-gray-900">
        {passed ? t("resultPassed") : hammeredWithAuctioneer ? t("resultHammered") : t("resultPending")}
      </h2>
      <p className="mt-3 text-sm leading-relaxed text-gray-600">
        {passed ? t("rules") : t("staffPending")}
      </p>
      {hammeredWithAuctioneer && detail.settlement && (
        <p className="mt-3 text-sm text-gray-700">
          {t("confirmation", {
            agency: detail.agency?.name ?? "—",
            buyer: "—",
            price: formatCny(detail.settlement.hammerPrice, locale),
          })}
        </p>
      )}
      <p className="mt-3 text-xs text-gray-500">{t("rules")}</p>
    </section>
  );
}

export default LiveResultPanel;
