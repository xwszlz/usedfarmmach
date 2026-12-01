import { getRequestConfig } from "next-intl/server";
import { notFound } from "next/navigation";
// W1 PR-03：语种集合从真相源读取；PR-07：字典改走显式静态 map。
import { isSupportedLocale } from "./src/config/locales";
import { getMessagesForLocale } from "./src/lib/i18n/messages";
// additive-only：保留既有 `Locale` 导出，避免破坏 `import type { Locale } from "@/i18n"` 的 consumer。
export type { Locale } from "./src/config/locales";

export default getRequestConfig(async ({ locale }) => {
  if (!isSupportedLocale(locale)) notFound();

  return {
    locale,
    // PR-07：原 `await import(\`./messages/${locale}.json\`)` 会建 webpack context module，
    // 把整个 messages/ 目录打进每个站点产物；静态 map 让 .cn 只打包 zh/en 两路。
    messages: getMessagesForLocale(locale),
  };
});
