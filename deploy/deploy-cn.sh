#!/usr/bin/env bash
# ============================================================
# deploy/deploy-cn.sh — ECS 上由 CI（appleboy/ssh-action）远程执行的部署脚本本体
# 作用：从 OSS 下载镜像 tarball → docker load → 以新镜像起 app → 数据库初始化 →
#       等待健康检查 → reload nginx。
#
# 镜像传输方案：弃用阿里云 ACR（¥314/月），改用阿里云 OSS 存镜像 tarball
#   （复用现有 bucket usedfarmmach-oss，北京 oss-cn-beijing，与 ECS 同地域）。
#   版本命名：cn-app-<git commit SHA>.tar.gz（对象路径 cn-images/cn-app-<SHA>.tar.gz）。
#
# 前置（在 ECS 主机上已就绪）：
#   - /opt/cn/docker-compose.yml（本文件对应版本）
#   - /opt/cn/.env.cn（运行时 secrets，含 OSS_ACCESS_KEY_ID / OSS_ACCESS_KEY_SECRET /
#     DATABASE_URL_CN；绝不进 CI 日志）
#   - /opt/cn/deploy/nginx/*（nginx 配置 + ssl 证书）
#   - docker + docker-compose-plugin（scripts/install-docker.sh 已装）
#   - ossutil 可选：脚本会自动安装到 /opt/cn/bin/ossutil（幂等）
#
# CI 调用（appleboy/ssh-action 远程执行）：
#   export CN_IMAGE_REF=<完整 git commit SHA>   # 与 OSS 对象名 cn-app-<SHA>.tar.gz 一致
#   bash /opt/cn/deploy/deploy-cn.sh
# ============================================================
set -euo pipefail

# 部署基目录
DEPLOY_DIR="/opt/cn"

# 并发锁：防止两条部署流水线同时执行（互踩 ossutil 检查点 / 重复 docker load）
if command -v flock >/dev/null 2>&1; then
  exec 9>"$DEPLOY_DIR/.deploy.lock"
  flock -n 9 || { echo "ERROR: 已有另一条部署流水线在执行，本次自动退出"; exit 1; }
fi
COMPOSE_FILE="$DEPLOY_DIR/docker-compose.yml"
ENV_FILE="$DEPLOY_DIR/.env.cn"

# OSS 常量（与 .env.cn 中 OSS_REGION/OSS_BUCKET/OSS_ENDPOINT 对齐；与 ECS 同地域）
OSS_BUCKET="usedfarmmach-oss"
OSS_ENDPOINT="oss-cn-beijing.aliyuncs.com"
OSS_IMAGE_PREFIX="cn-images"
OSSUTIL_BIN="$DEPLOY_DIR/bin/ossutil"
OSSUTIL_CP_DIR="$DEPLOY_DIR/tmp/ossutil_checkpoint"
IMAGE_NAME="usedfarmmach-cn"
IMAGE_DIR="$DEPLOY_DIR/images"

# CN_IMAGE_REF 必须由调用方（CI）注入；缺失则中止，避免误用本地镜像
if [ -z "${CN_IMAGE_REF:-}" ]; then
  echo "ERROR: CN_IMAGE_REF 未设置。CI 需先 export CN_IMAGE_REF=<git commit sha>" >&2
  exit 1
fi

# 版本命名约定：cn-app-<SHA>.tar.gz（可被 CN_IMAGE_FILE / CN_IMAGE 覆盖）
CN_IMAGE_FILE="${CN_IMAGE_FILE:-cn-app-${CN_IMAGE_REF}.tar.gz}"
CN_IMAGE="${CN_IMAGE:-${IMAGE_NAME}:${CN_IMAGE_REF}}"
OSS_OBJECT="oss://${OSS_BUCKET}/${OSS_IMAGE_PREFIX}/${CN_IMAGE_FILE}"
LOCAL_IMAGE_FILE="$IMAGE_DIR/$CN_IMAGE_FILE"

cd "$DEPLOY_DIR"

# ------------------------------------------------------------
# 加载 OSS AccessKey：优先取环境变量（CI 或手动注入），否则从 .env.cn 读取。
# 只抽取 OSS_ACCESS_KEY_ID / OSS_ACCESS_KEY_SECRET 两个变量，避免 source 整个
# .env.cn（其中 WECHAT_PAY_PRIVATE_KEY 等多行/转义值可能破坏 shell 语法）。
# ------------------------------------------------------------
load_oss_env() {
  if [ -z "${OSS_ACCESS_KEY_ID:-}" ] && [ -f "$ENV_FILE" ]; then
    OSS_ACCESS_KEY_ID="$(grep -E '^OSS_ACCESS_KEY_ID=' "$ENV_FILE" | head -1 | cut -d= -f2-)"
  fi
  if [ -z "${OSS_ACCESS_KEY_SECRET:-}" ] && [ -f "$ENV_FILE" ]; then
    OSS_ACCESS_KEY_SECRET="$(grep -E '^OSS_ACCESS_KEY_SECRET=' "$ENV_FILE" | head -1 | cut -d= -f2-)"
  fi
  if [ -z "${OSS_ACCESS_KEY_ID:-}" ] || [ -z "${OSS_ACCESS_KEY_SECRET:-}" ]; then
    echo "ERROR: 缺少 OSS_ACCESS_KEY_ID / OSS_ACCESS_KEY_SECRET（环境变量或 $ENV_FILE）" >&2
    exit 1
  fi
  export OSS_ACCESS_KEY_ID OSS_ACCESS_KEY_SECRET
}

# ------------------------------------------------------------
# 幂等安装 ossutil（阿里云官方二进制 1.7.19，Linux x86_64）。
# 安装在 deploy 用户可写的 /opt/cn/bin 下，避免 /usr/local/bin 权限问题；
# 解压优先 unzip，缺失时回退 python3 zipfile（Ubuntu 均自带 python3）。
# ------------------------------------------------------------
install_ossutil() {
  if [ -x "$OSSUTIL_BIN" ] && "$OSSUTIL_BIN" --version >/dev/null 2>&1; then
    echo "==> ossutil 已就绪：$("$OSSUTIL_BIN" --version)"
    return 0
  fi
  echo "==> 安装 ossutil（阿里云官方二进制 1.7.19）"
  local TMP_DIR="$DEPLOY_DIR/tmp"
  local ZIP_URL="https://gosspublic.alicdn.com/ossutil/1.7.19/ossutil-v1.7.19-linux-amd64.zip"
  mkdir -p "$TMP_DIR" "$DEPLOY_DIR/bin" "$IMAGE_DIR"
  curl -fSL --retry 3 -o "$TMP_DIR/ossutil.zip" "$ZIP_URL"
  rm -rf "$TMP_DIR/ossutil-x" && mkdir -p "$TMP_DIR/ossutil-x"
  if command -v unzip >/dev/null 2>&1; then
    unzip -o "$TMP_DIR/ossutil.zip" -d "$TMP_DIR/ossutil-x"
  elif command -v python3 >/dev/null 2>&1; then
    python3 -c "import sys, zipfile; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])" \
      "$TMP_DIR/ossutil.zip" "$TMP_DIR/ossutil-x"
  else
    echo "ERROR: 解压 ossutil 需要 unzip 或 python3" >&2
    exit 1
  fi
  local BIN
  BIN="$(find "$TMP_DIR/ossutil-x" -maxdepth 2 -type f \( -name 'ossutil' -o -name 'ossutil64' \) | head -1)"
  if [ -z "$BIN" ]; then
    echo "ERROR: ossutil 解压产物中未找到可执行文件" >&2
    exit 1
  fi
  install -m 0755 "$BIN" "$OSSUTIL_BIN"
  rm -rf "$TMP_DIR/ossutil.zip" "$TMP_DIR/ossutil-x"
  echo "==> ossutil 安装完成：$("$OSSUTIL_BIN" --version)"
}

# ossutil 1.x：-e/-i/-k 可置于子命令后（与官方文档示例一致）
# --checkpoint-dir 指向 deploy 用户可写的 $DEPLOY_DIR/tmp 子目录，
# 避免 ossutil 默认在当前工作目录（/opt/cn，root 属主、deploy 无写权限）
# 创建 .ossutil_checkpoint 时报 permission denied。
ossutil_cp() {
  # 每次下载前清空检查点目录：磁盘满/人工清理会留下失效检查点，
  # 断点续传时报 "remove ...cp: no such file or directory"（2026-09-07 事故实测）
  rm -rf "$OSSUTIL_CP_DIR"
  mkdir -p "$OSSUTIL_CP_DIR"
  "$OSSUTIL_BIN" "$@" -e "$OSS_ENDPOINT" -i "$OSS_ACCESS_KEY_ID" -k "$OSS_ACCESS_KEY_SECRET" \
    --checkpoint-dir "$OSSUTIL_CP_DIR"
}

# ------------------------------------------------------------
# 主流程
# ------------------------------------------------------------
load_oss_env
install_ossutil

echo "==> 从 OSS 下载镜像包：$OSS_OBJECT"
ossutil_cp cp -f "$OSS_OBJECT" "$LOCAL_IMAGE_FILE"
ls -lh "$LOCAL_IMAGE_FILE"

echo "==> docker load 镜像（tag: $CN_IMAGE）"
docker load -i "$LOCAL_IMAGE_FILE"

# 导出 CN_IMAGE 供 docker-compose.yml 插值（image: ${CN_IMAGE}）
export CN_IMAGE

# ------------------------------------------------------------
# 数据库迁移（prisma migrate deploy —— 可审计、可回滚、可复现）
# 历史：本项目基础表长期由 `prisma db push` 驱动（package.json db:push），
#       因此生产库**没有** _prisma_migrations 表。2026-11-29 起切换为基线迁移：
#       prisma/migrations/0_init_baseline 是从生产 schema 导出的全量快照
#       （3383 行、含全部 130+ 表），此后一律只追加增量迁移。
#
# 三种场景，本脚本自动区分：
#   A. 空库（全新 ECS）：migrate deploy 直接执行基线建表。
#   B. 已有数据的库（当前生产）：Prisma 抛 P3005「schema is not empty」，
#      此时把基线标记为「已应用」（resolve --applied）后再 deploy。
#      —— 基线快照已包含当前全部表结构，标记为已应用是语义正确的，不会丢数据。
#   C. 已切换过的库：migrate deploy 只应用基线之后的新增迁移。
#
# 🔴 失败策略（2026-11-29 修正）：迁移任一步失败**立即 exit 1**，且**不写**
#    schema 哈希标记。旧版本没有 set -e，docker exec 失败后仍会 printf 写入标记，
#    于是日志看起来「已更新」、下次部署又因哈希相同而跳过迁移——错误被永久掩盖。
#
# 实现：复用已加载的 app 镜像（cn-app）docker exec 执行，镜像基于 node:22-alpine
#       且已装 openssl、schema 的 binaryTargets = linux-musl-openssl-3.0.x，
#       prisma CLI 已全局安装；cn-app 在 cn_cn-net 上可解析 cn-postgres:5432。
# 注意：prisma CLI 读取 schema 内 env("DATABASE_URL")，此处显式传入
#       .env.cn 的 DATABASE_URL_CN（境内 cn-postgres，数据不出境红线）。
# ------------------------------------------------------------
echo "==> 拉起 app + scout 容器（迁移执行体；表结构尚未初始化也能起）"
echo "    scout 为 #1 卖方采集定时 sidecar（每日 07:10 北京时间跑爬虫->入库 cn-postgres）"
docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" up -d --force-recreate app scout

# 🔴 必须紧跟 --force-recreate，且**与后续成败解耦**（2026-11-30 P0）：
#   nginx 的 `upstream app { server app:3000; }` 只在进程启动 / reload 时
#   解析一次并固化 IP。recreate app 换 IP 后，如果不在这一步立刻 reload，
#   后面任何一步失败（数据库迁移最典型）都会让脚本在末尾的 nginx reload
#   之前 exit ⇒ nginx 仍连旧 IP ⇒ 0.1 秒级全站 502。
#   实测：run 46284489253 与 46286491140 连续两次迁移失败后，
#   https://usedfarmmach.cn 返回 HTTP 502 / 0.11s（旧 IP 立即拒连）。
#   判定口诀：0.1s 级 502 = upstream 立即拒连；330s 级 = 上游假死。
#   这里只热加载、不 restart nginx；配置校验不过则保持旧进程运行。
echo "==> 同步 nginx upstream（app 已换容器，先 reload 防止后续失败造成 502）"
if docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" exec -T nginx nginx -t; then
  docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" exec -T nginx nginx -s reload \
    || echo "WARN: nginx reload 失败，请人工复核（不重启容器）" >&2
else
  echo "WARN: nginx -t 未通过，保持现有配置运行（绝不 restart nginx）" >&2
fi

echo "==> 执行数据库迁移（prisma migrate deploy）"
DB_URL_CN="$(grep -E '^DATABASE_URL_CN=' "$ENV_FILE" | head -1 | cut -d= -f2-)"
if [ -z "$DB_URL_CN" ]; then
  echo "ERROR: .env.cn 缺少 DATABASE_URL_CN，无法执行数据库迁移" >&2
  exit 1
fi

SCHEMA_HASH_FILE="$DEPLOY_DIR/.schema_hash"
# 首次切换到 migrate deploy 的一次性标记：此标记不存在时无视哈希闸门强跑一次，
# 确保既有库完成基线标记（否则旧版本写坏的 .schema_hash 会让迁移被永久跳过）。
MIGRATE_MODE_MARK="$DEPLOY_DIR/.migrate_deploy_enabled"
NEW_HASH="$(docker exec cn-app node -e "const c=require('crypto'),fs=require('fs');const h=c.createHash('sha256');h.update(fs.readFileSync('/app/prisma/schema.prisma'));process.stdout.write(h.digest('hex'))")"
OLD_HASH="$([ -f "$SCHEMA_HASH_FILE" ] && cat "$SCHEMA_HASH_FILE" || echo "")"

run_migrate_deploy() {
  docker exec -e DATABASE_URL="$DB_URL_CN" cn-app \
    prisma migrate deploy --schema=/app/prisma/schema.prisma 2>&1
}

run_migrate_resolve_applied() {
  docker exec -e DATABASE_URL="$DB_URL_CN" cn-app \
    prisma migrate resolve --applied 0_init_baseline --schema=/app/prisma/schema.prisma 2>&1
}

run_migrate_resolve_rolledback() {
  docker exec -e DATABASE_URL="$DB_URL_CN" cn-app \
    prisma migrate resolve --rolled-back 0_init_baseline --schema=/app/prisma/schema.prisma 2>&1
}

# 迁移失败时的现场提示。app/scout 换容器后已在 recreate 处立刻 reload 过
# nginx，故这里只是「万一仍 502」的人工复核命令（热加载，不中断服务）。
migration_failed_hint() {
  echo "WARN: 部署中止；nginx upstream 已在 app recreate 后热加载。" >&2
  echo "      若 .cn 仍出现 0.1s 级快速 502，在 ECS 人工复核（勿 restart nginx）：" >&2
  echo "      docker compose -f $COMPOSE_FILE --env-file $ENV_FILE exec -T nginx nginx -t && docker compose -f $COMPOSE_FILE --env-file $ENV_FILE exec -T nginx nginx -s reload" >&2
}

# 判断「目标库已是 baseline 描述的 schema，只需把迁移记录标记成 applied」。
# 三种真实形态（B2 是 2026-11-29 run 46286491140 实测踩到的）：
#   B1 有表、无 _prisma_migrations 记录 → 重放 CREATE TABLE 报
#      `relation "..." already exists` / SQLSTATE 42P07
#      （P3005 主要是 migrate dev 的提示，deploy 不一定报）
#   B2 上一次 deploy 失败留下了 **failed 记录** → P3009
#      "migrate found failed migrations in the target database,
#       new migrations will not be applied" —— 此时 Prisma 一律拒绝继续
#   B3 P3005 / schema is not empty
# 语义依据：生产表由历史 db push 建立，与 0_init_baseline 快照一致，
# 标记 applied 不丢数据、也不需要重跑 CREATE TABLE。Prisma 官方
# Patching & hotfixing → Option 2 明确允许对 failed 记录直接
# `migrate resolve --applied`。
# ⚠️ 前提：migrations/ 目前只有 0_init_baseline 一条。将来新增增量迁移后，
#    报 P3009 必须先确认失败的是哪一条，不能无条件标记 baseline。
# 用 bash 原生匹配而非 echo|grep：pipefail 下 grep -q 提前退出会让管道
# 整体非零，在 elif 条件位置可能误判。
needs_baseline_resolve() {
  case "$1" in
    *P3009*|*"failed migrations"*|*P3005*|*"schema is not empty"*|*"already exists"*|*42P07*) return 0 ;;
  esac
  return 1
}

if [ "$NEW_HASH" = "$OLD_HASH" ] && [ -f "$MIGRATE_MODE_MARK" ]; then
  echo "==> schema 未变化（sha256=$NEW_HASH），跳过 prisma migrate deploy"
else
  echo "==> 执行 prisma migrate deploy（old=${OLD_HASH:-none} new=$NEW_HASH）"

  # 🔴 set -e 陷阱（2026-11-29 run 46284489253 实测）：
  #   `VAR="$(cmd)"` 在 set -e 下若 cmd 返回非零会**立即终止脚本**，
  #   下一行 `RC=$?` 与所有 if/elif 分支全部成为死代码；而 run_migrate_deploy
  #   已用 2>&1 把 Prisma 错误收进变量 ⇒ 变量从未被打印 ⇒ CI 日志只剩
  #   "Process exited with status 1"，看不到任何真实原因，P3005 自动
  #   baseline 分支也永远走不到。
  #   正解：赋值放到 if 的条件位置（errexit 对条件位置不生效）。
  if MIGRATE_OUT="$(run_migrate_deploy)"; then
    MIGRATE_RC=0
  else
    MIGRATE_RC=$?
  fi

  # 无论成败都先打印 Prisma 原文 —— 这是排障的唯一证据，不可再被吞掉。
  if [ -n "$MIGRATE_OUT" ]; then
    echo "----- prisma migrate deploy 输出（exit=$MIGRATE_RC）-----"
    echo "$MIGRATE_OUT"
    echo "----- 输出结束 -----"
  fi

  if [ $MIGRATE_RC -eq 0 ]; then
    echo "==> migrate deploy 成功"
  elif needs_baseline_resolve "$MIGRATE_OUT"; then
    echo "==> 判定为既有库 / failed 基线记录，执行 resolve --applied 0_init_baseline"
    if RESOLVE_OUT="$(run_migrate_resolve_applied)"; then
      echo "$RESOLVE_OUT"
    else
      # 版本兜底：Prisma 官方 Option 1 先 rolled-back 清状态，再 applied。
      # 也可能是重跑时记录已是 applied（两步都报非零，但不影响结果）——
      # 所以这里不直接 abort，统一交给下面的二次 migrate deploy 裁决。
      echo "WARN: --applied 返回非零（版本差异或已是 applied），尝试 rolled-back → applied：" >&2
      echo "$RESOLVE_OUT" >&2
      if RB_OUT="$(run_migrate_resolve_rolledback)"; then
        echo "$RB_OUT"
      else
        echo "$RB_OUT" >&2
      fi
      if RESOLVE_OUT="$(run_migrate_resolve_applied)"; then
        echo "$RESOLVE_OUT"
      else
        echo "$RESOLVE_OUT" >&2
        echo "WARN: resolve 均未成功，仍交给二次 migrate deploy 裁决" >&2
      fi
    fi
    if RETRY_OUT="$(run_migrate_deploy)"; then
      echo "$RETRY_OUT"
    else
      echo "$RETRY_OUT" >&2
      echo "ERROR: resolve 后 migrate deploy 仍失败，部署中止" >&2
      migration_failed_hint
      exit 1
    fi
  else
    echo "ERROR: prisma migrate deploy 失败（exit=$MIGRATE_RC），部署中止（未写入 schema 哈希标记）" >&2
    migration_failed_hint
    exit 1
  fi

  # 仅在迁移确认成功后写标记 —— 这是旧版本最大的坑。
  printf '%s' "$NEW_HASH" > "$SCHEMA_HASH_FILE"
  : > "$MIGRATE_MODE_MARK"
  echo "==> 迁移成功，已更新 schema 哈希标记：$NEW_HASH"
fi

echo "==> 表结构就绪，重启 app 应用新表"
docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" restart app

echo "==> 等待 app 健康检查通过（最多约 90s）"
for i in $(seq 1 30); do
  status=$(docker inspect -f '{{.State.Health.Status}}' cn-app 2>/dev/null || echo "starting")
  if [ "$status" = "healthy" ]; then
    echo "==> app 健康检查通过"
    break
  fi
  if [ "$i" -eq 30 ]; then
    echo "ERROR: app 健康检查超时（当前状态：$status）" >&2
    exit 1
  fi
  sleep 3
done

echo "==> 导入今日文章与市场情报到 cn-postgres（幂等，失败不阻塞部署）"
DB_URL_CN="$(grep -E '^DATABASE_URL_CN=' "$ENV_FILE" | head -1 | cut -d= -f2-)"
if [ -z "$DB_URL_CN" ]; then
  echo "WARN: .env.cn 缺少 DATABASE_URL_CN，跳过内容导入"
else
  docker exec -e DATABASE_URL="$DB_URL_CN" -e DATABASE_URL_CN="$DB_URL_CN" cn-app \
    node scripts/import-articles-to-cn.js || echo "WARN: articles import failed"
  docker exec -e DATABASE_URL="$DB_URL_CN" -e DATABASE_URL_CN="$DB_URL_CN" cn-app \
    node scripts/import-intelligence-to-cn.js || echo "WARN: intelligence import failed"
fi

# ------------------------------------------------------------
# nginx 容器配置漂移对齐（2026-10-16 新增）
# 背景：本脚本此前只 `--force-recreate app scout`，【nginx 从不在 recreate 列表】，
#       于是 docker-compose.yml 里 nginx 服务的任何变更（镜像 / 挂载 / env）
#       在 ECS 上永不生效。2026-10-16 排查 .cn 证书自动续签时实测踩到：
#       CI 早已把 compose 同步到 ECS，但 cn-nginx 仍是 24 小时前创建的旧实例，
#       新增的 `./deploy/nginx/certbot-webroot:/var/www/certbot:ro` 挂载缺失，
#       ACME HTTP-01 挑战文件 nginx 读不到，挑战必然 404。
# 做法：单独对齐 nginx 服务，两个参数都是必需的 ——
#   - `up -d` 幂等：仅当检测到 compose 配置漂移时才重建容器，配置未变则为
#     空操作。刻意【不加】--force-recreate，否则每次部署都重建 nginx，
#     平白产生数秒 502。
#   - `--no-deps` 必需：否则会连带解析 depends_on 的 app，而 app 镜像 tag
#     （usedfarmmach-cn:<历史 SHA>）很可能已被上一次部署结尾的
#     `docker image prune -af`（或本次 workflow 的「部署前磁盘清理」步骤）
#     清掉，会直接报 "No such image" 令整条命令失败（2026-10-16 实测踩到）。
# 位置：放在 reload 之前、排在 app 健康检查之后，避免 nginx 先于后端就绪。
# ------------------------------------------------------------
echo "==> 对齐 nginx 容器配置（幂等：仅在 compose 配置漂移时重建）"
docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" up -d --no-deps nginx

# ------------------------------------------------------------
# nginx 配置校验闸门（2026-10-28 新增）
# 背景：上一版是 `nginx -s reload || docker compose restart nginx`。
#   这条兜底看起来很稳，实际会把「配置写错」升级成「整站宕机」：
#     - conf 有语法错时，`nginx -s reload` 会失败，但【运行中的 nginx 保持旧配置继续服务】，
#       站点此刻是【好的】；
#     - 于是 `||` 分支被触发，`restart nginx` 把容器停掉重启，而带错的 conf 让新进程
#       起不来（nginx 启动即 [emerg] 退出）⇒ 443 直接黑洞 ⇒ .cn 全站 502。
#   也就是说：旧兜底把一个「CI 应该变红」的小问题，放大成了「用户全部不可用」。
# 做法：先 `nginx -t` 校验，校验不过就只报错退出，绝不碰运行中的进程。
#   语法错 ⇒ 站点不受影响（继续跑旧配置），只是本次部署失败、CI 变红。
# 为什么 `exit 1` 是【故意的】：宁可让部署失败（CI 红、人来修 conf），
#   也绝不让 .cn 站宕机。CI 红是给工程师看的信号；502 是给客户看的。
# 注意：`nginx -t` 与 `nginx -s reload` 必须用完全相同的
#   `docker compose -f ... --env-file ... exec -T nginx` 前缀，
#   保证校验的和 reload 的是同一个容器（多实例 / 多 compose 项目下前缀不一致会校验错对象）。
# 补充：`nginx -t` 位于 `if` 条件位置，不会被 `set -e` 直接打断，因此能走到 else 分支打出可读原因。
# ------------------------------------------------------------
echo "==> 校验 nginx 配置（语法错则保持旧配置运行，绝不重启）"
if docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" exec -T nginx nginx -t; then
  echo "==> reload nginx（应用最新证书 / 配置）"
  docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" exec -T nginx nginx -s reload
else
  echo "❌ nginx 配置校验失败：已保持当前运行配置不变（站点不受影响），请修好 cn.conf 后重新部署" >&2
  exit 1
fi

# ------------------------------------------------------------
# 部署后清理（best-effort，失败不阻塞部署结果）
# 背景：每次部署从 OSS 下载一个 ~229MB 的镜像 tarball 到 /opt/cn/images，
#       从不清理会导致磁盘被历史版本堆积（曾实测堆积 43 个 / 8.5GB）。
# 策略：保留最新 3 个 tarball 作为回滚点，删除更旧的；同时回收 docker
#       悬空镜像（docker load 同名 tag 会留下 <none>:<none> 悬空层）。
# ------------------------------------------------------------
echo "==> 清理旧镜像 tarball（保留最新 3 个）"
ls -1t "$IMAGE_DIR"/*.tar.gz 2>/dev/null | tail -n +4 | xargs -r rm -f || true

echo "==> 回收 Docker 悬空镜像"
# -af：清除所有未被容器引用的镜像（含旧版本标签镜像），防止磁盘慢性填满
docker image prune -af || true

echo "==> 部署完成：$CN_IMAGE（$CN_IMAGE_FILE）"
