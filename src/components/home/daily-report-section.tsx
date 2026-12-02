"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { TrendingUp, ArrowRight, Globe, Newspaper, BarChart3 } from "lucide-react";
import { getLocalizedData } from "@/config/daily-report-home";
import { loadRates, STATIC_RATES } from "@/components/product/currency-switcher";

/** 首页日报里的汇率占位符统一由 /api/exchange-rates 的 CNY 基准汇率反解。 */
type FxRates = Record<string, number>;
const FX_TOKEN_RE = /\{\{(EUR\/CNY|USD\/CNY|GBP\/CNY|EUR\/RUB)\}\}/g;

function resolveFxText(text: string, rates: FxRates | null): string {
  if (!text.includes("{{")) return text;
  return text.replace(FX_TOKEN_RE, (_token, key: string) => {
    // loadRates() 失败会返回 STATIC_RATES（2026-10-09 旧牌价）且不暴露失败信号；
    // 这里按币种识别并拒绝静态兜底，宁可显示 "—" 也不能展示过期数字。
    const freshPerCny = (currency: string): number | null => {
      const perCny = rates?.[currency];
      if (typeof perCny !== "number" || !Number.isFinite(perCny) || perCny <= 0) return null;
      if (perCny === STATIC_RATES[currency]) return null;
      return perCny;
    };

    if (key === "EUR/RUB") {
      const eur = freshPerCny("EUR");
      const rub = freshPerCny("RUB");
      return eur === null || rub === null ? "—" : (rub / eur).toFixed(2);
    }

    const perCny = freshPerCny(key.split("/")[0]);
    return perCny === null ? "—" : (1 / perCny).toFixed(2);
  });
}

export interface DailyReportLabels {
  title: string;
  subtitle: string;
  topOpportunities: string;
  marketIntel: string;
  industryNews: string;
  price: string;
  profit: string;
  margin: string;
  viewDetail: string;
  viewAll: string;
  dataSituationTitle: string;
  dataSituationSubtitle: string;
  viewDetailFull: string;
  benchmarkIndex: string;
  domesticPending: string;
  statBenchmark: string;
  statArbitrage: string;
  statDomestic: string;
  statSample: string;
}

/**
 * 首页「跨境套利日报」区块的多语言文案。
 *
 * 该区块挂在 `.com` 国际站首页（`src/app/[locale]/page.tsx`），面向 zh / en / ru /
 * es / pt / fr / ar / hi 全部 8 个语种，因此 8 个对象必须逐 key 对齐、一个不缺
 * （类型 `Record<string, DailyReportLabels>` 会在编译期强制这一点）。
 * 单测见 `src/components/home/__tests__/daily-report-section-locales.test.ts`。
 */
export const LABELS: Record<string, DailyReportLabels> = {
  zh: {
    title: "跨境套利日报",
    subtitle: "每日捕捉全球农机价差机会",
    topOpportunities: "今日TOP3 套利机会",
    marketIntel: "市场情报速递",
    industryNews: "行业资讯",
    price: "报价",
    profit: "毛利",
    margin: "毛利率",
    viewDetail: "查看详情",
    viewAll: "查看全部",
    dataSituationTitle: "每日数据态势",
    dataSituationSubtitle: "全球基准价指数 · 跨境套利匹配 · 国内卖方采集",
    viewDetailFull: "查看完整看板",
    benchmarkIndex: "全球基准价指数（样本）",
    domesticPending: "国内卖方采集：采集任务部署中，数据待 ECS 跑通后自动入库",
    statBenchmark: "基准价指数",
    statArbitrage: "跨境套利匹配",
    statDomestic: "国内采集挂牌",
    statSample: "有效样本量",
  },
  en: {
    title: "Cross-Border Arbitrage Daily",
    subtitle: "Daily global machinery price gap opportunities",
    topOpportunities: "Today's TOP3 Opportunities",
    marketIntel: "Global Market Intel",
    industryNews: "Industry News",
    price: "Price",
    profit: "Profit",
    margin: "Margin",
    viewDetail: "View Details",
    viewAll: "View all",
    dataSituationTitle: "Daily Data Snapshot",
    dataSituationSubtitle: "Global benchmark · Cross-border arbitrage · Domestic listings",
    viewDetailFull: "View full dashboard",
    benchmarkIndex: "Global Benchmark Index (sample)",
    domesticPending: "Domestic seller scraping: deployment pending, data auto-ingests after ECS run",
    statBenchmark: "Benchmark",
    statArbitrage: "Arbitrage Matches",
    statDomestic: "Domestic Listings",
    statSample: "Valid Samples",
  },
  ru: {
    title: "Ежедневный арбитраж",
    subtitle: "Ежедневные возможности ценового арбитража",
    topOpportunities: "ТОП-3 возможности",
    marketIntel: "Обзор рынка",
    industryNews: "Новости отрасли",
    price: "Цена",
    profit: "Прибыль",
    margin: "Маржа",
    viewDetail: "Подробнее",
    viewAll: "Все",
    dataSituationTitle: "Ежедневный снимок данных",
    dataSituationSubtitle: "Мировой бенчмарк · Арбитраж · Внутренние объявления",
    viewDetailFull: "Открыть дашборд",
    benchmarkIndex: "Мировой бенчмарк (выборка)",
    domesticPending: "Сбор внутренних объявлений: развертывание, данные появятся после запуска ECS",
    statBenchmark: "Бенчмарк",
    statArbitrage: "Арбитраж",
    statDomestic: "Внутр. объявл.",
    statSample: "Выборка",
  },
  // ── 以下 5 个语种为 `.com` 国际站补齐：此前缺失，es/pt/fr/ar/hi 访客在首页会看到
  //    整块中文（`|| LABELS.zh` 兜底），等同于「这站不是给我看的」。 ──
  es: {
    title: "Reporte diario de arbitraje transfronterizo",
    subtitle: "Oportunidades diarias de arbitraje en maquinaria agrícola global",
    topOpportunities: "TOP3 de oportunidades de hoy",
    marketIntel: "Inteligencia de mercado",
    industryNews: "Noticias del sector",
    price: "Precio ofertado",
    profit: "Margen bruto",
    margin: "Margen %",
    viewDetail: "Ver detalles",
    viewAll: "Ver todo",
    dataSituationTitle: "Panorama diario de datos",
    dataSituationSubtitle: "Índice de referencia global · Arbitraje transfronterizo · Anuncios del mercado interno",
    viewDetailFull: "Ver panel completo",
    benchmarkIndex: "Índice de referencia global (muestra)",
    domesticPending: "Recolección de vendedores nacionales: tarea en despliegue; los datos se cargarán automáticamente cuando el sistema ECS esté operativo",
    statBenchmark: "Referencia",
    statArbitrage: "Arbitraje",
    statDomestic: "Anuncios internos",
    statSample: "Muestras válidas",
  },
  pt: {
    title: "Relatório diário de arbitragem transfronteiriça",
    subtitle: "Oportunidades diárias de arbitragem em máquinas agrícolas globais",
    topOpportunities: "TOP3 oportunidades de hoje",
    marketIntel: "Inteligência de mercado",
    industryNews: "Notícias do setor",
    price: "Preço ofertado",
    profit: "Margem bruta",
    margin: "Margem %",
    viewDetail: "Ver detalhes",
    viewAll: "Ver tudo",
    dataSituationTitle: "Panorama diário de dados",
    dataSituationSubtitle: "Índice de referência global · Arbitragem transfronteiriça · Anúncios do mercado interno",
    viewDetailFull: "Ver painel completo",
    benchmarkIndex: "Índice de referência global (amostra)",
    domesticPending: "Coleta de vendedores nacionais: tarefa em implantação; os dados serão carregados automaticamente quando o sistema ECS estiver operacional",
    statBenchmark: "Referência",
    statArbitrage: "Arbitragem",
    statDomestic: "Anúncios internos",
    statSample: "Amostras válidas",
  },
  // fr 注意：一律使用排版撇号 ’（U+2019），禁用 ASCII 半角单引号 '（单测会校验）。
  fr: {
    title: "Rapport quotidien d’arbitrage transfrontalier",
    subtitle: "Opportunités quotidiennes d’écart de prix sur les machines agricoles",
    topOpportunities: "TOP3 des opportunités du jour",
    marketIntel: "Veille marché",
    industryNews: "Actualités du secteur",
    price: "Prix proposé",
    profit: "Marge brute",
    margin: "Marge %",
    viewDetail: "Voir le détail",
    viewAll: "Tout voir",
    dataSituationTitle: "Panorama quotidien des données",
    dataSituationSubtitle: "Indice de référence mondial · Arbitrage transfrontalier · Annonces du marché intérieur",
    viewDetailFull: "Voir le tableau de bord",
    benchmarkIndex: "Indice de référence mondial (échantillon)",
    domesticPending: "Collecte des vendeurs nationaux : déploiement en cours, les données seront intégrées automatiquement après la mise en service du système ECS",
    statBenchmark: "Référence",
    statArbitrage: "Arbitrage",
    statDomestic: "Annonces internes",
    statSample: "Échantillons valides",
  },
  // ar 注意：纯文案，不带 dir 属性、不带 RTL 方向控制符（由全局 <html dir> 统一处理）。
  ar: {
    title: "تقرير المراجحة اليومي عبر الحدود",
    subtitle: "فرص يومية لفروق أسعار الآلات الزراعية عالميًا",
    topOpportunities: "أفضل 3 فرص اليوم",
    marketIntel: "معلومات السوق",
    industryNews: "أخبار القطاع",
    price: "السعر المعروض",
    profit: "الهامش الإجمالي",
    margin: "نسبة الهامش",
    viewDetail: "عرض التفاصيل",
    viewAll: "عرض الكل",
    dataSituationTitle: "مؤشر البيانات اليومي",
    dataSituationSubtitle: "السعر المرجعي العالمي · المراجحة عبر الحدود · عروض البائعين المحليين",
    viewDetailFull: "عرض لوحة المعلومات الكاملة",
    benchmarkIndex: "السعر المرجعي العالمي (عينة)",
    domesticPending: "جمع بيانات البائعين المحليين: المهمة قيد النشر، وستُستورد البيانات تلقائيًا بعد تشغيل نظام ECS",
    statBenchmark: "السعر المرجعي",
    statArbitrage: "المراجحة",
    statDomestic: "عروض محلية",
    statSample: "العينات الصالحة",
  },
  hi: {
    title: "सीमा-पार आर्बिट्राज दैनिक रिपोर्ट",
    subtitle: "वैश्विक कृषि मशीनरी में कीमत अंतर के दैनिक अवसर",
    topOpportunities: "आज के टॉप 3 अवसर",
    marketIntel: "बाज़ार सूचना",
    industryNews: "उद्योग समाचार",
    price: "प्रस्तावित मूल्य",
    profit: "सकल मार्जिन",
    margin: "मार्जिन %",
    viewDetail: "विवरण देखें",
    viewAll: "सभी देखें",
    dataSituationTitle: "दैनिक डेटा स्थिति",
    dataSituationSubtitle: "वैश्विक संदर्भ मूल्य सूचकांक · सीमा-पार आर्बिट्राज · घरेलू विक्रेता लिस्टिंग",
    viewDetailFull: "पूरा डैशबोर्ड देखें",
    benchmarkIndex: "वैश्विक संदर्भ मूल्य सूचकांक (नमूना)",
    domesticPending: "घरेलू विक्रेता संग्रह: कार्य तैनाती में है, ECS चालू होने के बाद डेटा स्वतः जुड़ जाएगा",
    statBenchmark: "संदर्भ सूचकांक",
    statArbitrage: "आर्बिट्राज",
    statDomestic: "घरेलू लिस्टिंग",
    statSample: "वैध नमूने",
  },
};

const colorMap: Record<string, string> = {
  red: "bg-red-100 text-red-700 border-red-200",
  green: "bg-green-100 text-green-700 border-green-200",
  blue: "bg-blue-100 text-blue-700 border-blue-200",
  orange: "bg-orange-100 text-orange-700 border-orange-200",
};

interface DailyReportSectionProps {
  locale: string;
  initialArticles?: { slug: string; titleZh: string; titleEn: string | null; titleRu: string | null; category: string | null; publishedAt: Date | null }[];
}

interface ArticleItem {
  slug: string;
  title: string;
  date: string;
  category: string;
}

// 数据态势迷你统计卡（首页新增区块内用）
function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col rounded-lg border border-indigo-100 bg-white px-4 py-3">
      <span className="text-xs text-gray-400">{label}</span>
      <span className="text-lg font-bold text-indigo-700">{value}</span>
    </div>
  );
}

// 行业资讯 - 全部动态拉取最新3篇（固定文章在博客页面通过 isPinned 置顶）

export function DailyReportSection({ locale, initialArticles = [] }: DailyReportSectionProps) {
  // 未收录语种回落英语而非中文 —— `.com` 是国际站，中文外泄比英文兜底糟得多
  // （此前兜底为 `LABELS.zh`，导致 es/pt/fr/ar/hi 访客在首页看到整块中文）。
  const l = LABELS[locale] || LABELS.en;
  const data = getLocalizedData(locale);
  const intelUrl = `/${locale}/intelligence`;

  // 首页日报不再写死牌价：汇率占位符统一用 /api/exchange-rates 的缓存结果替换。
  const [fxRates, setFxRates] = useState<FxRates | null>(null);
  useEffect(() => {
    let alive = true;
    loadRates().then((rates) => { if (alive) setFxRates(rates); });
    return () => { alive = false; };
  }, []);
  const blogUrl = `/${locale}/blog`;

  const [liveIntel, setLiveIntel] = useState<{ icon: string; text: string }[] | null>(null);

  // 从 API 动态拉取 TOP3 套利机会
  const [liveTop3, setLiveTop3] = useState<{
    product: string;
    price: number;
    profit: string;
    margin: string;
    productId: string;
  }[] | null>(null);

  useEffect(() => {
    fetch(`/api/arbitrage/top-products?limit=3`)
      .then((r) => r.json())
      .then((d) => {
        if (d.success && d.data?.products?.length > 0) {
          const mapped = d.data.products.map((item: any) => ({
            product: `${item.brandName} ${item.productName}（${item.year}款）`,
            price: item.domesticPrice,
            profit: `${(item.estimatedProfit / 10000).toFixed(1)}万`,
            margin: `${((item.estimatedProfit / item.domesticPrice) * 100).toFixed(1)}%`,
            productId: item.productId,
          }));
          setLiveTop3(mapped);
        }
      })
      .catch(() => setLiveTop3(null));
  }, []);

  // 从 API 拉取市场情报前3条
  useEffect(() => {
    fetch(`/api/intelligence?locale=${locale}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.success && d.data?.length > 0) {
          const top3 = d.data.slice(0, 3).map((item: any) => ({
            icon: item.icon,
            text: item.text,
          }));
          setLiveIntel(top3);
        }
      })
      .catch(() => setLiveIntel(null));
  }, [locale]);

  const intelItems = liveIntel ?? data.marketIntel.map((m) => ({ icon: m.icon, text: m.text }));

  // 新增：从日报总览 API 读取「数据态势」板块（基准价/套利/国内采集）；失败或关闭则不渲染
  const [benchmarkSection, setBenchmarkSection] = useState<{
    available: boolean;
    enabled: boolean;
    summary?: {
      benchmarkCount: number;
      arbitrageCount: number;
      domesticCount: number;
      sampleTotal: number;
      freshCount: number;
    };
    benchmark?: Array<{ id: string; brand: string; brandNameZh?: string | null; model: string; priceCny?: number | null }>;
  } | null>(null);

  useEffect(() => {
    fetch(`/api/daily-reports`)
      .then((r) => r.json())
      .then((d) => {
        if (d.benchmark && d.benchmark.enabled) {
          setBenchmarkSection(d.benchmark);
        }
      })
      .catch(() => setBenchmarkSection(null));
  }, []);

  // 行业资讯 - 优先用 SSR 传入的 initialArticles，然后客户端 fetch 覆盖更新
  const buildArticleItems = (rawList: any[]) =>
    rawList.slice(0, 3).map((a: any) => ({
      slug: a.slug,
      title: locale === "zh"
        ? a.titleZh
        : locale === "ru"
          ? (a.titleRu || a.titleZh)
          : (a.titleEn || a.titleZh),
      date: a.publishedAt
        ? new Date(a.publishedAt).toLocaleDateString(
            locale === "zh" ? "zh-CN" : locale === "ru" ? "ru-RU" : "en-US",
            { month: "short", day: "numeric" }
          )
        : "",
      category: a.category || "",
    }));

  const [articles, setArticles] = useState<ArticleItem[]>(buildArticleItems(initialArticles));

  useEffect(() => {
    fetch(`/api/articles?status=published&limit=3&sort=latest`)
      .then((r) => r.json())
      .then((d) => {
        const allArticles = d.articles || [];
        if (allArticles.length > 0) {
          setArticles(buildArticleItems(allArticles));
        }
      })
      .catch(() => {
        // SSR 数据已存在，失败时保持已有数据，不降级到空数组
      });
  }, [locale]);

  const formatPrice = (price: number) => {
    return `\u00a5${Math.round(price / 10000)}\u4e07`;
  };

  const top3 = liveTop3 ?? data.topArbitrage.slice(0, 3);

  return (
    <section className="bg-gradient-to-br from-amber-50/30 via-white to-blue-50/30 py-12">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="mb-8 text-center">
          <h2 className="text-3xl font-extrabold tracking-tight text-gray-900 sm:text-4xl">{l.title}</h2>
          <p className="mt-3 text-base text-gray-500">{l.subtitle}</p>
        </div>

        {/* Highlights */}
        <div className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {data.highlights.map((h) => (
            <div
              key={h.label}
              className={`flex items-center gap-3 rounded-lg border px-4 py-3 text-sm font-medium ${colorMap[h.color] || colorMap.blue}`}
            >
              <span className="text-lg">{h.emoji}</span>
              <div>
                <div className="text-xs opacity-70">{h.label}</div>
                <div className="text-base font-bold">{resolveFxText(h.value, fxRates)}</div>
              </div>
            </div>
          ))}
        </div>

        {/* 三栏布局：TOP3套利 | 市场情报 | 行业资讯 — 行对齐 */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {/* ============ 左栏：TOP3 套利机会（三个等高卡片）============ */}
          <div className="flex flex-col rounded-xl border border-amber-200 bg-amber-50/40 p-5 shadow-sm">
            <h3 className="mb-4 flex items-center gap-2 text-base font-semibold text-gray-700">
              <TrendingUp className="h-5 w-5 text-amber-600" />
              {l.topOpportunities}
            </h3>
            <div className="grid flex-1 grid-rows-3 gap-3">
              {top3.map((item, idx) => (
                <Link
                  key={idx}
                  href={`/${locale}/products/${item.productId}`}
                  className="flex flex-col overflow-hidden rounded-lg border border-amber-300 bg-white p-3.5 transition-colors hover:border-amber-400 hover:bg-amber-50/50"
                >
                  <div className="mb-2 flex items-center gap-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-amber-500 text-xs font-bold text-white">
                      {idx + 1}
                    </span>
                    <span className="text-xs font-semibold text-amber-600">TOP {idx + 1}</span>
                  </div>
                  <div className="mb-2 text-sm font-semibold text-gray-900 line-clamp-1">{item.product}</div>
                  <div className="flex items-center gap-3 text-sm">
                    <div>
                      <span className="text-gray-400">{l.price}</span>
                      <span className="ml-1 font-bold text-gray-900">{formatPrice(item.price)}</span>
                    </div>
                    <div>
                      <span className="text-gray-400">{l.profit}</span>
                      <span className="ml-1 font-bold text-green-600">{"\u00a5"}{item.profit}</span>
                    </div>
                    <div>
                      <span className="text-gray-400">{l.margin}</span>
                      <span className="ml-1 font-bold text-red-600">{item.margin}</span>
                    </div>
                  </div>
                  <div className="mt-auto flex items-center justify-end gap-1 pt-2 text-xs font-medium text-amber-600">
                    {l.viewDetail}
                    <ArrowRight className="h-3 w-3" />
                  </div>
                </Link>
              ))}
            </div>
            <div className="mt-2 flex items-center justify-end">
              <Link
                href={`/${locale}/arbitrage-top`}
                className="text-xs font-medium text-amber-600 hover:text-amber-700 flex items-center gap-0.5"
              >
                {l.viewAll}
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
          </div>

          {/* ============ 中栏：市场情报速递 3条 ============ */}
          <div className="flex flex-col rounded-xl border border-blue-200 bg-blue-50/40 p-5 shadow-sm">
            <h3 className="mb-4 flex items-center gap-2 text-base font-semibold text-gray-700">
              <Globe className="h-5 w-5 text-blue-600" />
              {l.marketIntel}
            </h3>
            <div className="grid flex-1 grid-rows-3 gap-3">
              {intelItems.slice(0, 3).map((item, idx) => (
                <Link
                  key={idx}
                  href={intelUrl}
                  className="flex items-start gap-3 overflow-hidden rounded-lg border border-blue-100 bg-white p-3.5 transition-colors hover:border-blue-200 hover:bg-blue-50/50"
                >
                  <span className="text-lg flex-shrink-0 mt-0.5">{item.icon}</span>
                  <p className="text-sm text-gray-600 leading-relaxed line-clamp-3">{resolveFxText(item.text, fxRates)}</p>
                </Link>
              ))}
            </div>
            <div className="mt-2 flex items-center justify-end">
              <Link
                href={intelUrl}
                className="text-xs font-medium text-blue-600 hover:text-blue-700 flex items-center gap-0.5"
              >
                {l.viewAll}
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
          </div>

          {/* ============ 右栏：行业资讯 3条 ============ */}
          <div className="flex flex-col rounded-xl border border-green-200 bg-green-50/40 p-5 shadow-sm">
            <h3 className="mb-4 flex items-center gap-2 text-base font-semibold text-gray-700">
              <Newspaper className="h-5 w-5 text-green-600" />
              {l.industryNews}
            </h3>
            <div className="grid flex-1 grid-rows-3 gap-3">
              {articles.length > 0 ? (
                articles.slice(0, 3).map((article, idx) => (
                  <Link
                    key={idx}
                    href={`/${locale}/blog/${article.slug}`}
                    className="group block overflow-hidden rounded-lg border border-green-100 bg-white p-3.5 transition-colors hover:border-green-200 hover:bg-green-50/50"
                  >
                    <div className="mb-1.5 flex items-center gap-2">
                      <span className="text-xs text-gray-400 flex-shrink-0">{article.date}</span>
                      {article.category && (
                        <span className="rounded bg-green-50 px-2 py-0.5 text-[10px] text-green-600 flex-shrink-0">
                          {article.category}
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-gray-700 leading-snug line-clamp-2 group-hover:text-green-600">
                      {article.title}
                    </p>
                  </Link>
                ))
              ) : (
                <div className="flex items-center justify-center rounded-lg border border-green-100 bg-white/50">
                  <span className="text-sm text-gray-400">
                    {locale === "zh" ? "\u6682\u65e0\u6587\u7ae0" : locale === "ru" ? "\u041d\u0435\u0442 \u0441\u0442\u0430\u0442\u0435\u0439" : "No articles"}
                  </span>
                </div>
              )}
            </div>
            <div className="mt-2 flex items-center justify-end">
              <Link
                href={blogUrl}
                className="text-xs font-medium text-green-600 hover:text-green-700 flex items-center gap-0.5"
              >
                {l.viewAll}
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
          </div>
        </div>

        {/* ============ 新增区块：每日数据态势（纯追加，失败优雅降级为空）============ */}
        {benchmarkSection && benchmarkSection.available && (
          <div className="mt-10 rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50/50 to-white p-6 shadow-sm">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-6 w-6 text-indigo-600" />
                <h3 className="text-xl font-bold text-gray-900">{l.dataSituationTitle}</h3>
              </div>
              <Link
                href={`/${locale}/benchmark`}
                className="text-xs font-medium text-indigo-600 hover:text-indigo-700 flex items-center gap-0.5"
              >
                {l.viewDetailFull}
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
            <p className="mb-5 text-sm text-gray-500">{l.dataSituationSubtitle}</p>

            <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <StatCard label={l.statBenchmark} value={String(benchmarkSection.summary?.benchmarkCount ?? 0)} />
              <StatCard label={l.statArbitrage} value={String(benchmarkSection.summary?.arbitrageCount ?? 0)} />
              <StatCard label={l.statDomestic} value={String(benchmarkSection.summary?.domesticCount ?? 0)} />
              <StatCard label={l.statSample} value={String(benchmarkSection.summary?.sampleTotal ?? 0)} />
            </div>

            <div className="overflow-hidden rounded-lg border border-indigo-100">
              <div className="bg-indigo-50/60 px-4 py-2 text-xs font-semibold text-indigo-700">
                {l.benchmarkIndex}
              </div>
              <ul className="divide-y divide-indigo-50">
                {(benchmarkSection.benchmark || []).slice(0, 5).map((b) => (
                  <li key={b.id} className="flex items-center justify-between px-4 py-2 text-sm">
                    <span className="truncate text-gray-700">{b.brandNameZh || b.brand} {b.model}</span>
                    <span className="ml-3 flex-shrink-0 font-semibold text-gray-900">
                      ¥{Math.round(b.priceCny || 0).toLocaleString()}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            {benchmarkSection.summary?.domesticCount === 0 && (
              <p className="mt-3 text-xs text-gray-400">{l.domesticPending}</p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
