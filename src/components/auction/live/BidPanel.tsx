"use client";

/** U6 · 出价（POST /api/auctions/live/bid），最低出价与倒计时同后端口径 */
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { formatCny } from "@/lib/rtl/format";
import { getClientToken, postLiveAction } from "./live-api";

export interface BidPanelProps {
  auctionId: string;
  startPrice: number;
  reservePrice: number | null;
  priceIncrement: number;
  winningBid: number | null;
  endTime: string | null;
  eligible: boolean;
  registered: boolean;
  locale: string;
  onChanged: () => void | Promise<void>;
}

function getFloor(
  winningBid: number | null,
  priceIncrement: number,
  startPrice: number,
  reservePrice: number | null
): number {
  if (winningBid != null) return winningBid + priceIncrement;
  return Math.max(startPrice, reservePrice ?? startPrice);
}

function formatCountdown(endTime: string | null, now: number): string {
  if (!endTime) return "—";
  const remaining = new Date(endTime).getTime() - now;
  if (!Number.isFinite(remaining) || remaining <= 0) return "00:00:00";
  const seconds = Math.floor(remaining / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  return [hours, minutes, secs].map((value) => String(value).padStart(2, "0")).join(":");
}

export function BidPanel({
  auctionId,
  startPrice,
  reservePrice,
  priceIncrement,
  winningBid,
  endTime,
  eligible,
  registered,
  locale,
  onChanged,
}: BidPanelProps) {
  const t = useTranslations("auctionLive");
  const floor = getFloor(winningBid, priceIncrement, startPrice, reservePrice);
  const [amount, setAmount] = useState<string>(String(floor));
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const ended = endTime != null && now >= new Date(endTime).getTime();
  const countdown = formatCountdown(endTime, now);

  const submit = async () => {
    if (!getClientToken()) {
      setMessage(t("needLogin"));
      return;
    }
    if (!registered) {
      setMessage(t("register"));
      return;
    }
    if (!eligible) {
      setMessage(t("notEligible"));
      return;
    }
    const value = Number(amount);
    if (!Number.isFinite(value) || value < floor) {
      setMessage(`${t("minBid")}：${floor}`);
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const result = await postLiveAction("bid", { auctionId, amount: value });
      if (!result.success) {
        setMessage(result.status === 403 ? t("notEligible") : result.error ?? t("bidFailed"));
        return;
      }
      setMessage(t("bidSuccess"));
      setAmount(String(value + priceIncrement));
      await onChanged();
    } catch {
      setMessage(t("bidFailed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-gray-900">{t("bid")}</h2>
        <p className="text-sm text-gray-500">
          {t("countdown")}：<span className="font-mono font-semibold text-gray-900">{countdown}</span>
          {ended && <span className="ms-2 text-amber-700">{t("biddingEnded")}</span>}
        </p>
      </div>
      <p className="mt-3 text-sm text-gray-600">
        {t("highestBid")}：
        <span className="font-mono font-semibold text-gray-900">
          {winningBid != null ? formatCny(winningBid, locale) : "—"}
        </span>
        <span className="ms-4">
          {t("minBid")}：<span className="font-mono font-semibold text-gray-900">{floor}</span>
        </span>
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <input
          type="number"
          min={floor}
          step={priceIncrement || 1}
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          className="w-48 rounded-lg border border-gray-300 px-3 py-2 font-mono text-sm"
          aria-label={t("bid")}
        />
        <button
          type="button"
          onClick={() => void submit()}
          disabled={busy || ended}
          className="rounded-lg bg-[#1E40AF] px-5 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:bg-gray-300"
        >
          {busy ? t("processing") : t("bid")}
        </button>
      </div>
      {message && <p className="mt-3 text-sm text-amber-700">{message}</p>}
      <p className="mt-3 text-xs text-gray-500">{t("rules")}</p>
    </section>
  );
}

export default BidPanel;
