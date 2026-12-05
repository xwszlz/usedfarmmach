"use client";

import { useState } from "react";
import { Bot, Calculator, Target, ScanEye } from "lucide-react";
import AiCapabilityAccordion from "@/components/ai/ai-capability-accordion";
import DeepAnalysisCard from "./deep-analysis-card";
import ProductValuationReport from "@/components/product/product-valuation-report";
import AiSalesStrategyCard from "./ai-sales-strategy-card";
import AiVisionRecognizeCard from "./ai-vision-recognize-card";

interface AiDeviceCenterProps {
  productId: string;
  productName: string;
  category?: string;
  imageUrls: string[];
  videoUrls?: string[];
  locale?: string;
  isChineseBrand?: boolean;
  brandName?: string;
  year?: number;
  enginePower?: string;
  modelName?: string;
  workingHours?: number;
  condition?: string;
  region?: string;
  sellerPrice?: number | null;
}

/**
 * 产品页「AI 设备中心」—— 四个 AI 能力入口，纵向排列（1/2/3/4），手风琴互斥展开。
 *
 * 顺序依据老板 2026-10-29 拍板：**AI 视觉识别排第一**。
 * 原话：「为了解决用户发布产品他不专业的问题，我们用专业的 AI 图片视频识别给它规范一下，
 * 这是第一步。要有这个基础，我们的深度分析和估值还有销售策略才能更准确。」
 *
 * 四个子能力共用同一批产品图片/视频，均按 token 计费（豆包大模型统一出口）。
 * - 视觉识别：点击「开始 AI 视觉识别」触发（AiVisionRecognizeCard，默认不跑）
 * - 深度分析：点击「开始深度分析」触发（DeepAnalysisCard 自带按钮）
 * - 智能估值：点击「开始AI估值」触发（ValuationCard 已改为 autoLoad=false）
 * - 销售策略：点击生成后触发（AiSalesStrategyCard 自带按钮）
 *
 * 版式统一：外壳由 @/components/ai/ai-capability-accordion 提供，四张卡片作为
 * capabilities.content 传入；顺序、文案、图标、配色、交互与改造前逐项一致。
 */
export default function AiDeviceCenter({
  productId,
  productName,
  category,
  imageUrls,
  videoUrls = [],
  locale = "zh",
  isChineseBrand,
  brandName,
  year,
  enginePower,
  modelName,
  workingHours,
  condition,
  region,
  sellerPrice,
}: AiDeviceCenterProps) {
  // P3 联动：深度分析结构化结果回灌估值卡（与估值中心一致）
  const [deepStructured, setDeepStructured] = useState<Record<string, any> | null>(null);

  const zh = locale === "zh";

  const recognizeLabel = zh ? "AI 视觉识别" : "AI Vision Recognition";
  const deepLabel = zh ? "AI 深度分析" : "AI Deep Analysis";
  const valLabel = zh ? "AI 智能估值" : "AI Valuation";
  const strategyLabel = zh ? "AI 销售策略" : "AI Sales Strategy";
  const metaLabel = zh ? "豆包大模型 · 按量计费（每次消耗积分）" : "Doubao LLM · pay-per-use";

  return (
    <AiCapabilityAccordion
      title={zh ? "AI 设备中心" : "AI Device Center"}
      badge={metaLabel}
      hint={
        zh
          ? "「AI 智能估值」按需触发：展开后需再点一次「开始AI估值」，单次约需 15–20 秒，期间请勿关闭页面。"
          : "AI Valuation runs on demand - expand, then press Start AI Valuation. Takes ~15-20s."
      }
      capabilities={[
        {
          key: "recognize",
          step: 1,
          label: recognizeLabel,
          icon: ScanEye,
          accent: "sky",
          content: (
            <AiVisionRecognizeCard
              productId={productId}
              productName={productName}
              imageUrls={imageUrls}
              videoUrls={videoUrls}
              locale={locale}
              isChineseBrand={isChineseBrand}
            />
          ),
        },
        {
          key: "deep",
          step: 2,
          label: deepLabel,
          icon: Bot,
          accent: "purple",
          content: (
            <DeepAnalysisCard
              productId={productId}
              productName={productName}
              category={category}
              imageUrls={imageUrls}
              videoUrls={videoUrls}
              locale={locale}
              isChineseBrand={isChineseBrand}
              brandName={brandName}
              year={year}
              enginePower={enginePower}
              onComplete={setDeepStructured}
            />
          ),
        },
        {
          key: "valuation",
          step: 3,
          label: valLabel,
          icon: Calculator,
          accent: "indigo",
          content: (
            <ProductValuationReport
              productId={productId}
              locale={locale}
              isChineseBrand={isChineseBrand}
              brand={brandName}
              category={category}
              modelName={modelName}
              modelYear={year}
              horsepower={enginePower ? Number(enginePower) : undefined}
              hours={workingHours}
              region={region}
              condition={condition}
              sellerPrice={sellerPrice}
              deepAnalysis={deepStructured}
            />
          ),
        },
        {
          key: "strategy",
          step: 4,
          label: strategyLabel,
          icon: Target,
          accent: "emerald",
          content: (
            <AiSalesStrategyCard
              productId={productId}
              productName={productName}
              category={category}
              imageUrls={imageUrls}
              videoUrls={videoUrls}
              locale={locale}
              isChineseBrand={isChineseBrand}
              brandName={brandName}
              modelName={modelName}
              year={year}
              enginePower={enginePower}
              region={region}
              sellerPrice={sellerPrice}
            />
          ),
        },
      ]}
    />
  );
}
