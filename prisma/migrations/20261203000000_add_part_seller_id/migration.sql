-- B0 地基：Part 增加卖家归属字段 sellerId（逻辑外键，不声明 User relation）。
--
-- 背景：地基分支 schema.prisma 的 model Part 增加了 sellerId String?（nullable），
-- 由 deploy/deploy-cn.sh 的 prisma migrate deploy 应用到 .cn（该脚本仅允许 migrate deploy，
-- 不跑 db push）。若无本 migration，migrate deploy 不会建此列：schema 哈希变化触发
-- migrate deploy，但找不到对应迁移文件即跳过 ⇒ Prisma client（构建期 prisma generate 带
-- sellerId）与线上 DB 列不一致，Part 查询可能报 column "sellerId" does not exist。
--
-- .com 侧由 deploy-com.yml 的 prisma db push 同步，会忽略本文件直接按 schema 建列；
-- 本 migration 用 IF NOT EXISTS 保证两站反复执行幂等。
--
-- 语义：null = 平台目录件；卖家自主发布时写当前用户 ID（dataSource='seller_published'）。
-- 本列属 B 线（零部件真实供给），非拍卖②档依赖；拍卖功能不读写此列。

ALTER TABLE "Part" ADD COLUMN IF NOT EXISTS "sellerId" TEXT;
