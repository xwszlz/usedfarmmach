"use client";

/** 竞品字段增强：附件下载、评估价、已知瑕疵、结构化调查表与无数据源占位。 */
import { AlertTriangle, ClipboardList, Download, FileText } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCny } from "@/lib/rtl/format";
import type { LiveDetail } from "@/lib/auction-live-types";

const DASH = "—";

function stripHtml(value: string): string {
  return value
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** 下载内容只保留纯文本正文，杜绝把未过滤 HTML 注入页面。 */
function safeDownloadHref(html: string, title: string): string {
  const body = escapeHtml(stripHtml(html));
  const doc = `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head><body><pre style="white-space:pre-wrap;font-family:system-ui,sans-serif">${body}</pre></body></html>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(doc)}`;
}

function safeFileName(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 80) || "auction";
}

export function LiveAuctionDisclosureCard({
  detail,
  locale,
}: {
  detail: LiveDetail;
  locale: string;
}) {
  const zh = locale === "zh";
  const survey = detail.survey;
  const rows: Array<{ zh: string; en: string; value: string | null }> = [
    { zh: "核心部件是否改装", en: "Core components modified", value: survey?.coreComponentsModified ?? null },
    { zh: "发票", en: "Invoice", value: survey?.invoice ?? null },
    { zh: "铭牌", en: "Nameplate", value: survey?.nameplate ?? null },
    { zh: "合格证", en: "Certificate of conformity", value: survey?.certificate ?? null },
    { zh: "燃料类型", en: "Fuel type", value: survey?.fuelType ?? null },
    // 无权威产地字段：后端恒 null，这里也强制不渲染任何拼凑值，统一显示「—」。
    { zh: "设备来源", en: "Equipment source", value: null },
  ];

  const attachments = [
    {
      label: zh ? "拍卖公告" : "Auction announcement",
      html: detail.announcementHtml,
      suffix: "announcement",
    },
    {
      label: zh ? "竞买须知 / 合同模板" : "Bidder notice / contract template",
      html: detail.contractHtml,
      suffix: "bidder-notice",
    },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <ClipboardList className="h-4 w-4 text-primary-600" />
          {zh ? "拍卖披露与设备调查表" : "Auction Disclosure & Equipment Survey"}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg bg-gray-50 p-3">
            <p className="text-xs text-gray-500">{zh ? "评估价" : "Appraised value"}</p>
            <p className="mt-1 font-semibold text-gray-900">
              {detail.evaluationPrice != null ? formatCny(detail.evaluationPrice, locale) : DASH}
            </p>
          </div>
          <div className="rounded-lg bg-gray-50 p-3">
            <p className="text-xs text-gray-500">{zh ? "延时次数" : "Extensions"}</p>
            <p className="mt-1 font-semibold text-gray-900">
              {detail.extensionCount > 0 ? detail.extensionCount : DASH}
            </p>
          </div>
          <div className="rounded-lg bg-gray-50 p-3">
            <p className="text-xs text-gray-500">{zh ? "围观 / 提醒" : "Viewers / Reminders"}</p>
            <p className="mt-1 font-semibold text-gray-900">
              {detail.viewerCount > 0 ? detail.viewerCount : DASH} /{" "}
              {detail.reminderCount > 0 ? detail.reminderCount : DASH}
            </p>
          </div>
          <div className="rounded-lg bg-gray-50 p-3">
            <p className="text-xs text-gray-500">{zh ? "报名人数" : "Registered bidders"}</p>
            <p className="mt-1 font-semibold text-gray-900">{detail.totalBidders}</p>
          </div>
        </div>

        <div className="rounded-lg border border-amber-100 bg-amber-50 p-3">
          <p className="flex items-center gap-1.5 text-xs font-medium text-amber-800">
            <AlertTriangle className="h-3.5 w-3.5" />
            {zh ? "已知瑕疵" : "Known flaws"}
          </p>
          <p className="mt-1 whitespace-pre-line text-sm text-amber-900">
            {detail.knownFlaws?.trim() || DASH}
          </p>
        </div>

        <div>
          <p className="mb-2 flex items-center gap-1.5 text-sm font-medium text-gray-800">
            <FileText className="h-4 w-4 text-gray-500" />
            {zh ? "附件下载" : "Attachments"}
          </p>
          <ul className="space-y-2">
            {attachments.map((item) => (
              <li key={item.suffix} className="flex items-center justify-between gap-3 rounded-lg border border-gray-100 px-3 py-2 text-sm">
                <span className="truncate text-gray-700">{item.label}</span>
                {item.html?.trim() ? (
                  <a
                    href={safeDownloadHref(item.html, item.label)}
                    download={`${safeFileName(detail.bargainNo)}-${item.suffix}.html`}
                    className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary-600 hover:text-primary-700"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {zh ? "下载" : "Download"}
                  </a>
                ) : (
                  <span className="shrink-0 text-xs text-gray-400">{DASH}</span>
                )}
              </li>
            ))}
          </ul>
        </div>

        <div>
          <p className="mb-2 text-sm font-medium text-gray-800">
            {zh ? "结构化设备调查表" : "Structured equipment survey"}
          </p>
          <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
            {rows.map((row) => (
              <div key={row.en} className="flex items-start justify-between gap-4 border-b border-gray-100 pb-1.5 text-sm">
                <dt className="text-gray-500">{zh ? row.zh : row.en}</dt>
                <dd className="text-right font-medium text-gray-900">{row.value?.trim() || DASH}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-xs leading-relaxed text-gray-400">
            {zh
              ? "「—」表示当前资料未提供，不作推断；正式披露以持牌拍卖机构公告与现场看样为准。"
              : "“—” means not provided; no inference is made. Formal disclosure follows the licensed agency's notice and on-site inspection."}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

export default LiveAuctionDisclosureCard;
