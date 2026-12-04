"use client";

/** 逐笔出价记录：只消费已在服务端 HMAC 脱敏的 bidHistory，绝不接触任何原始竞买人标识。 */
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCny } from "@/lib/rtl/format";
import type { LiveBidHistoryItem, LiveDetail } from "@/lib/auction-live-types";

const STATUS_LABELS: Record<LiveBidHistoryItem["status"], { zh: string; en: string }> = {
  leading: { zh: "领先", en: "Leading" },
  outbid: { zh: "已出局", en: "Outbid" },
  invalid: { zh: "无效", en: "Invalid" },
};

function formatBidTime(value: string, locale: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : "en-US", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);
}

export function LiveAuctionBidHistory({
  detail,
  locale,
}: {
  detail: LiveDetail;
  locale: string;
}) {
  const zh = locale === "zh";
  const rows = detail.bidHistory ?? [];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
          <span>{zh ? "逐笔出价记录" : "Bid History"}</span>
          <span className="text-xs font-normal text-gray-500">
            {zh ? `共 ${rows.length} 笔` : `${rows.length} bids`}
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="rounded-lg bg-gray-50 p-4 text-center text-sm text-gray-500">
            {zh ? "暂无出价记录" : "No bids yet"}
          </p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {rows.map((bid, index) => {
              const label = STATUS_LABELS[bid.status] ?? STATUS_LABELS.outbid;
              return (
                <li
                  key={`${bid.bidderNo}-${bid.createdAt}-${index}`}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs text-gray-500">{bid.bidderNo}</span>
                    <span className="font-semibold text-gray-900">
                      {formatCny(bid.amount, locale)}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] ${
                        bid.status === "leading"
                          ? "bg-green-100 text-green-700"
                          : bid.status === "invalid"
                            ? "bg-gray-100 text-gray-600"
                            : "bg-amber-100 text-amber-700"
                      }`}
                    >
                      {zh ? label.zh : label.en}
                    </span>
                    <span className="text-xs text-gray-500">
                      {formatBidTime(bid.createdAt, locale)}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-3 text-xs leading-relaxed text-gray-400">
          {zh
            ? "竞买号为场次级脱敏编号，仅用于展示出价轨迹；最终竞买结果以持牌拍卖机构公示为准。"
            : "Bidder numbers are session-scoped pseudonyms for bid history only; final results follow the licensed agency's disclosure."}
        </p>
      </CardContent>
    </Card>
  );
}

export default LiveAuctionBidHistory;
