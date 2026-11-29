/**
 * rebuild-product-parts-pairs.js — 为「失效配对」整机重建真实有图配件配对
 *
 * 背景（2026-11-29 实测根因）：
 *   resolveScope() 只要 machinePart 有配对就锁定 machine 路径并屏蔽品牌/通用件兜底；
 *   部分整机的配对却全部指向 2026-10-22 有意下架的无图占位件（isActive=false），
 *   随后被 4 处 isActive:true 过滤 ⇒ 页面显示 0，且挡住了本可命中的兜底。
 *   实测 .com 130 台 active 中 38 台中招，全是冷门品牌（配件库无同品牌真件）。
 *
 * 修复策略（additive）：
 *   不动 / 不删任何已有配对，不激活已下架的垃圾件，不改 Part 表；
 *   仅给这 38 台追加「真实有图的通用消耗件」配对（matchType='generic'），
 *   rank 从该机现有最大 rank+1 续排，使 machine 路径返回有效件。
 *
 * 幂等：按 (machineId, partId) 去重——已存在则跳过（可重复运行）。
 * 安全：默认 DRY-RUN，加 --apply 才写；每站各自执行（.com 本机 / .cn 容器），不跨境传数据。
 *
 * 用法：
 *   预览：node scripts/rebuild-product-parts-pairs.js
 *   写入：node scripts/rebuild-product-parts-pairs.js --apply
 *
 * 环境变量：DATABASE_URL（指向要修的库；.com 本机 .env / .cn 容器注入 DATABASE_URL_CN）
 */

const { PrismaClient } = require("@prisma/client");

const apply = process.argv.includes("--apply");
const DB_URL = process.env.DATABASE_URL;
if (!DB_URL) { console.error("FATAL: DATABASE_URL 未设置"); process.exit(1); }
const p = new PrismaClient({ datasources: { db: { url: DB_URL } } });

// 真实有图的通用消耗件白名单（按 id 固定，避免依赖名称模糊匹配）
// 口径：只含三滤 / 通用球轴承 / 油封 / O型圈 / 三角带 / 空调滤芯；
// 排除带「滚筒/捡拾/脱粒/切碎/割台」等专属部件名的件（冷门品牌适配性不可确认）。
const CONSUMABLE_IDS = [
  "cmrbi4ogr00d1sreeq35i5nyd", // Donaldson 机油滤芯 ¥120
  "cmrbi4opi00d9sreezb7s8alz", // Donaldson 空气滤芯总成 ¥350
  "cmrbi4ow600dfsreeum7cbklj", // Bosch 燃油滤芯 ¥180
  "cmrbi4p9j00drsreefufufeyh", // Mann 空调滤芯 ¥95
  "cmrbi4pmr00e3sree4demw1is", // SKF 深沟球轴承 6206 ¥45
  "cmrbi4pvo00ebsreem5xyjssx", // SKF 圆锥滚子轴承 32208 ¥120
  "cmrbi4q8z00ensreeri9b7cwm", // SKF 油封 TC 50x72x10 ¥28
  "cmrbi4qfn00etsree8xfzgls6", // SKF O型圈密封套件 ¥180
  "cmrbi4kmz009psreekja0cw3v", // Gates 三角带 B型 ¥85
  "cmrbi4heo006zsreerg27cz52", // SKF 液压油封套件 ¥350
  "cmrd13mgx00kp13z6wn78db48", // Donaldson 空气滤芯 ¥520
  "cmrbi4m4400b1sreeg3u74kz0", // SKF 前轮毂轴承套件 ¥580
];

async function main() {
  console.log(`[rebuild-pairs] ${apply ? "APPLY（写入）" : "DRY-RUN（只读预览）"}`);

  // 1) 校验白名单件在库里确实 active + 有图
  const parts = await p.part.findMany({
    where: { id: { in: CONSUMABLE_IDS } },
    select: { id:true, brand:true, nameZh:true, isActive:true, images:true },
  });
  const validIds = parts.filter(x => x.isActive && x.images && x.images.length > 0).map(x => x.id);
  console.log(`[消耗件白名单] ${CONSUMABLE_IDS.length} 个，其中 active+有图 ${validIds.length} 个`);
  if (validIds.length < 8) { console.error("FATAL: 有效消耗件不足 8 个，中止"); process.exit(1); }
  parts.forEach(x => console.log(`  ${x.isActive && x.images.length ? "OK" : "BAD"} ${x.brand} ${x.nameZh}`));

  // 2) 找出需要重建的整机：有 machinePart 配对，但配对指向的 part 全 inactive/不存在
  const activeProducts = await p.product.findMany({ where:{status:"active"}, select:{id:true,modelName:true} });
  const targets = [];
  for (const prod of activeProducts) {
    const pairs = await p.machinePart.findMany({
      where: { machineId: prod.id },
      select: { partId:true, partSource:true, rank:true },
    });
    if (pairs.length === 0) continue; // 无配对走兜底，不在修复范围
    // 计算当前可见件数（复刻 isActive 过滤）
    const partIds = pairs.filter(x=>x.partSource==="Part").map(x=>x.partId);
    const legacyIds = pairs.filter(x=>x.partSource!=="Part").map(x=>x.partId);
    let visible = 0;
    if (partIds.length) visible += await p.part.count({where:{isActive:true,id:{in:partIds}}});
    if (legacyIds.length) visible += await p.partLegacy.count({where:{isActive:true,id:{in:legacyIds}}});
    if (visible === 0) {
      const maxRank = pairs.reduce((m,x)=>Math.max(m,x.rank||0),0);
      targets.push({ id:prod.id, model:prod.modelName, pairs:pairs.length, maxRank });
    }
  }
  console.log(`[需重建整机] ${targets.length} 台（有配对但可见=0）`);

  // 3) 追加配对（幂等）
  let created = 0, skipped = 0, errors = 0, pairsCreated = 0;
  for (const t of targets) {
    try {
      const existing = await p.machinePart.findMany({
        where: { machineId: t.id, partId: { in: validIds } },
        select: { partId:true },
      });
      const existSet = new Set(existing.map(x=>x.partId));
      let rank = t.maxRank + 1;
      let added = 0;
      for (const partId of validIds) {
        if (existSet.has(partId)) { skipped++; continue; }
        if (apply) {
          await p.machinePart.create({ data: {
            machineId: t.id, partId, partSource:"Part", matchType:"generic", rank: rank++,
          }});
        }
        added++; pairsCreated++;
      }
      created++;
      console.log(`  ${t.model || t.id.slice(0,12)} | 原配对 ${t.pairs} 失效 | 追加 ${added} 件通用消耗件`);
    } catch(e) {
      console.error(`  ERROR ${t.id}: ${e.message}`);
      errors++;
    }
  }

  console.log(`\n[结果] 整机处理 ${created} / 错误 ${errors} / 重复跳过 ${skipped}`);
  console.log(`[结果] 新增配对 ${pairsCreated} 条`);
  console.log(apply ? "[完成] 已写入" : "[完成] DRY-RUN 预览，未写库。确认后加 --apply");
}

main().catch(e=>{console.error("FATAL",e);process.exit(1)}).finally(()=>p.$disconnect());
