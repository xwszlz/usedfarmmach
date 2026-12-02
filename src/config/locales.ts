/**
 * 语种真相源（PR-03 · W1 基础设施周）
 * ================================================================
 * 全站唯一「支持哪些语种」的定义处。任何模块要枚举 / 校验语种，
 * 一律 import 本文件，禁止再内联 ["zh","en",...] 字面量。
 *
 * 口径来源：
 *  - .com 24 语：老板 C1–C20 裁决，顺序不可改（见 ALL_LOCALES）。
 *  - .cn  2 语：zh + en，锁定，零新增（见 CN_LOCALES）。
 *
 * 本 PR 边界：只做「定义 + 让 config 引用」。
 *  - 不碰 i18n.ts:12 的字典动态 import（PR-07）。
 *  - 不碰 middleware / layout（PR-04）、API route（PR-05）、门禁脚本（PR-06）。
 *  - messages/*.json 一律不碰（不重序列化，8 语往返全 DIFF）。
 */
import { z } from "zod";
// 仅类型依赖：编译后擦除，站点侧又反向 import 本文件，靠 import type 杜绝运行时循环依赖。
import type { SiteVariant } from "./site";

/**
 * .com 国际站 24 语（C1–C20 老板裁决）。
 * 顺序即规范顺序：后续新增语种只能追加到末尾，不得插队 / 重排。
 */
export const ALL_LOCALES = [
  "zh", "en", "ru", "es", "pt", "fr", "ar", "hi",
  "de", "pl", "cs", "ro", "hu", "bg", "el", "uk",
  "tr", "fa", "vi", "th", "id", "ms", "he", "sw",
] as const;

/** .cn 站锁定 2 语（zh + en），零新增；与 C1–C20 的 24 语扩展无关。 */
export const CN_LOCALES = ["zh", "en"] as const;

/**
 * RTL 语种（V1.0 核心页镜像布局口径）。
 * - ar 为字典完整语种；fa / he 目前走 en 兜底（骨架口径），但布局方向仍按 RTL 处理。
 */
export const RTL_LOCALES = ["ar", "fa", "he"] as const;

/** 是否 RTL 语种；供 layout dir 与各组件统一判定，避免零散 `locale === "ar"`。 */
export function isRtlLocale(x: string): boolean {
  return (RTL_LOCALES as readonly string[]).includes(x);
}

/** .com 站点语种 = 全量 24 语（语义化别名）。 */
export const COM_LOCALES = ALL_LOCALES;

/** 兼容旧代码 "SUPPORTED_LOCALES" 叫法：同样指向 .com 全量 24 语。 */
export const SUPPORTED_LOCALES = ALL_LOCALES;

export type Locale = (typeof ALL_LOCALES)[number];   // 24 语联合类型
export type CnLocale = (typeof CN_LOCALES)[number];  // "zh" | "en"

/** 站点 → 默认语种（沿用 site.ts 既有口径：com=en / cn=zh）。 */
export const DEFAULT_LOCALE_BY_SITE: Record<SiteVariant, Locale> = {
  com: "en",
  cn: "zh",
};

/** 取某站点的完整语种列表；返回 readonly，调用方需要可变数组时自行 [...x]。 */
export function getLocales(site: SiteVariant): readonly Locale[] {
  return site === "cn" ? CN_LOCALES : COM_LOCALES;
}

/** 是否为 .cn 的 2 语之一。 */
export function isCnLocale(x: string): x is CnLocale {
  return (CN_LOCALES as readonly string[]).includes(x);
}

/** 是否为全站受支持语种（24 语之一）；供 i18n.ts 的 notFound() 守卫与 API 入参复用。 */
export function isSupportedLocale(x: unknown): x is Locale {
  return typeof x === "string" && (ALL_LOCALES as readonly string[]).includes(x);
}

/** zod 校验器：PR-05 直接复用（如 localeSchema.parse(req.params.locale)），勿再手写 8 语 enum。 */
export const localeSchema = z.enum(ALL_LOCALES);
