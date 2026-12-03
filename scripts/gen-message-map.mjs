#!/usr/bin/env node
/**
 * W1 PR-07 — 静态字典 map codegen
 *
 * 背景：i18n.ts 原用 `await import(\`./messages/${locale}.json\`)` 动态模板，
 * webpack 会建 context module，把整个 messages/ 目录打进每个站点的 chunk 图。
 * `.dockerignore` 挡不住已经进图的 JSON ⇒ .cn 产物里夹带 8 语字典。
 *
 * 本脚本生成显式静态 import map：
 *   - src/lib/i18n/messages.ts      通用版（当前 8 语；W2-3 补齐后重跑即 24 路）
 *   - src/lib/i18n/messages.cn.ts   .cn 构建期替换目标（锁 zh/en 两路）
 * 两个文件都是生成物，勿手改。
 *
 * 用法：
 *   node scripts/gen-message-map.mjs          # 生成/重写
 *   node scripts/gen-message-map.mjs --check  # 只校验，不一致 exit 1
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TRUTH_FILE = path.join(ROOT, "src/config/locales.ts");
const MESSAGES_DIR = path.join(ROOT, "messages");
const OUT_GENERIC = path.join(ROOT, "src/lib/i18n/messages.ts");
const OUT_CN = path.join(ROOT, "src/lib/i18n/messages.cn.ts");

/** 从真相源读 ALL_LOCALES 顺序，保证 map 顺序与站点语种集合一致。 */
function readLocalesFromTruth() {
  const src = fs.readFileSync(TRUTH_FILE, "utf8");
  const block = src.match(/export\s+const\s+ALL_LOCALES\s*=\s*\[([\s\S]*?)\]\s*as\s+const/);
  if (!block) {
    throw new Error(`[gen-message-map] 无法在 ${TRUTH_FILE} 找到 ALL_LOCALES`);
  }
  const locales = [...block[1].matchAll(/"([a-z]{2})"/g)].map((m) => m[1]);
  if (locales.length !== 24) {
    throw new Error(`[gen-message-map] ALL_LOCALES 应 24 语，实际 ${locales.length}`);
  }
  return locales;
}

function existingLocales(allLocales) {
  const present = new Set(
    fs.readdirSync(MESSAGES_DIR).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5))
  );
  const picked = allLocales.filter((l) => present.has(l));
  const missing = allLocales.filter((l) => !present.has(l));
  if (!picked.includes("en") || !picked.includes("zh")) {
    throw new Error("[gen-message-map] messages/ 至少要有 zh.json 与 en.json");
  }
  return { picked, missing };
}

function renderGeneric(locales) {
  const imports = locales.map((l) => `import ${l} from "../../../messages/${l}.json";`).join("\n");
  const entries = locales.map((l) => `  ${l},`).join("\n");
  return `/**
 * W1 PR-07 — 静态字典映射（由 scripts/gen-message-map.mjs 生成，勿手改）
 *
 * 当前 messages/ 仅 ${locales.length} 语；W2-3 补齐 16 语后重跑 codegen 即生成 24 路。
 * 静态 import 是必须的：动态模板 import 会让 webpack 把整个 messages/ 目录
 * 打进每个站点的 chunk 图，.cn 因此夹带多余字典（.dockerignore 挡不住）。
 * 已由本 codegen 内建 en 打底 merge（含 auctionLive 等新命名空间），regen 会保留。
 */
import type { AbstractIntlMessages } from "next-intl";
${imports}

const MESSAGES: Record<string, AbstractIntlMessages> = {
${entries}
};

/** 构建期注入；build-verify 读取此值做分站字典计数。 */
export const DICT_BUNDLE_COUNT = ${locales.length};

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
`;
}

function renderCn() {
  return `/**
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
`;
}

function main() {
  const checkOnly = process.argv.includes("--check");
  const all = readLocalesFromTruth();
  const { picked, missing } = existingLocales(all);
  const outputs = [
    [OUT_GENERIC, renderGeneric(picked)],
    [OUT_CN, renderCn()],
  ];

  let bad = false;
  for (const [file, content] of outputs) {
    const current = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
    if (checkOnly) {
      if (current !== content) {
        console.error(`[gen-message-map] FAIL: ${path.relative(ROOT, file)} 与生成结果不一致`);
        bad = true;
      }
    } else if (current !== content) {
      fs.writeFileSync(file, content, "utf8");
      console.log(`UPDATED: ${path.relative(ROOT, file)}`);
    } else {
      console.log(`UNCHANGED: ${path.relative(ROOT, file)}`);
    }
  }
  if (missing.length) {
    console.log(`NOTE: ${missing.length} 语字典尚未到位（W2-3 补齐）: ${missing.join(",")}`);
  }
  if (checkOnly && bad) {
    console.error("  修复：node scripts/gen-message-map.mjs");
    process.exit(1);
  }
}

main();
