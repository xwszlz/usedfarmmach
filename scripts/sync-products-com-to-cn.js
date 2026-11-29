/**
 * sync-products-com-to-cn.js — .com → .cn 在售产品增量同步（白名单 + 幂等 + 外键预检）
 *
 * 运行位置：cn-app 容器（同时具备 NEON_DATABASE_URL 读源 / DATABASE_URL_CN 写目标）
 *   docker exec -i -w /app cn-app node -e "$(cat)" < scripts/sync-products-com-to-cn.js
 *
 * 背景（根因）：现有 export-cn-content.js / sync-prices-from-neon.js 只同步文章/情报/价格，
 *   没有 .com → .cn 的产品链路。实测 2026-11-29：.com 162 台 / .cn 129 台，
 *   差集 38 台（29 draft 属正常草稿不同步 + 9 active 为漏同步）。本脚本补这条链路。
 *
 * 合规方向：.com（境外）→ .cn（境内）= 数据入境，不触碰「.cn 数据不出境」红线。
 *   🔴 反向（.cn 报价/销售商 → .com）不在本脚本范围，涉联系方式一律不出境。
 *
 * 白名单原则（PRODUCT_FIELDS）：只同步展示字段；
 *   一律不同步 PII（contactEmail/contactName/contactPhone/contactWechat/contactEmailPublic/
 *   contactEmailVerifiedAt/contactEmailVerifySentAt）与运营态（promotedAt/promotedUntil/
 *   refreshedAt/viewCount/translationMeta）；updatedAt 由 Prisma 托管。
 *   图片走 ProductImage 表，按 id 幂等 upsert。
 *
 * 幂等策略：按主键 id upsert（沿用 .com cuid），重复运行安全；不做 deleteMany，
 *   保留 .cn 侧可能存在的手动产品。外键（sellerId/brandId/categoryId）在 .cn 不存在则 SKIP，
 *   避免 FK 拒绝（同 sync-prices-from-neon.js 的处理范式）。
 *
 * 用法：
 *   默认 DRY-RUN（只读预览，不写库）：
 *     node scripts/sync-products-com-to-cn.js
 *   指定产品 id（逗号分隔）：
 *     node scripts/sync-products-com-to-cn.js --ids=id1,id2
 *   实际写入：
 *     node scripts/sync-products-com-to-cn.js --apply
 *
 * 环境变量（/opt/cn/.env.cn 提供，cn-app 经 env_file 注入）：
 *   NEON_DATABASE_URL : .com (Neon) 只读连接串（必填，读源）
 *   DATABASE_URL_CN   : cn-postgres 连接串（写目标；缺省回退 DATABASE_URL）
 */

// 可选补丁：仅 .com fake-ip 环境有意义，容器内不存在则正常跳过
try { require('./lib/neon-connect').bootstrap(); } catch (_) { /* 无补丁环境：正常继续 */ }

const { PrismaClient } = require('@prisma/client');

// 2026-11-29 审查出的 9 台 .com-active / .cn 缺失产品
const DEFAULT_IDS = [
  'cmqw2u2di0001ydl321ib32g3',
  'cmpzm1r3g002yyllpk73mv65q',
  'cmpzm1qi5002myllp2lyohnod',
  'cmpzm1o410015yllpknp927ek',
  'cmpzlwxf6001o4zwdwo8b8oi6',
  'cmpzlwx2d001g4zwd1his6xh0',
  'cmpzlww0s00104zwd66l9g5at',
  'cmpdknlgv00fz11kwlmz8l0uw',
  'cmpdknj4r003p11kwhsbejbh0',
];

// 展示字段白名单（PII / 运营态 / updatedAt 一律不含）
const PRODUCT_FIELDS = [
  'id', 'sellerId', 'brandId', 'categoryId', 'modelName', 'year',
  'workingHours', 'condition', 'priceCny', 'priceUsd', 'location',
  'descriptionZh', 'descriptionEn', 'descriptionRu', 'descriptionEs',
  'descriptionPt', 'descriptionAr', 'descriptionFr', 'descriptionHi',
  'driveSystem', 'enginePower', 'engineType', 'mainConfig', 'netWeight',
  'overallHeight', 'overallLength', 'overallWidth', 'priceMode',
  'standardDescriptionEn', 'tradePort', 'tradeTerm', 'latitude', 'longitude',
  'city', 'country', 'province', 'aiGenerated', 'status', 'createdAt',
];

const IMAGE_FIELDS = ['id', 'productId', 'url', 'sortOrder', 'isPrimary', 'angleLabel'];

function toCreate(r) { return r; }
function toUpdate(r) { const { id, createdAt, ...d } = r; return d; }

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const idsArg = args.find(a => a.startsWith('--ids='));
const IDS = idsArg ? idsArg.slice(6).split(',').map(s => s.trim()).filter(Boolean) : DEFAULT_IDS;

const NEON_URL = process.env.NEON_DATABASE_URL;
const CN_URL = process.env.DATABASE_URL_CN || process.env.DATABASE_URL;
if (!NEON_URL) { console.error('FATAL: NEON_DATABASE_URL 未设置（读源）'); process.exit(1); }
if (!CN_URL) { console.error('FATAL: 写目标库未配置（DATABASE_URL_CN / DATABASE_URL）'); process.exit(1); }

const neon = new PrismaClient({ datasources: { db: { url: NEON_URL } } });
const cn = new PrismaClient({ datasources: { db: { url: CN_URL } } });

async function main() {
  console.log(`[sync-products-com-to-cn] ${apply ? 'APPLY（实际写入）' : 'DRY-RUN（只读预览）'}`);
  console.log(`[同步产品数] ${IDS.length}`);

  // 1) 读源：.com 产品在售 + 白名单字段
  const rows = await neon.product.findMany({
    where: { id: { in: IDS }, status: 'active' },
    select: Object.fromEntries(PRODUCT_FIELDS.map(f => [f, true])),
  });
  console.log(`[.com 读源] active 行数: ${rows.length}`);
  const foundIds = new Set(rows.map(r => r.id));
  for (const id of IDS) if (!foundIds.has(id)) console.warn(`  WARN 源缺失或非 active: ${id}`);

  // 2) 外键预检（.cn 侧 seller/brand/category 是否存在）
  const sellerIds = [...new Set(rows.map(r => r.sellerId).filter(Boolean))];
  const brandIds = [...new Set(rows.map(r => r.brandId).filter(Boolean))];
  const catIds = [...new Set(rows.map(r => r.categoryId).filter(Boolean))];
  const [sellers, brands, cats] = await Promise.all([
    cn.user.findMany({ where: { id: { in: sellerIds } }, select: { id: true } }),
    cn.brand.findMany({ where: { id: { in: brandIds } }, select: { id: true } }),
    cn.category.findMany({ where: { id: { in: catIds } }, select: { id: true } }),
  ]);
  const sellerSet = new Set(sellers.map(x => x.id));
  const brandSet = new Set(brands.map(x => x.id));
  const catSet = new Set(cats.map(x => x.id));
  console.log(`[外键预检] seller ${sellerSet.size}/${sellerIds.length} · brand ${brandSet.size}/${brandIds.length} · category ${catSet.size}/${catIds.length}`);

  let created = 0, updated = 0, skipped = 0, imgCreated = 0, imgUpdated = 0, errors = 0;
  for (const r of rows) {
    // 外键任一缺失则跳过整台（避免 FK 拒绝）
    const missing = [];
    if (r.sellerId && !sellerSet.has(r.sellerId)) missing.push('sellerId');
    if (r.brandId && !brandSet.has(r.brandId)) missing.push('brandId');
    if (r.categoryId && !catSet.has(r.categoryId)) missing.push('categoryId');
    if (missing.length) {
      console.warn(`  SKIP(FK) ${r.id} (${r.modelName}) 缺: ${missing.join(',')}`);
      skipped++;
      continue;
    }

    try {
      const exists = await cn.product.findUnique({ where: { id: r.id }, select: { id: true } });
      if (exists) {
        if (apply) await cn.product.update({ where: { id: r.id }, data: toUpdate(r) });
        updated++;
      } else {
        if (apply) await cn.product.create({ data: toCreate(r) });
        created++;
      }
      console.log(`  ${exists ? 'UPDATE' : 'CREATE'} ${r.id} | ${r.modelName} | ${r.brandId}`);

      // 图片同步（按 productId 取源，按 id 幂等 upsert）
      const srcImgs = await neon.productImage.findMany({
        where: { productId: r.id },
        select: Object.fromEntries(IMAGE_FIELDS.map(f => [f, true])),
        orderBy: { sortOrder: 'asc' },
      });
      for (const img of srcImgs) {
        const imgExists = await cn.productImage.findUnique({ where: { id: img.id }, select: { id: true } });
        if (imgExists) {
          if (apply) await cn.productImage.update({ where: { id: img.id }, data: { url: img.url, sortOrder: img.sortOrder, isPrimary: img.isPrimary, angleLabel: img.angleLabel } });
          imgUpdated++;
        } else {
          if (apply) await cn.productImage.create({ data: img });
          imgCreated++;
        }
      }
      console.log(`    图片 ${srcImgs.length} 张 (new ${imgCreated} / upd ${imgUpdated})`);
    } catch (e) {
      console.error(`  ERROR ${r.id}: ${e.message}`);
      errors++;
    }
  }

  console.log(`\n[结果] product: create ${created} / update ${updated} / skip ${skipped} / error ${errors}`);
  console.log(`[结果] image:   create ${imgCreated} / update ${imgUpdated}`);
  console.log(apply ? '[完成] 已写入 .cn' : '[完成] DRY-RUN 预览，未写库。确认无误后加 --apply');
}

main()
  .catch(e => { console.error('FATAL', e); process.exit(1); })
  .finally(async () => { await neon.$disconnect(); await cn.$disconnect(); });
