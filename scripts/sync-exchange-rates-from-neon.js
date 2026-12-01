/**
 * sync-exchange-rates-from-neon.js — .cn 汇率「数据入境」同步（方案 A，2026-12-01 老板拍板）
 *
 * 在 cn-scout 容器内由 cron 每日调用：
 *   30 10 * * * node /app/scripts/sync-exchange-rates-from-neon.js >> /var/log/price-sync.log 2>&1
 *
 * ── 为什么需要这个脚本（根因）
 * 2026-11-29 的合规改造给 .cn 的 `refreshAllRates()` 加了 fail-closed 闸门：拒绝一切境外
 * 汇率源（Frankfurter / exchangerate-api.com）。这是对的 —— .cn 不得出境取数。但
 * `cn-exchange-rate-sync.yml` 仍在每天调用 /api/cron/update-exchange-rates，于是每天
 * 稳定 502（`cn-build-disabled`），而库内汇率一路变旧。
 *
 * 后果不是"显示旧价"这么轻：`getAllRates()` 里 maxAgeHours=36，超过就整批回落
 * `UPDATE_STRATEGY.fallbackStrategy.staticRates`（快照基准 2026-10-09），于是
 * source 变成 static-fallback、isLive=false，而 lastUpdated 还被填成请求时刻 ——
 * 对外看起来"刚刚更新过"，实际是一个多月前的死值。报价折算因此偏差上到 2%。
 *
 * ── 方案 A：.com 抓，.cn 取
 * .com 在美国节点用 Vercel Cron（vercel.json "0 2 * * *" UTC）抓取落 Neon；
 * 本脚本在境内 ECS 把结果**读进来**写 cn-postgres。方向是「数据入境」，
 * 与 sync-prices-from-neon.js 完全同一条通道，不触碰"数据不出境"红线
 * （汇率是公开行情，本就不含任何用户数据）。
 *
 * ── 幂等
 * 唯一键是 (baseCurrency, targetCurrency, effectiveDate)。脚本沿用 Neon 的原始
 * effectiveDate / lastUpdated 写入，**绝不把时间改成 now()** —— 否则等于伪造新鲜度。
 * 同一份数据重复运行会撞唯一键，走 skipDuplicates 静默跳过。
 *
 * 环境变量（ECS 主机 /opt/cn/.env.cn 提供，scout 容器经 env_file 注入）：
 *   NEON_DATABASE_URL : Neon(.com) 只读连接串（必填，读源）
 *   DATABASE_URL_CN   : cn-postgres 连接串（写目标；缺省回退 DATABASE_URL）
 *
 * 退出码：0 正常（含"无可同步"）；1 配置缺失或致命错误（cron 会记录非零）。
 */

// 可选补丁：仅 .com fake-ip 环境有意义，容器内不存在则正常跳过
try {
  require("./lib/neon-connect").bootstrap();
} catch (_) {
  /* 无补丁环境：正常继续 */
}

const { PrismaClient } = require("@prisma/client");

const NEON_URL = process.env.NEON_DATABASE_URL;
if (!NEON_URL) {
  console.error("FATAL: NEON_DATABASE_URL 未设置（应在 /opt/cn/.env.cn 配置 Neon 只读串）");
  process.exit(1);
}
const CN_URL = process.env.DATABASE_URL_CN || process.env.DATABASE_URL;
if (!CN_URL) {
  console.error("FATAL: 写目标库未配置（需要 DATABASE_URL_CN 或 DATABASE_URL）");
  process.exit(1);
}

const neon = new PrismaClient({ datasources: { db: { url: NEON_URL } } }); // 读源
const cn = new PrismaClient({ datasources: { db: { url: CN_URL } } }); // 写目标

const stamp = () => new Date().toISOString().replace("T", " ").slice(0, 19);
const log = (...a) => console.log(`[${stamp()}]`, ...a);

async function main() {
  // ── 1. 从 Neon 取每个币种最新的一行（只取 CNY 基准，.cn 只用这个方向）
  const rows = await neon.exchangeRate.findMany({
    where: { baseCurrency: "CNY" },
    orderBy: { effectiveDate: "desc" },
    take: 2000,
  });
  if (!rows.length) {
    log("Neon 无 CNY 基准汇率数据，跳过（不写库）");
    return;
  }

  const latest = new Map();
  for (const r of rows) {
    if (!latest.has(r.targetCurrency)) latest.set(r.targetCurrency, r);
  }

  // ── 2. 读 .cn 现有 (币种 -> 最新 effectiveDate)，用于跳过不更新的行
  const cnRows = await cn.exchangeRate.findMany({
    where: { baseCurrency: "CNY" },
    orderBy: { effectiveDate: "desc" },
    take: 2000,
  });
  const cnLatest = new Map();
  for (const r of cnRows) {
    if (!cnLatest.has(r.targetCurrency)) cnLatest.set(r.targetCurrency, r);
  }

  // ── 3. 组装待插入行（只插「比 .cn 现有更新」的）
  const toInsert = [];
  let skippedSame = 0;
  let skippedOlder = 0;
  for (const [currency, src] of latest) {
    const cur = cnLatest.get(currency);
    if (!cur) {
      toInsert.push(src);
      continue;
    }
    const a = new Date(src.effectiveDate).getTime();
    const b = new Date(cur.effectiveDate).getTime();
    if (a === b) {
      skippedSame++;
      continue;
    }
    if (a < b) {
      skippedOlder++;
      continue;
    }
    toInsert.push(src);
  }

  // ── 4. 写库：沿用原始 id / effectiveDate / lastUpdated（绝不改写成 now）
  let inserted = 0;
  if (toInsert.length) {
    const res = await cn.exchangeRate.createMany({
      data: toInsert.map((r) => ({
        id: r.id,
        baseCurrency: r.baseCurrency,
        targetCurrency: r.targetCurrency,
        rate: r.rate,
        source: r.source,
        lastUpdated: r.lastUpdated,
        effectiveDate: r.effectiveDate,
      })),
      skipDuplicates: true,
    });
    inserted = res.count;
  }

  // ── 5. 汇总
  const newest = rows.reduce((m, r) =>
    new Date(r.effectiveDate) > new Date(m.effectiveDate) ? r : m
  , rows[0]);
  const ageH = ((Date.now() - new Date(newest.effectiveDate).getTime()) / 3600_000).toFixed(1);

  log(
    `Neon 币种 ${latest.size} 个 / .cn 已有 ${cnLatest.size} 个 | ` +
      `插入 ${inserted} | 跳过(同版 ${skippedSame} / 更旧 ${skippedOlder})`
  );
  log(`数据时刻 ${new Date(newest.effectiveDate).toISOString()}（距今 ${ageH} 小时）`);

  if (Number(ageH) > 36) {
    log(
      `⚠️ 源数据已超过 36 小时（maxAgeHours），.cn 会回落静态兜底。` +
        `请检查 .com 的 Vercel Cron（vercel.json "0 2 * * *"）是否在跑。`
    );
  } else {
    log("✅ 已落入新鲜区间，.cn 下次读取将命中 db-live");
  }
}

main()
  .catch((e) => {
    console.error("FATAL:", e && e.message ? e.message : e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await neon.$disconnect().catch(() => {});
    await cn.$disconnect().catch(() => {});
  });
