/**
 * 产品详情页 meta description 生成（DB GEO 描述 → SERP 摘要）。
 *
 * 背景（2026-12-06）：
 * - 产品页 generateMetadata 里的 descMap 是写死的模板话术（"AI valuation, cross-border..."），
 *   与刚回填进 DB 的 8 语 GEO 描述完全无关，搜索结果摘要浪费了这批真实内容。
 * - DB 描述按 GEO 口径写成 80-160 词，英文平均 246 字符 / 最长 456，中文平均 87 / 最长 324，
 *   直接塞进 meta 会被 SERP 在 ~160 字符处硬截断，关键词看不到。
 *
 * 策略（增量扩展，不覆盖已有逻辑）：
 * 1. 优先取对应语种的 DB 描述；空 / 过短 / 明显脏数据（英文字段塞中文）时回退调用方传入的模板。
 * 2. 清洗：去换行与多余空白 → 去 markdown 星号 → 折叠空白。
 * 3. 按语言边界智能截断到 ≤ maxChars（默认 160 字符，按 Unicode 码点计，CJK 不吃亏）：
 *    优先句末标点（. ! ? 。 ！ ？），其次分号/逗号，最后空格；都不满足才硬截。
 * 4. 保持品牌/型号等实体原样，不改写法、不翻译、不编造。
 */
import type { Locale } from "@/lib/seo-metadata";

/** Product 表 8 语描述字段的形状（调用方只需传 select 出来的子集）。 */
export type ProductDescriptions = Partial<Record<Locale, string | null>>;

const DESC_KEYS: Record<string, Locale> = {
  zh: "zh",
  en: "en",
  ru: "ru",
  es: "es",
  pt: "pt",
  ar: "ar",
  fr: "fr",
  hi: "hi",
};

/** 句末标点：在这些位置截断，读起来是完整一句话。 */
const SENTENCE_END = /[.!?。！？]/;
/** 次级断点：分号、逗号、破折号、冒号。 */
const SOFT_BREAK = /[;；,，—:：]/;
/** CJK 字符（用于识别"英文字段塞中文"的历史脏数据）。 */
const CJK = /[\u4e00-\u9fff]/;
const CJK_COUNT = /[\u4e00-\u9fff]/g;

/** Unicode 码点长度（中文/emoji/阿拉伯字母按 1 计，避免 UTF-16 双字节误判）。 */
function cpLength(s: string): number {
  return [...s].length;
}

function sliceByCodePoints(s: string, end: number): string {
  return [...s].slice(0, end).join("");
}

/**
 * 清洗 DB 描述：去 HTML 标签 / markdown 星号 / 换行，折叠空白。
 * 不改动文字内容本身（品牌名、型号、数字一律保留）。
 */
export function cleanDbDescription(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .replace(/<[^>]*>/g, "") // 防御：万一有 HTML 标签
    .replace(/\*\*|__|`/g, "") // markdown 强调符
    .replace(/\s+/g, " ") // 含 \r\n\t 全部折叠为单个空格
    .trim();
}

/**
 * 判断一段描述是否可作为 meta 使用。
 * - 太短（< 40 码点）：多为历史脏数据（如英文字段里塞 "配克拉斯"），不可用。
 * - 非中文语种若 CJK 占比 > 50%：英文字段塞中文的脏数据，不可用。
 */
function isUsable(desc: string, locale: string): boolean {
  if (!desc || cpLength(desc) < 40) return false;
  if (locale === "zh") return true;
  const cjk = (desc.match(CJK_COUNT) || []).length;
  return cjk / cpLength(desc) <= 0.5;
}

/**
 * 在 maxChars 内找最佳截断点。返回截断点（码点下标），保证是完整语义边界。
 */
function findBreakPoint(s: string, maxChars: number): number {
  const chars = [...s];
  if (chars.length <= maxChars) return chars.length;

  const window = chars.slice(0, maxChars);
  // 1) 句末标点：取窗口内最后一个，且位置不能太靠前（避免只截出三五个词）。
  let sentenceEnd = -1;
  for (let i = window.length - 1; i >= 0; i--) {
    if (SENTENCE_END.test(window[i])) {
      sentenceEnd = i + 1; // 含标点
      break;
    }
  }
  if (sentenceEnd >= Math.floor(maxChars * 0.45)) return sentenceEnd;

  // 2) 次级断点：分号 / 逗号。
  let softBreak = -1;
  for (let i = window.length - 1; i >= 0; i--) {
    if (SOFT_BREAK.test(window[i])) {
      softBreak = i + 1;
      break;
    }
  }
  if (softBreak >= Math.floor(maxChars * 0.6)) return softBreak;

  // 3) 空格（拉丁语系按词截断）。
  let space = -1;
  for (let i = window.length - 1; i >= 0; i--) {
    if (window[i] === " ") {
      space = i;
      break;
    }
  }
  if (space >= Math.floor(maxChars * 0.6)) return space;

  // 4) 硬截断（中文长句无标点时）。
  return maxChars;
}

/**
 * 生成产品 meta description。
 *
 * @param descriptions 从 DB select 出来的 8 语描述（可只传部分字段）
 * @param locale 当前语种
 * @param fallback 原模板话术（DB 描述不可用时兜底）
 * @param maxChars 字符上限，默认 160
 */
export function buildProductMetaDescription(
  descriptions: ProductDescriptions,
  locale: string,
  fallback: string,
  maxChars = 160
): string {
  const key = DESC_KEYS[locale];
  const raw = key ? descriptions[key] : null;
  const cleaned = cleanDbDescription(raw);

  if (!isUsable(cleaned, locale)) return fallback;
  if (cpLength(cleaned) <= maxChars) return cleaned;

  const cut = findBreakPoint(cleaned, maxChars);
  const truncated = sliceByCodePoints(cleaned, cut).trim();
  // 硬截（非句末）时补省略号，提示搜索用户还有更多内容。
  const endedWithSentence = SENTENCE_END.test(truncated.slice(-1));
  const final = endedWithSentence || cpLength(truncated) + 1 > maxChars
    ? truncated
    : `${truncated}…`;
  return final;
}
