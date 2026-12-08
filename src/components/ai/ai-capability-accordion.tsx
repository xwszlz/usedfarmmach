"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, Sparkles, type LucideIcon } from "lucide-react";
import { isCnSite } from "@/config/site";

/**
 * AI 能力手风琴公共外壳。
 *
 * 版式基线来自产品页「AI 设备中心」：外壳 / 头 / 入口按钮 / 序号徽章 / 图标 /
 * 展开区 className 与产品页逐字一致，产品页改造后视觉零变化。
 *
 * capabilities 是 allowlist：调用方传几项就渲染几项，本组件不认识也不渲染任何
 * 具体 AI 卡片；销售策略卡只能由调用方作为 content 传入（买家侧调用方不得传入）。
 */

export type AiCapabilityAccent = "sky" | "purple" | "indigo" | "emerald";

const ACCENT_STYLES: Record<
  AiCapabilityAccent,
  { active: string; idle: string; idleBadge: string }
> = {
  sky: {
    active: "border-sky-400 bg-sky-600 text-white shadow-sm",
    idle: "border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100",
    idleBadge: "bg-sky-200/70 text-sky-800",
  },
  purple: {
    active: "border-purple-400 bg-purple-600 text-white shadow-sm",
    idle: "border-purple-200 bg-purple-50 text-purple-700 hover:bg-purple-100",
    idleBadge: "bg-purple-200/70 text-purple-800",
  },
  indigo: {
    active: "border-indigo-400 bg-indigo-600 text-white shadow-sm",
    idle: "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100",
    idleBadge: "bg-indigo-200/70 text-indigo-800",
  },
  emerald: {
    active: "border-emerald-400 bg-emerald-600 text-white shadow-sm",
    idle: "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100",
    idleBadge: "bg-emerald-200/70 text-emerald-800",
  },
};

interface StepBadgeProps {
  index: number;
  active: boolean;
  tone: AiCapabilityAccent;
}

/**
 * 序号徽章（1/2/3/4）：让老板一眼看出「上下排开四条」的先后顺序。
 * 展开态用半透明白底（按钮底色已变成实色），收起态用同色系的浅底。
 */
function StepBadge({ index, active, tone }: StepBadgeProps) {
  const idleTone = ACCENT_STYLES[tone].idleBadge;
  return (
    <span
      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[11px] font-bold ${
        active ? "bg-white/25 text-white" : idleTone
      }`}
    >
      {index}
    </span>
  );
}

export interface AiCapabilityItem {
  key: string;
  step: number;
  label: ReactNode;
  icon: LucideIcon;
  accent: AiCapabilityAccent;
  content: ReactNode;
  badge?: ReactNode;
}

export interface AiCapabilityAccordionProps {
  title: ReactNode;
  description?: ReactNode;
  badge?: ReactNode;
  capabilities: AiCapabilityItem[];
  hint?: ReactNode;
  footer?: ReactNode;
  defaultActiveKey?: string | null;
  ariaLabel?: string;
}

export default function AiCapabilityAccordion({
  title,
  description,
  badge,
  capabilities,
  hint,
  footer,
  defaultActiveKey = null,
  ariaLabel,
}: AiCapabilityAccordionProps) {
  const [activeKey, setActiveKey] = useState<string | null>(defaultActiveKey);
  const contentRefs = useRef<Record<string, HTMLDivElement | null>>({});
  // .cn 站为 zh 单语；.com 站多语但本项目全部内联二态硬编码，en 兜底即可。
  // 公示位只在 .cn 渲染；AI 生成标识本身在两站都展示。
  const zh = isCnSite();

  // 手风琴互斥 + 展开自动滚动：面板上下堆叠，长面板在视口外展开时自动滚回顶部。
  const toggle = (key: string) => {
    setActiveKey((current) => (current === key ? null : key));
  };

  useEffect(() => {
    if (activeKey) {
      contentRefs.current[activeKey]?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [activeKey]);

  return (
    <div
      className="overflow-hidden rounded-2xl border border-purple-200 bg-white shadow-sm"
      aria-label={ariaLabel}
    >
      {/* 大卡头部 */}
      <div className="flex items-center gap-2 border-b border-purple-100 px-5 py-4">
        <Sparkles className="h-5 w-5 text-purple-600" />
        <h3 className="text-base font-bold text-gray-900">{title}</h3>
        {badge ? (
          <span className="ml-auto rounded-full bg-purple-100 px-2 py-0.5 text-[10px] font-medium text-purple-700">
            {badge}
          </span>
        ) : null}
      </div>

      {description ? (
        <p className="border-b border-purple-100 px-5 py-3 text-xs leading-relaxed text-gray-500">
          {description}
        </p>
      ) : null}

      {/* 能力入口按钮：竖向排列，序号标明先后关系 */}
      <div className="flex flex-col gap-2.5 p-5">
        {capabilities.map((capability) => {
          const active = activeKey === capability.key;
          const styles = ACCENT_STYLES[capability.accent];
          const Icon = capability.icon;
          return (
            <button
              key={capability.key}
              onClick={() => toggle(capability.key)}
              className={`flex w-full items-center justify-start gap-2 rounded-xl border px-4 py-3 text-sm font-semibold transition-all ${
                active ? styles.active : styles.idle
              }`}
            >
              <StepBadge index={capability.step} active={active} tone={capability.accent} />
              <Icon className="h-4 w-4 shrink-0" />
              {capability.label}
              {capability.badge ? (
                <span className="ml-auto rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-medium">
                  {capability.badge}
                </span>
              ) : null}
              <ChevronDown
                className={`ml-auto h-4 w-4 shrink-0 transition-transform ${
                  active ? "rotate-180" : ""
                }`}
              />
            </button>
          );
        })}
      </div>

      {hint ? <p className="-mt-1 px-5 pb-1 text-xs text-gray-500">{hint}</p> : null}

      {capabilities.map((capability) =>
        activeKey === capability.key ? (
          <div
            key={capability.key}
            ref={(node) => {
              contentRefs.current[capability.key] = node;
            }}
            className="px-5 pb-5 scroll-mt-20"
          >
            {/* AI 生成显著标识：随结果区一起展开，紧贴内容上方（《人工智能生成合成内容标识办法》）。 */}
            <div className="mb-2 inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-500">
              {zh ? "AI生成内容，仅供参考" : "AI-generated content, for reference only"}
            </div>
            {capability.content}
          </div>
        ) : null,
      )}

      {footer}

      {/* AI 服务信息公示位：仅 .cn 站展示。备案编号/备案号为火山引擎官方公示的真实编号，
          查询入口为网信办官方公示地址；变更时须以官方最新公示为准。 */}
      {zh ? (
        <div className="border-t border-slate-100 px-5 py-3 text-[10px] leading-relaxed text-slate-400">
          {zh
            ? "AI 服务信息｜模型：豆包（火山方舟，默认 doubao-seed-2-1-pro-260915）｜算法备案编号：网信算备110108823483901230065号｜生成式AI服务备案号：Beijing-YunQue-20230821｜官方查询入口：互联网信息服务算法备案系统 https://beian.cac.gov.cn/ ；生成式AI服务备案公告 https://www.cac.gov.cn/2024-04/02/c_1713729983803145.htm"
            : "AI service info | Model: Doubao (Volcano Ark, default doubao-seed-2-1-pro-260915) | Algorithm filing no.: 网信算备110108823483901230065号 | Generative AI service filing no.: Beijing-YunQue-20230821 | Official lookup: Internet Information Service Algorithm Filing System https://beian.cac.gov.cn/ ; Generative AI service filing announcement https://www.cac.gov.cn/2024-04/02/c_1713729983803145.htm"}
        </div>
      ) : null}
    </div>
  );
}
