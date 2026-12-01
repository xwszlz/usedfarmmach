#!/usr/bin/env node
/**
 * W1 PR-04 — middleware matcher codegen
 *
 * Next.js 14 的 `export const config.matcher` 必须能在 SWC 静态分析阶段求值为字面量，
 * 不能 `import { getLocales }` 后拼正则（运行时拼接会被 Next 忽略/报错）。
 * 但 matcher 里的语种枚举又必须和真相源 `src/config/locales.ts` 一致，否则扩语后
 * `/de/...` 根本不进 middleware，layout 的 24 语路由形同虚设。
 *
 * 解法：本脚本从真相源解析 ALL_LOCALES，把 src/middleware.ts 中
 * `<locale-matcher-generated>` 标记段重写为静态字面量。CI 用 `--check` 校验不漂移
 * （PR-06 parity 门禁会复用这个检查）。
 *
 * 用法：
 *   node scripts/gen-middleware-matcher.mjs          # 生成/重写标记段
 *   node scripts/gen-middleware-matcher.mjs --check  # 只校验，不一致 exit 1
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TRUTH_FILE = path.join(ROOT, "src/config/locales.ts");
const MIDDLEWARE_FILE = path.join(ROOT, "src/middleware.ts");
const START = "  // <locale-matcher-generated>";
const END = "  // </locale-matcher-generated>";

function readLocalesFromTruth() {
  const src = fs.readFileSync(TRUTH_FILE, "utf8");
  const block = src.match(/export\s+const\s+ALL_LOCALES\s*=\s*\[([\s\S]*?)\]\s*as\s+const/);
  if (!block) {
    throw new Error(`[gen-middleware-matcher] 无法在 ${TRUTH_FILE} 找到 ALL_LOCALES 定义`);
  }
  const locales = [...block[1].matchAll(/"([a-z]{2})"/g)].map((m) => m[1]);
  if (locales.length !== 24) {
    throw new Error(
      `[gen-middleware-matcher] ALL_LOCALES 应有 24 语，实际解析到 ${locales.length}: ${locales.join(",")}`
    );
  }
  return locales;
}

function main() {
  const checkOnly = process.argv.includes("--check");
  const locales = readLocalesFromTruth();
  const content = fs.readFileSync(MIDDLEWARE_FILE, "utf8");
  const startIdx = content.indexOf(START);
  const endIdx = content.indexOf(END);
  if (startIdx < 0 || endIdx < 0 || endIdx < startIdx) {
    throw new Error(
      `[gen-middleware-matcher] ${MIDDLEWARE_FILE} 缺少完整的 ${START} / ${END} 标记段`
    );
  }

  // ⚠️ 必须沿用目标文件的行尾风格：middleware.ts 在 main 上是 CRLF，
  // 若这里写死 \n，--check 会把「内容相同但行尾不同」误判成漂移（实测踩过）。
  const eol = content.includes("\r\n") ? "\r\n" : "\n";
  const generated =
    START + eol +
    `  matcher: ["/", "/(${locales.join("|")})/:path*", "/api/:path*"],` + eol +
    END;
  const next = content.slice(0, startIdx) + generated + content.slice(endIdx + END.length);

  if (checkOnly) {
    if (next !== content) {
      console.error(
        "[gen-middleware-matcher] FAIL: matcher 与真相源 ALL_LOCALES 不一致。\n" +
          "  修复：node scripts/gen-middleware-matcher.mjs"
      );
      process.exit(1);
    }
    console.log(`OK: matcher 与真相源一致（${locales.length} 语）`);
    return;
  }

  if (next !== content) {
    fs.writeFileSync(MIDDLEWARE_FILE, next, "utf8");
    console.log(`UPDATED: src/middleware.ts matcher → ${locales.length} 语`);
  } else {
    console.log(`UNCHANGED: matcher 已是最新（${locales.length} 语）`);
  }
}

main();
