"use client";

/**
 * 真实拍卖详情页 · 买家侧「AI 决策面板」（additive，U3 增补）
 *
 * 复用产品页「AI 设备中心」已经跑通的四条境内 Ark 链路中的三条只读能力：
 *   1. AI 视觉识别（AiVisionRecognizeCard）：组件对非卖家自动只读
 *      （归属判定失败 / 401 / 403 一律不展示回填 UI），买家看不到任何写操作。
 *   2. AI 深度分析（DeepAnalysisCard buyerMode）：买家向标题 + 免责声明，无归属写入。
 *   3. AI 估值区间（ProductValuationReport）：只需 productId，服务端 GET /api/valuation
 *      自行读关联产品的图片/视频，买家侧无需传图，也不碰任何资金/佣金字段。
 *
 * 权限红线：AI 销售策略卡含联系方式解锁，**绝不**在本面板出现；
 *          它只挂在卖家/admin 操作区，由 LiveAuctionDetail 单独按权限渲染。
 *
 * 数据边界：本组件只读 detail.productId + detail.productSummary（服务端已归一化为绝对 URL），
 *          不读取、不展示 settlement / deposit / commission 等任何资金字段。
 */
import { Sparkles, Info } from "lucide-react";
import ProductValuationReport from "@/components/product/product-valuation-report";
import DeepAnalysisCard from "@/components/product/deep-analysis-card";
import AiVisionRecognizeCard from "@/components/product/ai-vision-recognize-card";
import type { LiveDetail } from "@/lib/auction-live-types";

export interface AuctionAiDecisionPanelProps {
  detail: LiveDetail;
  locale: string;
}

export default function AuctionAiDecisionPanel({
  detail,
  locale,
}: AuctionAiDecisionPanelProps) {
  const summary = detail.productSummary;
  // 场次未关联可读产品快照时静默隐藏：不渲染空卡片，也不发任何 AI 请求。
  if (!detail.productId || !summary) return null;

  const zh = locale === "zh";
  const productName = `${summary.brandName} ${summary.modelName}`.trim() || detail.title;

  return (
    <section
      className="rounded-2xl border border-purple-200 bg-white p-6 shadow-sm md:p-8"
      aria-label={zh ? "AI 决策辅助" : "AI decision support"}
    >
      <div className="mb-5 flex flex-wrap items-start gap-3 border-b border-purple-100 pb-4">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-purple-100">
          <Sparkles className="h-5 w-5 text-purple-600" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold text-gray-900">
            {zh ? "AI 决策辅助" : "AI Decision Support"}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-gray-500">
            {zh
              ? "以下 AI 能力由用户自主点选触发，按量消耗积分；分析结果仅供竞买参考，不影响持牌拍卖机构的拍卖结果认定。"
              : "All AI tools below are opt-in and pay-per-use. Results are bidding reference only and do not affect the licensed auction agency's decisions."}
          </p>
        </div>
        <span className="rounded-full bg-purple-50 px-2.5 py-1 text-[10px] font-medium text-purple-700">
          {zh ? "境内 AI · 只读辅助" : "Domestic AI · read-only"}
        </span>
      </div>

      <div className="space-y-5">
        {/* ① 视觉识别：非卖家自动只读，买家看不到回填/写操作 */}
        <AiVisionRecognizeCard
          productId={detail.productId}
          productName={productName}
          imageUrls={summary.imageUrls}
          videoUrls={summary.videoUrls}
          locale={locale}
          isChineseBrand={summary.isChineseBrand}
        />

        {/* ② 深度分析：买家模式，仅换文案口径，卖家端行为完全不变 */}
        <DeepAnalysisCard
          productId={detail.productId}
          productName={productName}
          category={summary.categoryName}
          imageUrls={summary.imageUrls}
          videoUrls={summary.videoUrls}
          locale={locale}
          isChineseBrand={summary.isChineseBrand}
          brandName={summary.brandName}
          year={summary.year}
          buyerMode
        />

        {/* ③ 估值区间：服务端 GET /api/valuation 自行读取产品图片，买家无需传图 */}
        <ProductValuationReport
          productId={detail.productId}
          locale={locale}
          isChineseBrand={summary.isChineseBrand}
          brand={summary.brandName}
          category={summary.categoryName}
          modelName={summary.modelName}
          modelYear={summary.year}
          hours={summary.workingHours ?? undefined}
          region={summary.location}
          condition={summary.condition}
          sellerPrice={summary.priceCny}
        />
      </div>

      <div className="mt-5 flex items-start gap-2 rounded-xl border border-gray-200 bg-gray-50 p-3 text-xs leading-relaxed text-gray-600">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gray-400" />
        <span>
          {zh
            ? "费用口径：拍卖佣金（买方 3%、卖方 2%）全额归持牌拍卖机构，平台零抽成；平台仅向买受人收取千分之 1.5 软件服务费。AI 增值报告由用户自主点选付费。"
            : "Fees: auction commission (3% buyer / 2% seller) goes entirely to the licensed auction agency — the platform takes no cut. The platform charges the buyer a 0.15% software service fee. AI value-added reports are opt-in."}
        </span>
      </div>
    </section>
  );
}
