/**
 * W1 PR-07 — 静态字典映射（由 scripts/gen-message-map.mjs 生成，勿手改）
 *
 * 当前 messages/ 仅 11 语；W2-3 补齐 16 语后重跑 codegen 即生成 24 路。
 * 静态 import 是必须的：动态模板 import 会让 webpack 把整个 messages/ 目录
 * 打进每个站点的 chunk 图，.cn 因此夹带多余字典（.dockerignore 挡不住）。
 * 已由本 codegen 内建 en 打底 merge（含 auctionLive 等新命名空间），regen 会保留。
 */
import type { AbstractIntlMessages } from "next-intl";
import zh from "../../../messages/zh.json";
import en from "../../../messages/en.json";
import ru from "../../../messages/ru.json";
import es from "../../../messages/es.json";
import pt from "../../../messages/pt.json";
import fr from "../../../messages/fr.json";
import ar from "../../../messages/ar.json";
import hi from "../../../messages/hi.json";
import de from "../../../messages/de.json";
import pl from "../../../messages/pl.json";
import tr from "../../../messages/tr.json";

const MESSAGES: Record<string, AbstractIntlMessages> = {
  zh,
  en,
  ru,
  es,
  pt,
  fr,
  ar,
  hi,
  de,
  pl,
  tr,
};

/** 构建期注入；build-verify 读取此值做分站字典计数。 */
export const DICT_BUNDLE_COUNT = 11;

/**
 * 按 locale 取字典：本语字典缺键时以 en 打底回落（例如 9 语新增的 auctionLive 命名空间），
 * 既避免 createTranslator 露出原始键，也保持 zh/en 全量键由本语字典覆盖。
 * 整份字典缺失（W2-3 未到位的 13 语）仍回落 en，保证 24 语路由不会 500。
 */
export function getMessagesForLocale(locale: string): AbstractIntlMessages {
  const current = MESSAGES[locale];
  if (!current) return MESSAGES.en;
  return { ...MESSAGES.en, ...current };
}
