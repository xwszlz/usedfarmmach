/**
 * JSON-LD Structured Data Generators
 * Generates Schema.org compliant JSON-LD for all page types.
 */

import { SITE } from "@/config/site";
import { SITE_ORIGIN } from "@/lib/site-url";

const BASE_URL = SITE_ORIGIN;

// ─────── Organization ───────

export function generateOrganizationJsonLd(locale: string) {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: locale === "zh" ? "石家庄神雕农机科技有限公司" : "Shijiazhuang Shendiao Agricultural Machinery Technology Co., Ltd.",
    alternateName: locale === "zh" ? "神雕农机" : "AgriTrade",
    url: `${BASE_URL}/${locale}`,
    logo: `${BASE_URL}/images/logo.png`,
    description:
      locale === "zh"
        ? SITE === "cn"
          ? "中国二手农机交易平台，服务中国二手农机交易，提供AI智能估价、跨境套利分析和一站式物流服务。"
          : "全球二手农机交易平台，连接中国与全球农机市场，提供AI智能估价、跨境套利分析和一站式物流服务。"
        : "Global used farm machinery trading platform connecting China with global markets. AI valuation, cross-border arbitrage & one-stop logistics.",
    address: {
      "@type": "PostalAddress",
      addressLocality: locale === "zh" ? "石家庄市" : "Shijiazhuang",
      addressRegion: locale === "zh" ? "河北省" : "Hebei",
      streetAddress: "元氏县马村乡聊村",
      addressCountry: "CN",
    },
    contactPoint: {
      "@type": "ContactPoint",
      telephone: "+86-18633878701",
      contactType: "customer service",
      availableLanguage: ["Chinese", "English", "Russian", "Spanish", "Portuguese", "Arabic", "French", "Hindi"],
    },
    sameAs: [BASE_URL],
    subOrganization: [
      {
        "@type": "Organization",
        name: locale === "zh" ? "神雕农机展™" : "Shendiao Agri-Machinery Expo™",
        url: `${BASE_URL}/${locale}/expo`,
      },
      {
        "@type": "Organization",
        name: locale === "zh" ? "神雕云展™" : "Shendiao Cloud Expo™",
        url: `${BASE_URL}/${locale}/expo/showroom`,
      },
      {
        "@type": "Organization",
        name: locale === "zh" ? "神雕展翼™" : "Shendiao WingShow™",
        url: `${BASE_URL}/${locale}/expo/field-videos`,
      },
    ],
  };
}

// ─────── WebSite + SearchAction ───────

export function generateWebSiteJsonLd(locale: string) {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: locale === "zh" ? "神雕农机" : "AgriTrade",
    alternateName: "Used Farm Machinery Trading Platform",
    url: `${BASE_URL}/${locale}`,
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${BASE_URL}/${locale}/products?search={search_term_string}`,
      },
      "query-input": "required name=search_term_string",
    },
  };
}

// ─────── BreadcrumbList ───────

interface BreadcrumbItem {
  name: string;
  url: string;
}

export function generateBreadcrumbJsonLd(locale: string, items: BreadcrumbItem[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

// ─────── Product ───────

interface ProductData {
  id: string;
  name: string;
  brand: string;
  category: string;
  year: number;
  description: string;
  priceCny: number;
  condition: string;
  location: string;
  workingHours?: number;
  imageUrl: string;
  locale: string;
}

/**
 * 二手设备统一用 Schema.org 标准枚举 URL（Google Merchant / AI 引擎读的就是这个枚举）。
 * 细分品相（good/excellent/fair/poor）另放 additionalProperty，不污染 itemCondition。
 */
const USED_CONDITION_URL = "https://schema.org/UsedCondition";

const CONDITION_LABELS: Record<string, { zh: string; en: string }> = {
  excellent: { zh: "优秀", en: "Excellent" },
  good: { zh: "良好", en: "Good" },
  fair: { zh: "一般", en: "Fair" },
  poor: { zh: "较差", en: "Poor" },
  优: { zh: "优秀", en: "Excellent" },
  良: { zh: "良好", en: "Good" },
  中: { zh: "一般", en: "Fair" },
  差: { zh: "较差", en: "Poor" },
};

/** 规范化对外 SKU：品牌-型号-年份-短ID，替代内部 CUID（P1，随 P0 一起修） */
function buildReadableSku(brand: string, name: string, year: number, id: string): string {
  const slug = (s: string) =>
    s
      .normalize("NFKD")
      .replace(/[^\w\u4e00-\u9fa5]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40)
      .toUpperCase();
  return [slug(brand), slug(name), String(year), id.slice(-6).toUpperCase()]
    .filter(Boolean)
    .join("-");
}

export function generateProductJsonLd(product: ProductData) {
  const locale = product.locale;
  const isZh = locale === "zh";
  const seller = {
    "@type": "Organization",
    name: isZh ? "神雕农机" : "AgriTrade",
  };
  const productUrl = `${BASE_URL}/${locale}/products/${product.id}`;

  const additionalProperties: object[] = [];
  if (product.workingHours) {
    additionalProperties.push({
      "@type": "PropertyValue",
      name: isZh ? "工作时长" : "Working Hours",
      value: product.workingHours,
      unitText: isZh ? "小时" : "HRS",
    });
  }
  const grade = CONDITION_LABELS[product.condition?.toLowerCase?.() ?? ""];
  if (grade) {
    additionalProperties.push({
      "@type": "PropertyValue",
      name: isZh ? "品相等级" : "Condition Grade",
      value: isZh ? grade.zh : grade.en,
    });
  }

  // 一个 Product 只能有一个 offers —— 把 availableAtOrFrom 作为可选字段并入同一个对象。
  const offer: Record<string, unknown> = {
    "@type": "Offer",
    url: productUrl,
    price: product.priceCny,
    priceCurrency: "CNY",
    availability: "https://schema.org/InStock",
    itemCondition: USED_CONDITION_URL,
    seller,
  };
  if (product.location) {
    offer.availableAtOrFrom = {
      "@type": "Place",
      address: {
        "@type": "PostalAddress",
        addressLocality: product.location,
        addressCountry: "CN",
      },
    };
  }

  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: product.description,
    image: product.imageUrl,
    url: productUrl,
    sku: buildReadableSku(product.brand, product.name, product.year, product.id),
    brand: {
      "@type": "Brand",
      name: product.brand,
    },
    category: product.category,
    productionDate: String(product.year),
    itemCondition: USED_CONDITION_URL,
    inLanguage: locale,
    offers: offer,
    ...(additionalProperties.length > 0 ? { additionalProperty: additionalProperties } : {}),
  };
}

// ─────── ItemList ───────

interface ListItem {
  id: string;
  name: string;
  url: string;
  imageUrl?: string;
  priceCny?: number;
  brand?: string;
}

export function generateItemListJsonLd(locale: string, items: ListItem[], listName?: string) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: listName || (locale === "zh" ? "设备列表" : "Product List"),
    numberOfItems: items.length,
    itemListElement: items.map((item, index) => {
      const element: any = {
        "@type": "ListItem",
        position: index + 1,
        item: {
          "@type": "Product",
          name: item.name,
          url: item.url,
        },
      };
      if (item.imageUrl) element.item.image = item.imageUrl;
      if (item.priceCny) {
        element.item.offers = {
          "@type": "Offer",
          price: item.priceCny,
          priceCurrency: "CNY",
          availability: "https://schema.org/InStock",
        };
      }
      if (item.brand) element.item.brand = { "@type": "Brand", name: item.brand };
      return element;
    }),
  };
}

// ─────── Article / BlogPosting ───────

interface ArticleData {
  title: string;
  description: string;
  url: string;
  datePublished: string;
  dateModified?: string;
  imageUrl?: string;
  author?: string;
  keywords?: string[];
}

export function generateArticleJsonLd(article: ArticleData) {
  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: article.title,
    description: article.description,
    url: article.url,
    datePublished: article.datePublished,
    ...(article.dateModified ? { dateModified: article.dateModified } : {}),
    ...(article.imageUrl ? { image: article.imageUrl } : {}),
    author: {
      "@type": "Organization",
      name: article.author || "AgriTrade",
    },
    publisher: {
      "@type": "Organization",
      name: "AgriTrade",
      logo: {
        "@type": "ImageObject",
        url: `${BASE_URL}/images/logo.png`,
      },
    },
    ...(article.keywords && article.keywords.length > 0
      ? { keywords: article.keywords.join(", ") }
      : {}),
    inLanguage: "zh,en,ru,es,pt,ar,fr,hi",
  };
}

// ─────── FAQ ───────

interface FaqItem {
  question: string;
  answer: string;
}

export function generateFaqJsonLd(faqs: FaqItem[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: faq.answer,
      },
    })),
  };
}

// ─────── LocalBusiness ───────

export function generateLocalBusinessJsonLd(locale: string) {
  return {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    name: locale === "zh" ? "石家庄神雕农机科技有限公司" : "Shijiazhuang Shendiao Agricultural Machinery Technology Co., Ltd.",
    alternateName: locale === "zh" ? "神雕农机" : "AgriTrade",
    url: `${BASE_URL}/${locale}`,
    logo: `${BASE_URL}/images/logo.png`,
    description:
      locale === "zh"
        ? SITE === "cn"
          ? "中国二手农机交易平台，专注二手农机交易、AI智能估价和一站式物流服务"
          : "全球二手农机交易平台，专注跨境农机出口、AI智能估价和一站式物流服务"
        : "Global used farm machinery trading platform specializing in cross-border export, AI valuation & logistics",
    address: {
      "@type": "PostalAddress",
      streetAddress: "元氏县马村乡聊村",
      addressLocality: locale === "zh" ? "石家庄市" : "Shijiazhuang",
      addressRegion: locale === "zh" ? "河北省" : "Hebei",
      addressCountry: "CN",
    },
    telephone: "+86-18633878701",
    openingHours: "Mo-Fr 09:00-18:00",
    areaServed: [
      { "@type": "Country", name: "China" },
      { "@type": "Country", name: "Russia" },
      { "@type": "Country", name: "Kazakhstan" },
      { "@type": "Country", name: "Brazil" },
      { "@type": "Country", name: "Nigeria" },
    ],
    priceRange: "$$",
  };
}

// ─────── HowTo ───────

interface HowToStep {
  name: string;
  text: string;
  image?: string;
}

export function generateHowToJsonLd(name: string, description: string, steps: HowToStep[]) {
  return {
    "@context": "https://schema.org",
    "@type": "HowTo",
    name,
    description,
    step: steps.map((step, i) => ({
      "@type": "HowToStep",
      position: i + 1,
      name: step.name,
      text: step.text,
      ...(step.image ? { image: step.image } : {}),
    })),
  };
}

// ─────── Course (for engineer certification) ───────

interface CourseModule {
  name: string;
  description: string;
}

export function generateCourseJsonLd(locale: string, courseName: string, courseDescription: string, modules: CourseModule[]) {
  const isZh = locale === "zh";
  return {
    "@context": "https://schema.org",
    "@type": "Course",
    name: courseName,
    description: courseDescription,
    provider: {
      "@type": "Organization",
      name: isZh ? "石家庄神雕农机科技有限公司" : "Shijiazhuang Shendiao Agricultural Machinery Technology Co., Ltd.",
      sameAs: `${BASE_URL}/${locale}`,
    },
    inLanguage: locale,
    educationalCredentialAwarded: isZh
      ? ["AI学徒(L1)", "操控员(L2)", "操控师(L3)", "高级操控师(L4)", "首席操控师(L5)"]
      : ["AI Apprentice (L1)", "Operator (L2)", "Controller (L3)", "Senior Controller (L4)", "Chief Controller (L5)"],
    hasCourseInstance: {
      "@type": "CourseInstance",
      courseMode: isZh ? "在线" : "Online",
      courseWorkload: isZh ? "PT40H" : "PT40H",
    },
    syllabus: modules.map((m) => ({
      "@type": "Syllabus",
      name: m.name,
      description: m.description,
    })),
  };
}

// ─────── Event (Virtual Expo) ───────

export function generateEventJsonLd(locale: string) {
  return {
    "@context": "https://schema.org",
    "@type": "Event",
    name:
      locale === "zh"
        ? "神雕农机展™ · 全球农机线上博览会"
        : "Shendiao Agri-Machinery Expo™ · Global Virtual Machinery Expo",
    description:
      locale === "zh"
        ? "365天不间断的全球农机线上博览会，汇聚全球买卖家，AI供需匹配、跨境交易担保与国际物流一站式服务。"
        : "An always-on global virtual farm machinery expo connecting buyers and sellers worldwide — AI matching, cross-border escrow & international logistics.",
    startDate: "2024-01-01T00:00",
    endDate: "2030-12-31T23:59",
    eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode",
    eventStatus: "https://schema.org/EventScheduled",
    location: {
      "@type": "VirtualLocation",
      url: `${BASE_URL}/${locale}/expo`,
    },
    organizer: {
      "@type": "Organization",
      name: locale === "zh" ? "石家庄神雕农机科技有限公司" : "Shijiazhuang Shendiao Agricultural Machinery Technology Co., Ltd.",
      url: `${BASE_URL}/${locale}`,
    },
    inLanguage: "zh,en,ru,es,pt,ar,fr,hi",
  };
}

// ─────── VideoObject (Shendiao WingShow field verification) ───────

interface VideoObjectData {
  name: string;
  description: string;
  contentUrl: string;
  thumbnailUrl?: string;
  uploadDate: string;
  duration?: string;
  locale: string;
}

export function generateVideoObjectJsonLd(video: VideoObjectData) {
  return {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: video.name,
    description: video.description,
    contentUrl: video.contentUrl,
    ...(video.thumbnailUrl ? { thumbnailUrl: video.thumbnailUrl } : {}),
    uploadDate: video.uploadDate,
    ...(video.duration ? { duration: video.duration } : {}),
    publisher: {
      "@type": "Organization",
      name: video.locale === "zh" ? "神雕展翼™" : "Shendiao WingShow™",
      url: `${BASE_URL}/${video.locale}/expo/field-videos`,
    },
    inLanguage: "zh,en,ru,es,pt,ar,fr,hi",
  };
}
