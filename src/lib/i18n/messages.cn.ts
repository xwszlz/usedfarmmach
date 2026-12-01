/**
 * W1 PR-07 — .cn 构建期替换目标（由 scripts/gen-message-map.mjs 生成，勿手改）
 *
 * next.config.js 在 SITE=cn 时用 NormalModuleReplacementPlugin 把
 * ./messages 模块替换成本文件，从模块图层面保证 .cn 产物只含 zh/en 两路字典。
 */
import type { AbstractIntlMessages } from "next-intl";
import zh from "../../../messages/zh.json";
import en from "../../../messages/en.json";

const MESSAGES: Record<string, AbstractIntlMessages> = {
  zh,
  en,
};

/** .cn 构建期注入；build-verify 断言此值 ≤ 2。 */
export const DICT_BUNDLE_COUNT = 2;

export function getMessagesForLocale(locale: string): AbstractIntlMessages {
  return MESSAGES[locale] ?? MESSAGES.zh;
}
