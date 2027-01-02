import { MessageCircle } from "lucide-react";
import {
  WHATSAPP_CHANNELS,
  getWhatsappCopy,
  whatsappUrl,
} from "@/config/whatsapp-channels";

/**
 * 平台 WhatsApp 主号 / 备用号（游客可见，纯展示组件）
 *
 * - 主号 + 备用号按固定顺序展示，不暴露具体分工；
 * - 每个号同时给 wa.me 一键开聊链接与明文号码（部分国家/设备打不开 wa.me 时可手动添加）；
 * - 无 "use client"、无登录/会话依赖、无境外服务端调用：.cn 构建期安全；
 * - 文案走内联 11 语表（不碰 messages/*.json 8 语字典红线）。
 *
 * variant="card" 用于产品详情平台联系卡与「联系我们」页；
 * variant="inline" 用于全站页脚联系列。
 */
export function WhatsAppChannels({
  locale,
  variant = "card",
}: {
  locale: string;
  variant?: "card" | "inline";
}) {
  const copy = getWhatsappCopy(locale);

  if (variant === "inline") {
    return (
      <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
        <MessageCircle
          className="h-3.5 w-3.5 shrink-0 text-gray-500 dark:text-gray-400"
          aria-hidden
        />
        <span>WhatsApp:</span>
        {WHATSAPP_CHANNELS.map((ch, idx) => (
          <span key={ch.role}>
            {idx > 0 && <span className="mr-2 text-gray-300 dark:text-gray-600">·</span>}
            <a
              href={whatsappUrl(ch.digits)}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-primary-600 dark:hover:text-primary-400"
            >
              {copy[ch.role]} {ch.display}
            </a>
          </span>
        ))}
      </span>
    );
  }

  return (
    <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 dark:border-emerald-900 dark:bg-emerald-950/30">
      <p className="flex items-center gap-2 text-xs font-medium text-foreground">
        <MessageCircle
          className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
          aria-hidden
        />
        {copy.title}
      </p>
      <div className="mt-2 space-y-1.5">
        {WHATSAPP_CHANNELS.map((ch) => (
          <div key={ch.role} className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-medium text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200">
              {copy[ch.role]}
            </span>
            <a
              href={whatsappUrl(ch.digits)}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm font-medium text-emerald-800 underline-offset-2 hover:underline dark:text-emerald-300"
            >
              {ch.display}
            </a>
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{copy.hint}</p>
    </div>
  );
}
