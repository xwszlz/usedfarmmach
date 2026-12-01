-- .cn 站手机号身份体系（2026-12-01）
--
-- 背景：中国用户不用邮箱，注册与找回密码必须靠手机号。
-- 本迁移只做 additive 变更，不改任何既有列、不删数据。
--
-- 配套代码：
--   src/config/regions.ts      省份/国家清单单一真相源
--   src/lib/sms-code.ts        验证码签发与校验（只存 sha256 摘要）
--   src/lib/sms-ticket.ts      验码通过后的 10 分钟票据
--   src/app/api/auth/sms/*     发码 / 验码 / 重置 / 登录

-- AlterTable：User 增加省份归属与手机验证标记
--   province        仅 .cn 采集（34 个省级行政区代码），.com 恒为 NULL
--   phoneVerified   是否经短信验证码验证过；老账号一律 false，不作身份凭据
ALTER TABLE "User"
    ADD COLUMN "province" TEXT,
    ADD COLUMN "phoneVerified" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "phoneVerifiedAt" TIMESTAMP(3);

-- CreateTable：短信验证码
--   只存 sha256(phone:code:salt) 摘要，不存明文；一次性 + 5 分钟过期 + 5 次失败作废
CREATE TABLE "sms_codes" (
    "id" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "scene" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "ip" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sms_codes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex：按「号码 + 场景 + 时间」取最新一条；过期清理按 expiresAt
CREATE INDEX "sms_codes_phone_scene_createdAt_idx" ON "sms_codes"("phone", "scene", "createdAt");
CREATE INDEX "sms_codes_expiresAt_idx" ON "sms_codes"("expiresAt");
