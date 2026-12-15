import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { getTranslations } from "next-intl/server";
import { setRequestLocale } from "next-intl/server";
import { verifyToken } from "@/lib/auth";
import { getLiveDetail } from "@/lib/auction-live-data";
import type { LiveDetail } from "@/lib/auction-live-types";
import { AuctionFusionHeader } from "@/components/auction/live/AuctionFusionHeader";
import { AuctionFusionPanel } from "@/components/auction/live/AuctionFusionPanel";
import AuctionAiDecisionPanel from "@/components/auction/live/AuctionAiDecisionPanel";
import { ImageGallery } from "@/components/product/image-gallery";
import { SpecificationTable } from "@/components/product/specification-table";
import { StandardDescription } from "@/components/product/standard-description";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ArrowLeftRight, Info, MessageCircle } from "lucide-react";
import { getImageUrl, getVideoUrl, generateImageAlt } from "@/lib/image-url";
import { formatPrice } from "@/lib/utils";
import { normalizeCondition } from "@/lib/condition";
import { getCountryTranslations } from "@/lib/location-data";
import ArbitrageCalculatorSection from "@/components/product/arbitrage-calculator-section";
import { InquiryActions } from "@/components/product/inquiry-actions";
import InquirySection from "@/components/product/inquiry-section";
import AiDeviceCenter from "@/components/product/ai-device-center";
import { buildProductMetaDescription } from "@/lib/product-meta";
import { getHreflangLanguages } from "@/components/seo/hreflang-head";
import { ProductStructuredData, BreadcrumbStructuredData } from "@/components/seo/structured-data";
import { FloatingChat } from "@/components/chat/floating-chat";
import { MachineryIdentityCard } from "@/components/machinery/machinery-identity-card";
import { InspectionReportCard } from "@/components/inspection/inspection-report-card";
import { FavoriteButton } from "@/components/favorite/favorite-button";
import { SellerTrustCard } from "@/components/seller/seller-trust-card";
import BlockchainTrace from "@/components/blockchain/blockchain-trace";
import Link from "next/link";
import { ShieldCheck, Wrench } from "lucide-react";
import { ProductViewBadge } from "@/components/stats/ProductViewBadge";
import { ProductVideoGallery } from "@/components/stats/ProductVideoGallery";
import CompatiblePartsSection from "@/components/parts/CompatiblePartsSection";
import { SellerContactCard } from "@/components/product/seller-contact-card";
import { PlatformContactCard } from "@/components/product/platform-contact-card";
import { isComSite } from "@/config/site";
import { buildZohoInspectionUrl } from "@/lib/inspection/zoho-url";

export const dynamic = "force-dynamic";

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL || "https://usedfarmmach.com";

/** 与拍卖详情 RSC 完全同构的登录态读取，供 FR500 融合态补齐 viewerId / isAdmin。 */
function getTokenFromHeaders(headersList: Headers): string | null {
  const auth = headersList.get("authorization");
  if (auth?.startsWith("Bearer ")) return auth.slice(7);
  const cookie = headersList.get("cookie");
  const match = cookie?.match(/token=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}): Promise<Metadata> {
  const { locale, id } = await params;

  const product = await prisma.product.findUnique({
    where: { id },
    select: {
      modelName: true,
      year: true,
      brand: { select: { nameZh: true, nameEn: true, nameRu: true, nameEs: true, namePt: true, nameAr: true, nameFr: true, nameHi: true } },
      category: { select: { nameZh: true, nameEn: true, nameRu: true, nameEs: true, namePt: true, nameAr: true, nameFr: true, nameHi: true } },
      // 二级键 id 必填：(productId, sortOrder) 全库 116 组并列，缺稳定键时 ISR 重生成会换图。
      images: { select: { url: true }, orderBy: [{ sortOrder: "asc" as const }, { id: "asc" as const }], take: 1 },
      descriptionZh: true,
      descriptionEn: true,
      descriptionRu: true,
      descriptionEs: true,
      descriptionPt: true,
      descriptionAr: true,
      descriptionFr: true,
      descriptionHi: true,
    },
  });

  if (!product) {
    return { title: "产品未找到" };
  }

  const langKey = `name${locale.charAt(0).toUpperCase()}${locale.slice(1)}` as keyof typeof product.brand;
  const brandName = (product.brand as any)[langKey] || product.brand.nameEn || product.brand.nameZh;
  const categoryName = (product.category as any)[langKey] || product.category.nameEn || product.category.nameZh;
  const imgUrl = product.images[0] ? getImageUrl(product.images[0].url) : null;

  const titleMap: Record<string, string> = {
    zh: `${brandName} ${product.modelName} ${product.year}款二手${categoryName}_价格_神雕农机`,
    en: `${brandName} ${product.modelName} ${product.year} Used ${categoryName} | Price & Specs | AgriTrade`,
    ru: `${brandName} ${product.modelName} ${product.year} Подержанный ${categoryName} | Цена | AgriTrade`,
    es: `${brandName} ${product.modelName} ${product.year} ${categoryName} Usado | Precio | AgriTrade`,
    pt: `${brandName} ${product.modelName} ${product.year} ${categoryName} Usado | Preço | AgriTrade`,
    ar: `${brandName} ${product.modelName} ${product.year} ${categoryName} مستعمل | السعر | AgriTrade`,
    fr: `${brandName} ${product.modelName} ${product.year} ${categoryName} d'Occasion | Prix | AgriTrade`,
    hi: `${brandName} ${product.modelName} ${product.year} प्रयुक्त ${categoryName} | मूल्य | AgriTrade`,
  };

  // 原模板话术保留为兜底；DB 里有对应语种的 GEO 描述时优先用真实内容（2026-12-06）。
  const fallbackDescMap: Record<string, string> = {
    zh: `${brandName} ${product.modelName} ${product.year}款二手${categoryName}。神雕农机全球平台，AI智能估价，真实跨境价格对比，中美汇率价差分析。`,
    en: `${brandName} ${product.modelName} ${product.year} used ${categoryName}. Browse on AgriTrade — AI valuation, cross-border price comparison, real arbitrage analysis.`,
    ru: `${brandName} ${product.modelName} ${product.year} подержанный ${categoryName}. AgriTrade — AI оценка, сравнение цен, арбитражный анализ.`,
    es: `${brandName} ${product.modelName} ${product.year} ${categoryName} usado. Explore en AgriTrade — valoración IA, comparación de precios, análisis de arbitraje.`,
    pt: `${brandName} ${product.modelName} ${product.year} ${categoryName} usado. AgriTrade — avaliação IA, comparação de preços, análise de arbitragem.`,
    ar: `${brandName} ${product.modelName} ${product.year} ${categoryName} مستعمل. AgriTrade — تقييم بالذكاء الاصطناعي، مقارنة أسعار، تحليل المراجحة.`,
    fr: `${brandName} ${product.modelName} ${product.year} ${categoryName} d'occasion. AgriTrade — évaluation IA, comparaison de prix, analyse d'arbitrage.`,
    hi: `${brandName} ${product.modelName} ${product.year} प्रयुक्त ${categoryName}। AgriTrade — AI मूल्यांकन, मूल्य तुलना, आर्बिट्राज विश्लेषण।`,
  };
  const descMap: Record<string, string> = Object.fromEntries(
    Object.keys(fallbackDescMap).map((loc) => [
      loc,
      buildProductMetaDescription(
        {
          zh: product.descriptionZh,
          en: product.descriptionEn,
          ru: product.descriptionRu,
          es: product.descriptionEs,
          pt: product.descriptionPt,
          ar: product.descriptionAr,
          fr: product.descriptionFr,
          hi: product.descriptionHi,
        },
        loc,
        fallbackDescMap[loc]
      ),
    ])
  );

  return {
    title: titleMap[locale] || titleMap["en"],
    description: descMap[locale] || descMap["en"],
    alternates: {
      canonical: `${BASE_URL}/${locale}/products/${id}`,
      languages: getHreflangLanguages(`/products/${id}`),
    },
    openGraph: {
      title: titleMap[locale] || titleMap["en"],
      description: descMap[locale] || descMap["en"],
      type: "website",
      ...(imgUrl ? { images: [{ url: imgUrl, width: 800, height: 600 }] } : {}),
    },
    robots: {
      index: true,
      follow: true,
    },
  };
}

export async function generateStaticParams() {
  // Disabled — next-intl static prerendering is not compatible with
  // product detail pages that use dynamic data (getTranslations, prisma).
  // Products are served via ISR (revalidate=300) at runtime instead.
  return [];
}

/** Build the main title (Section 1) per spec */
function buildMainTitle(
  brandName: string,
  modelName: string,
  year: number,
  categoryName: string,
  enginePower: number | null,
  locale: string
): string {
  if (locale === "zh") {
    const hpPart = enginePower ? ` | ${enginePower}马力` : "";
    return `二手 ${brandName} ${modelName} ${categoryName} - ${year}年${hpPart}`;
  }
  // English (and fallback): "Used [Brand] [Model] Silage Harvester - [Year] | [HP] HP"
  // Note: We use categoryName instead of hardcoding "Silage Harvester"
  const hpPart = enginePower ? ` | ${enginePower} HP` : "";
  return `Used ${brandName} ${modelName} ${categoryName} - ${year}${hpPart}`;
}

export default async function ProductDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<{ auctionId?: string | string[] | undefined }>;
}) {
  const { locale, id } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  const t = await getTranslations("products.detail");

  const product = await prisma.product.findUnique({
    where: { id },
    include: {
      brand: true,
      category: true,
      // 同：id 二级键
      images: { orderBy: [{ sortOrder: "asc" as const }, { id: "asc" as const }] },
      videos: { orderBy: { sortOrder: "asc" } },
      internationalPrices: { orderBy: { sourceDate: "desc" } },
      seller: { select: { id: true, companyName: true, country: true } },
      // 查询是否有关联的活跃询价
      auctions: {
        where: { status: "active" },
        select: { id: true, bargainNo: true, askingPrice: true, totalBids: true },
        take: 1,
      },
    },
  });

  if (!product || product.status !== "active") {
    notFound();
  }

  const langKey2 = `name${locale.charAt(0).toUpperCase()}${locale.slice(1)}` as keyof typeof product.brand;
  const brandName = (product.brand as any)[langKey2] || product.brand.nameEn || product.brand.nameZh;
  const categoryName = (product.category as any)[langKey2] || product.category.nameEn || product.category.nameZh;

  /**
   * FR500 融合态：?auctionId=... 才触发。取数失败 / 场次与产品不匹配一律退回普通产品页，
   * 保证 additive-only；viewerId 与 isAdmin 取法对齐 /auctions/live/[id] RSC。
   */
  const auctionIdParam = sp?.auctionId;
  const auctionId =
    typeof auctionIdParam === "string"
      ? auctionIdParam
      : Array.isArray(auctionIdParam)
        ? auctionIdParam[0]
        : undefined;

  let viewerId: string | null = null;
  let viewerIsAdmin = false;
  try {
    const token = getTokenFromHeaders(headers());
    const payload = token ? verifyToken(token) : null;
    viewerId = payload?.userId ?? null;
    viewerIsAdmin = payload?.role === "admin" || payload?.role === "super_admin";
  } catch {
    viewerId = null;
    viewerIsAdmin = false;
  }

  let auctionDetail: LiveDetail | null = null;
  if (auctionId) {
    try {
      const live = await getLiveDetail(auctionId, viewerId, { isAdmin: viewerIsAdmin });
      if (live && live.productId === product.id) {
        // 品牌/品类按产品页的 locale 口径覆盖拍卖快照，避免融合态文案跳变；
        // 图片/视频沿用 getImageUrl/getVideoUrl 产出的绝对 URL，不重复加工。
        auctionDetail = {
          ...live,
          productSummary: live.productSummary
            ? { ...live.productSummary, brandName, categoryName }
            : undefined,
        };
      } else if (live) {
        console.warn("[auction-fusion] auctionId/productId mismatch; auction section hidden.");
      }
    } catch (error) {
      console.error("[auction-fusion] live detail lookup failed; rendering plain product page.", error);
    }
  }
  const isFusion = auctionDetail !== null;

  // 产地（品牌原产国）：Brand.originCountry 存的是 ISO 代码（如 DE）或中文名（如 中国），
  // 统一解析为当前语言名称；与 Product.location（发布/库存地址）严格区分。
  const brandOriginRaw = product.brand?.originCountry ?? null;
  const brandOriginCountry = brandOriginRaw
    ? (() => {
        const tr = getCountryTranslations(String(brandOriginRaw).toUpperCase());
        if (locale === "en") return tr.labelEn;
        if (locale === "ru") return tr.labelRu;
        return tr.labelZh;
      })()
    : null;
  const description = (product as any)[`description${locale.charAt(0).toUpperCase()}${locale.slice(1)}`] || product.descriptionEn;
  const conditionSuffix = normalizeCondition(product.condition);
  const conditionLabel = conditionSuffix
    ? t.has(`condition${conditionSuffix}`)
      ? t(`condition${conditionSuffix}`)
      : conditionSuffix
    : "";

  // Use real international price from 神雕日报 if available, fallback to simple USD conversion
  const latestIntlPrice = product.internationalPrices[0] || null;
  const intlPriceCny = latestIntlPrice?.priceForeignCny || null;
  const intlPriceRaw = latestIntlPrice?.priceForeignRaw || null;
  const intlCurrency = latestIntlPrice?.currency || "USD";
  const intlSource = latestIntlPrice?.source || null;
  const intlSourceDate = latestIntlPrice?.sourceDate || null;
  const intlCountry = latestIntlPrice?.country || null;

  // Calculate arbitrage based on real international price
  const arbitragePercent = intlPriceCny && intlPriceCny > 0
    ? Math.round(((product.priceCny - intlPriceCny) / intlPriceCny) * 100)
    : null;

  // Format source date for display
  const formattedSourceDate = intlSourceDate
    ? `${intlSourceDate.slice(0, 4)}-${intlSourceDate.slice(4, 6)}-${intlSourceDate.slice(6, 8)}`
    : null;

  const mainTitle = buildMainTitle(brandName, product.modelName, product.year, categoryName, product.enginePower ?? null, locale);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <ProductStructuredData
        id={product.id}
        name={`${brandName} ${product.modelName}`}
        brand={brandName}
        category={categoryName}
        year={product.year}
        description={description || ""}
        priceCny={product.priceCny}
        condition={product.condition}
        location={product.location || ""}
        workingHours={product.workingHours ?? undefined}
        imageUrl={product.images[0] ? getImageUrl(product.images[0].url) : `${BASE_URL}/images/og.png`}
        locale={locale}
      />
      <BreadcrumbStructuredData
        locale={locale}
        items={[
          { name: locale === "zh" ? "首页" : "Home", url: `${BASE_URL}/${locale}` },
          { name: locale === "zh" ? "设备市场" : "Products", url: `${BASE_URL}/${locale}/products` },
          { name: `${brandName} ${product.modelName}`, url: `${BASE_URL}/${locale}/products/${product.id}` },
        ]}
      />

      {/* ================================================================ */}
      {/*  SECTION 1 — Main Title                                          */}
      {/* ================================================================ */}
      <div className="mb-8">
        <div className="flex items-center gap-2 mb-2">
          <Badge variant="default">{brandName}</Badge>
          <Badge variant="secondary">{categoryName}</Badge>
          {product.brand.isImported && (
            <Badge variant="accent">
              {locale === "zh" ? "进口品牌" : locale === "ru" ? "Импортный бренд" : "Imported"}
            </Badge>
          )}
        </div>
        <h1 className="text-2xl font-bold text-gray-900 sm:text-3xl">
          {mainTitle}
        </h1>
        {/* 浏览量标注：挂载即 track('product') 并展示最新累计值 */}
        <div className="mt-3">
          <ProductViewBadge productId={product.id} initialViewCount={product.viewCount} locale={locale} />
        </div>
      </div>

      {/* FR500 融合层 ②：拍卖状态条（仅 auctionId 校验通过时渲染） */}
      {auctionDetail && (
        <AuctionFusionHeader detail={auctionDetail} locale={locale} />
      )}

      {/* ================================================================ */}
      {/*  SECTION 2 — 8-Angle Image Gallery                               */}
      {/* ================================================================ */}
      <div className="mb-8">
        <ImageGallery
          images={product.images}
          alt={generateImageAlt(brandName, product.modelName, product.year, categoryName, locale, {
            location: product.location || undefined,
            condition: product.condition,
          })}
          locale={locale}
        />
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        {/* Left Column: Specs + Description */}
        <div className="space-y-6">
          {/* ================================================================ */}
          {/*  SECTION 3 — Specification Table (11 rows)                      */}
          {/* ================================================================ */}
          <SpecificationTable
            brandName={brandName}
            brandOfficialWebsite={product.brand?.officialWebsite ?? null}
            modelName={product.modelName}
            year={product.year}
            workingHours={product.workingHours ?? null}
            engineType={product.engineType ?? null}
            enginePower={product.enginePower ?? null}
            enginePowerMax={product.enginePowerMax ?? null}
            baleCount={product.baleCount ?? null}
            driveSystem={product.driveSystem ?? null}
            mainConfig={product.mainConfig ?? null}
            overallLength={product.overallLength ?? null}
            overallWidth={product.overallWidth ?? null}
            overallHeight={product.overallHeight ?? null}
            netWeight={product.netWeight ?? null}
            conditionLabel={conditionLabel}
            categoryName={categoryName}
            brandOriginCountry={brandOriginCountry}
            locale={locale}
          />

          {/* ================================================================ */}
          {/*  SECTION 5 — Product Description (moved up below specs)           */}
          {/* ================================================================ */}
          <StandardDescription
            standardDescriptionEn={product.standardDescriptionEn ?? null}
            descriptionZh={product.descriptionZh ?? null}
            descriptionEn={product.descriptionEn ?? null}
            locale={locale}
          />

          {/* Cross-Border Price Comparison (kept from existing design) */}
          {intlPriceCny && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ArrowLeftRight className="h-5 w-5" />
                  {t("priceComparison")}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 gap-4">
                  <div className="rounded-lg bg-primary-50 p-4 text-center">
                    <p className="text-xs text-gray-500">
                      {isFusion
                        ? locale === "zh" ? "参考挂牌价" : "Reference listing price"
                        : t("chinaMarketPrice")}
                    </p>
                    <p className="text-xl font-bold text-primary-700">
                      {formatPrice(product.priceCny, "cny")}
                    </p>
                  </div>
                  <div className="rounded-lg bg-blue-50 p-4 text-center">
                    <p className="text-xs text-gray-500">{t("usMarketPrice")}</p>
                    <p className="text-xl font-bold text-blue-700">
                      {formatPrice(intlPriceCny, "cny")}
                    </p>
                    {intlPriceRaw && (
                      <p className="mt-0.5 text-xs text-blue-500">
                        {intlCurrency === "EUR" ? "€" : "$"}{intlPriceRaw.toLocaleString()}
                      </p>
                    )}
                  </div>
                </div>

                {isFusion && (
                  <p className="mt-2 text-center text-xs text-gray-400">
                    {locale === "zh"
                      ? "挂牌价仅供参考及 AI 输入，不与拍卖起拍价合并计算。"
                      : "Listing price is reference / AI input only and is not combined with the auction start price."}
                  </p>
                )}

                {latestIntlPrice && (
                  <div className="mt-2 flex items-center justify-center gap-1 text-xs text-gray-400">
                    <Info className="h-3 w-3" />
                    <span>
                      {locale === "zh" ? "数据来源" : locale === "ru" ? "Источник" : "Source"}: {intlSource}
                      {intlCountry && ` · ${intlCountry}`}
                      {formattedSourceDate && ` · ${formattedSourceDate}`}
                    </span>
                  </div>
                )}

                {arbitragePercent !== null && (
                  <div className="mt-3 rounded-lg bg-accent-50 p-3 text-center">
                    <p className="text-sm font-medium text-accent-700">
                      {t("priceDifference")}: {arbitragePercent > 0 ? "+" : ""}
                      {arbitragePercent}%
                      {Math.abs(arbitragePercent) > 15 && (
                        <span className="ml-2">
                          ({t("arbitrageOpportunity")}!)
                        </span>
                      )}
                    </p>
                    {latestIntlPrice && latestIntlPrice.notes && (
                      <p className="mt-1 text-xs text-accent-600/70">
                        {latestIntlPrice.notes}
                      </p>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>

        {/* Right Column: Video + AI Deep Analysis */}
        <div className="space-y-6">
          {/* ================================================================ */}
          {/*  SECTION 4 — Video Area（onPlay 调 track('video') 并展示播放量）  */}
          {/* ================================================================ */}
          {product.videos.length > 0 && (
            <ProductVideoGallery
              videos={product.videos.map((v) => ({
                id: v.id,
                url: getVideoUrl(v.url),
                title: v.title ?? null,
                playCount: v.playCount ?? 0,
              }))}
              posterUrl={product.images[0] ? getImageUrl(product.images[0].url) : undefined}
              locale={locale}
            />
          )}

          {/* ================================================================ */}
          {/*  AI 设备中心（豆包大模型）— 普通产品页保持原样；融合态改由下方唯一一份 AuctionAiDecisionPanel 承接 */}
          {/* ================================================================ */}
          {!auctionDetail && (
            <AiDeviceCenter
              productId={product.id}
              productName={`${brandName} ${product.modelName}`}
              category={categoryName}
              imageUrls={product.images.map((img) => getImageUrl(img.url))}
              videoUrls={product.videos.length > 0 ? product.videos.map((v) => getVideoUrl(v.url)) : []}
              locale={locale}
              isChineseBrand={(product.brand as any).isChineseBrand}
              brandName={brandName}
              year={product.year || undefined}
              enginePower={product.enginePower ? String(product.enginePower) : undefined}
              modelName={product.modelName || undefined}
              workingHours={product.workingHours ?? undefined}
              condition={product.condition || undefined}
              region={product.location || undefined}
              sellerPrice={product.priceCny ?? undefined}
            />
          )}
        </div>
      </div>

      {/* FR500 融合层 ⑤⑥：参拍操作岛 → 唯一一份 AI 决策面板（普通产品页零渲染） */}
      {auctionDetail && (
        <>
          <AuctionFusionPanel
            detail={auctionDetail}
            locale={locale}
            isAdmin={viewerIsAdmin}
          />
          <AuctionAiDecisionPanel detail={auctionDetail} locale={locale} />
        </>
      )}

      {/* ================================================================ */}
      {/*  Machinery Identity & Traceability (一机一码) — 紧贴产品描述       */}
      {/* ================================================================ */}
      <div className="mt-8">
        <MachineryIdentityCard productId={product.id} locale={locale} />
      </div>

      {/* ================================================================ */}
      {/*  Differentiated Features — 跨境套利计算器                         */}
      {/* ================================================================ */}

      {/* Arbitrage Calculator */}
      {arbitragePercent !== null && latestIntlPrice && (
        <div className="mt-6">
          <Card>
            <CardHeader>
              <CardTitle>跨境套利计算器</CardTitle>
            </CardHeader>
            <CardContent>
              <ArbitrageCalculatorSection
                productId={product.id}
                domesticPrice={product.priceCny}
                foreignPrice={latestIntlPrice.priceForeignRaw || undefined}
                foreignCurrency={latestIntlPrice.currency as any}
                showForeignPrice={true}
              />
            </CardContent>
          </Card>
        </div>
      )}

      {/* 融合态由机构公示 + 参拍入口承接，普通产品页询价区完全保持原样 */}
      {!auctionDetail && (
        <>
          {/* ================================================================ */}
          {/*  联系卖家 / 快速联系卖家 — 统一询价入口                           */}
          {/* ================================================================ */}
          <div className="mt-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <MessageCircle className="h-5 w-5 text-primary-600" />
                  {t("contactSeller")}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-5">
                {/* 单一询价入口（阶段0-A）：主按钮滚动到统一询价区；售前咨询为次要独立通道 */}
                <div className="space-y-1">
                  <InquiryActions
                    productId={product.id}
                    productName={`${brandName} ${product.modelName}`}
                    locale={locale}
                  />
                  <FavoriteButton productId={product.id} locale={locale} />
                </div>

                {/* 开放直连 P0：卖家自有联系方式（登录买家可见，替代原平台统一号码） */}
                <SellerContactCard productId={product.id} locale={locale} />

                {/* 平台公共销售邮箱：游客可见，存量神雕产品（卖家未留联系方式）的兜底联系通道 */}
                <PlatformContactCard locale={locale} />
              </CardContent>
            </Card>
          </div>

          {/* ================================================================ */}
          {/*  统一在线询价栏目（阶段0-A：所有产品自动开通，单一入口）        */}
          {/* ================================================================ */}
          <InquirySection
            productId={product.id}
            sellerId={product.seller.id}
            locale={locale}
            productName={`${brandName} ${product.modelName}`}
            askingPrice={product.priceCny}
          />
        </>
      )}

      {/* Compatible Parts (适配零部件) — 按品牌运行时匹配 */}
      <div className="mt-6">
        <CompatiblePartsSection
          productId={product.id}
          locale={locale}
        />
      </div>

      {/* Inspection Report (设备检验报告) */}
      <div className="mt-6">
        <InspectionReportCard productId={product.id} locale={locale} />
      </div>

      {/* Seller Trust Card (卖家信任体系) */}
      <div className="mt-6">
        <SellerTrustCard
          sellerId={product.seller.id}
          sellerName={product.seller.companyName ?? undefined}
          locale={locale}
        />
      </div>

      {/* Blockchain Traceability (区块链溯源) */}
      <div className="mt-6">
        <BlockchainTrace productId={product.id} locale={locale} />
      </div>

      {/* Offline Service Appointment */}
      <div className="mt-4 flex items-center justify-center gap-3 rounded-lg bg-gray-50 p-4">
        <Wrench className="h-5 w-5 text-primary-500" />
        <span className="text-sm text-gray-600">
          {locale === "zh" ? "需要线下检测？" : "Need offline inspection?"}
        </span>
        <Link
          href={`/${locale}/service-network`}
          className="text-sm font-medium text-primary-600 hover:text-primary-700"
        >
          {locale === "zh" ? "查看附近服务网点 →" : "Find nearby service centers →"}
        </Link>
      </div>

      {/* V1.0 F-06: .com 专属国际检验送检入口。.cn 一律不渲染、不发起第三方请求。
          注意 locale==="zh" 不等于 .cn，必须按站点守卫判断。 */}
      {isComSite()
        ? (() => {
            let href: string | null = null;
            try {
              href = buildZohoInspectionUrl({
                productId: product.id,
                model: `${brandName} ${product.modelName}`.trim().slice(0, 120),
                year: product.year,
                hours: product.workingHours,
                country: product.country || product.seller.country || "UNKNOWN",
              });
            } catch (e) {
              console.error("Failed to build Zoho inspection URL:", e);
            }
            if (!href) return null;
            return (
              <div className="mt-4 flex items-center justify-center gap-3 rounded-lg border border-primary-100 bg-primary-50 p-4">
                <ShieldCheck className="h-5 w-5 text-primary-600" />
                <span className="text-sm text-gray-600">
                  {locale === "zh" ? "需要国际第三方检验报告？" : "Need an independent international inspection?"}
                </span>
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm font-medium text-primary-600 hover:text-primary-700"
                >
                  {locale === "zh" ? "提交送检申请 →" : "Submit inspection request →"}
                </a>
              </div>
            );
          })()
        : null}

      {/* AI Multi-language Chat Floating Window */}
      <FloatingChat locale={locale as any} productId={id} />
    </div>
  );
}
