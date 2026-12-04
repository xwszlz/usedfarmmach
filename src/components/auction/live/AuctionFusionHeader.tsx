"use client";

/**
 * FR500 融合页拍卖状态条（薄壳）：状态 / 场次号 / 倒计时 / 起拍 / 保留 / 最高价 / 机构资质。
 * 复用 LiveAuctionDetail 的客户端状态 hook 与既有机构公示组件，不重写业务逻辑。
 */
import { useEffect, useState } from "react";
import { AuctionLicenseBadge } from "@/components/auction/auction-license-badge";
import {
  LicensedAgencyCredit,
} from "@/components/auction/licensed-agency-credit";
import { Card, CardContent } from "@/components/ui/card";
import { formatCny } from "@/lib/rtl/format";
import type { LiveDetail } from "@/lib/auction-live-types";
import {
  formatAuctionDate,
  useLiveAuctionDetailClient,
} from "./use-live-auction-detail";

const TERMINAL_STATUSES = new Set(["LIVE_HAMMERED", "LIVE_SETTLED", "LIVE_PASSED"]);

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function useAuctionCountdown(endTime: string | null, status: string, zh: boolean): string {
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  if (now === null) return "—";
  if (TERMINAL_STATUSES.has(status)) return zh ? "已结束" : "Ended";
  if (!endTime) return "—";

  const end = new Date(endTime).getTime();
  if (Number.isNaN(end)) return "—";
  const remaining = end - now;
  if (remaining <= 0) return zh ? "已结束" : "Ended";

  const totalSeconds = Math.floor(remaining / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return zh
    ? `${days}天 ${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
    : `${days}d ${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-gray-100 bg-gray-50 p-3">
      <p className="text-xs text-gray-500">{label}</p>
      <p className="mt-1 font-mono text-sm font-semibold text-gray-900">{value}</p>
    </div>
  );
}

export function AuctionFusionHeader({
  detail,
  locale,
}: {
  detail: LiveDetail;
  locale: string;
}) {
  const zh = locale === "zh";
  const { current, statusLabels, agencyCredit } = useLiveAuctionDetailClient(
    detail,
    detail.isAdmin
  );
  const countdown = useAuctionCountdown(current.endTime, current.status, zh);

  return (
    <section className="mt-8 space-y-3" aria-label={zh ? "拍卖状态条" : "Auction status"}>
      <div className="flex flex-wrap items-center gap-3">
        <AuctionLicenseBadge licenseNo={current.licenseNo} variant="channel" />
        <LicensedAgencyCredit agency={agencyCredit} />
      </div>

      <Card className="border-blue-100 bg-blue-50/40">
        <CardContent className="space-y-4 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-blue-700">
                {zh ? "LIVE 拍卖中" : "LIVE AUCTION"}
              </p>
              <p className="mt-1 font-mono text-sm text-gray-600">{current.bargainNo}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-[#1E40AF] px-3 py-1 text-xs font-medium text-white">
                {statusLabels[current.status] ?? current.status}
              </span>
              <span className="rounded-full bg-white px-3 py-1 font-mono text-xs font-semibold text-blue-700 ring-1 ring-blue-200">
                {countdown}
              </span>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Info label={zh ? "起拍价" : "Start price"} value={formatCny(current.startPrice, locale)} />
            <Info
              label={zh ? "保留价" : "Reserve price"}
              value={current.reservePrice != null ? formatCny(current.reservePrice, locale) : "—"}
            />
            <Info
              label={zh ? "当前最高价" : "Highest bid"}
              value={current.winningBid != null ? formatCny(current.winningBid, locale) : "—"}
            />
            <Info
              label={zh ? "拍卖机构" : "Licensed agency"}
              value={current.agency?.name ?? current.licenseNo ?? "—"}
            />
            <Info label={zh ? "开始时间" : "Start time"} value={formatAuctionDate(current.startTime)} />
            <Info label={zh ? "结束时间" : "End time"} value={formatAuctionDate(current.endTime)} />
            <Info
              label={zh ? "保证金" : "Deposit"}
              value={formatCny(current.deposit, locale)}
            />
            <Info
              label={zh ? "主持拍卖师" : "Auctioneer"}
              value={current.auctioneer?.realName ?? "—"}
            />
          </div>

          <div className="rounded-lg border border-blue-100 bg-white p-3 text-xs leading-relaxed text-blue-900">
            {zh
              ? "本场由持牌拍卖机构主持，平台零抽成；拍卖佣金（买方 3%、卖方 2%）全额归持牌机构。平台软件服务费千分之 1.5 向买受人收取，AI 增值服务由用户自主点选付费。"
              : "This session is hosted by a licensed auction agency. The platform takes no commission; auction commission (3% buyer / 2% seller) goes entirely to the agency. A 0.15% platform software service fee applies to the buyer; AI add-ons are opt-in."}
          </div>
        </CardContent>
      </Card>
    </section>
  );
}

export default AuctionFusionHeader;
