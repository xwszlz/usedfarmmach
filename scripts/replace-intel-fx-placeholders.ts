/**
 * 把周报快照 detailedContent 里写死的汇率换成统一数据源占位符（幂等）。
 *
 * 默认 dry-run；确认无误后再加 --apply。严禁按日期批量 UPDATE：
 * 必须显式传一个或多个 --id，只更新命中的行。
 *
 * 用法：
 *   SITE=cn DATABASE_URL_CN=... npx tsx scripts/replace-intel-fx-placeholders.ts \
 *     --id cmx4vdk22004lrffqga65hdr8 [--id ...] [--apply]
 *
 * 连接串只从环境变量读取：SITE=cn 用 DATABASE_URL_CN，否则用 DATABASE_URL。
 * 本地调试时会自动读取 .env.cn / .env，不硬编码任何连接串。
 */
import { config } from "dotenv";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { PrismaClient } from "@prisma/client";

const forcedSite = process.env.SITE;
const envFile = forcedSite && forcedSite.toLowerCase() === "cn" ? ".env.cn" : ".env";
const envPath = resolve(process.cwd(), envFile);
if (existsSync(envPath)) config({ path: envPath });

const site = (process.env.SITE ?? "cn").toLowerCase();
const databaseUrl = site === "cn" ? process.env.DATABASE_URL_CN : process.env.DATABASE_URL;

if (!databaseUrl) {
  const name = site === "cn" ? "DATABASE_URL_CN" : "DATABASE_URL";
  console.error(`缺少环境变量 ${name}，拒绝运行（不硬编码连接串）。`);
  process.exit(1);
}

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const ids: string[] = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--id" && args[i + 1] && !args[i + 1].startsWith("--")) {
    ids.push(args[i + 1]);
    i++;
  }
}
if (ids.length === 0) {
  console.error("必须至少传一个 --id，按 id 精确更新；本脚本不支持按日期批量更新。");
  process.exit(1);
}

const FROZEN =
  "EUR/CNY 7.91 / USD/CNY 7.25 / GBP/CNY 9.2 / EUR/RUB 无数据（11.29 真实抓取）";
const PLACEHOLDERS =
  "EUR/CNY {{EUR/CNY}} / USD/CNY {{USD/CNY}} / GBP/CNY {{GBP/CNY}} / EUR/RUB {{EUR/RUB}}（{{RATE_DATE}} 真实抓取）";
const FIELDS = ["detailedContent", "detailedContentEn", "detailedContentRu"] as const;

function snippet(text: string | null, needle: string): string {
  if (!text) return "<null>";
  const idx = text.indexOf(needle);
  const at = idx >= 0 ? idx : 0;
  const start = Math.max(0, at - 40);
  const end = Math.min(text.length, (idx >= 0 ? idx + needle.length : at) + 100);
  return text.slice(start, end).replace(/\n/g, "↵");
}

async function main() {
  const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  try {
    console.log(`[replace-intel-fx-placeholders] 模式：${apply ? "APPLY" : "DRY-RUN"}`);
    console.log(`[replace-intel-fx-placeholders] 目标 id：${ids.join(", ")}`);

    const rows = await prisma.marketIntel.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        detailedContent: true,
        detailedContentEn: true,
        detailedContentRu: true,
      },
    });

    const found = new Set(rows.map((r) => r.id));
    for (const id of ids) {
      if (!found.has(id)) console.warn(`[未找到] id=${id}`);
    }

    let pendingRows = 0;
    let appliedRows = 0;
    for (const row of rows) {
      const data: Partial<Record<(typeof FIELDS)[number], string>> = {};
      for (const field of FIELDS) {
        const before = row[field];
        if (!before || !before.includes(FROZEN)) continue;
        const after = before.split(FROZEN).join(PLACEHOLDERS);
        data[field] = after;
        console.log(`\n[${row.id}] ${field}`);
        console.log(`  before: …${snippet(before, FROZEN)}…`);
        console.log(`  after : …${snippet(after, PLACEHOLDERS)}…`);
      }

      if (Object.keys(data).length === 0) {
        console.log(`\n[${row.id}] 无需替换（已占位或无匹配正文）`);
        continue;
      }

      pendingRows++;
      if (apply) {
        await prisma.marketIntel.update({ where: { id: row.id }, data });
        appliedRows++;
        console.log(`[${row.id}] 已更新 ${Object.keys(data).join(", ")}`);
      } else {
        console.log(`[${row.id}] dry-run：未写库，将替换 ${Object.keys(data).join(", ")}`);
      }
    }

    console.log(
      `\n汇总：命中 ${rows.length} 行，将替换 ${pendingRows} 行，` +
        (apply ? `已写库 ${appliedRows} 行` : "dry-run 未写库")
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
