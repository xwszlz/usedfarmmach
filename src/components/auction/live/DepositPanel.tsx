"use client";

/**
 * U5 · 保证金线下登记（STUB）
 *
 * 合规红线：资金不入境平台。本组件只登记"我已线下支付"意向，
 * 不渲染 payUrl、二维码或任何可支付入口；资格由管理员线下核对后 confirm。
 */
import { useState } from "react";
import { useTranslations } from "next-intl";
import { formatCny } from "@/lib/rtl/format";
import { getClientToken, postLiveAction } from "./live-api";

export interface DepositPanelProps {
  auctionId: string;
  deposit: number;
  agencyName: string | null;
  registrationId: string | null;
  paid: boolean;
  locale: string;
  onChanged: () => void | Promise<void>;
}

export function DepositPanel({
  auctionId,
  deposit,
  agencyName,
  registrationId,
  paid,
  locale,
  onChanged,
}: DepositPanelProps) {
  const t = useTranslations("auctionLive");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const submit = async () => {
    if (!getClientToken()) {
      setMessage(t("needLogin"));
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const result = await postLiveAction("deposit", { action: "create", auctionId });
      // 故意不读取 / 不渲染 result.payUrl：STUB 不是真实支付入口。
      if (!result.success) {
        setMessage(result.error ?? t("bidFailed"));
        return;
      }
      setMessage(t("offlinePaidRecorded"));
      await onChanged();
    } catch {
      setMessage(t("bidFailed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-6">
      <h2 className="text-lg font-semibold text-gray-900">{t("deposit")}</h2>
      <div className="mt-4 grid gap-3 text-sm text-gray-600 sm:grid-cols-2">
        <p>
          <span className="text-gray-400">{t("deposit")}：</span>
          <span className="font-mono font-semibold text-gray-900">{formatCny(deposit, locale)}</span>
        </p>
        <p>
          <span className="text-gray-400">{t("payee")}：</span>
          <span className="font-semibold text-gray-900">{agencyName ?? "—"}</span>
        </p>
      </div>
      <p className="mt-3 text-sm leading-relaxed text-gray-600">{t("offlineFunds")}</p>
      <p className="mt-1 text-xs text-amber-700">{t("stubOffline")}</p>
      {message && <p className="mt-3 text-sm text-blue-700">{message}</p>}
      <button
        type="button"
        onClick={() => void submit()}
        disabled={busy || paid || !registrationId}
        className="mt-5 rounded-lg bg-[#1E40AF] px-5 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:bg-gray-300"
      >
        {paid ? t("offlinePaidRecorded") : busy ? t("processing") : t("offlinePay")}
      </button>
    </section>
  );
}

export default DepositPanel;
