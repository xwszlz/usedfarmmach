import { getRequestConfig } from "next-intl/server";
import { notFound } from "next/navigation";
// PR-03：语种集合改从真相源读取；:12 的字典动态 import 保持原样，属 PR-07。
import { isSupportedLocale } from "./src/config/locales";
// additive-only：保留既有 `Locale` 导出，避免破坏 `import type { Locale } from "@/i18n"` 的 consumer。
export type { Locale } from "./src/config/locales";

export default getRequestConfig(async ({ locale }) => {
  if (!isSupportedLocale(locale)) notFound();

  return {
    locale,
    messages: (await import(`./messages/${locale}.json`)).default,
  };
});
