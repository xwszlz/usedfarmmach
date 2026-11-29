#!/usr/bin/env bash
# ============================================================
# scripts/build-verify.sh — .cn 构建产物纯度校验
# 位置铁律：必须在 `next build` 之后、`docker build` 之前执行。
#           （之前执行会因 .next 不存在直接失败；之后执行等于放行脏产物）
#
# 设计原则（2026-11-29 重写）：
#   1. 判定只有两种：PASSED / FAILED。没有「跳过算通过」「警告算通过」。
#   2. 豁免必须分档且可见：blocking（阻断）/ tolerated（已知字符串残留，
#      运行期不可达，单独列在报告 tolerated 数组里，便于跟踪清零）。
#   3. 扫描必须全量：不用 head 截断，find -print0 | xargs -0。
#   4. 报告即真相：JSON 里的 status 与进程退出码必须一致。
#
# 用法：bash scripts/build-verify.sh [commit-sha]
# 环境：
#   CI=true                CI 中缺 syft / 缺 standalone 视为阻断
#   BUILD_VERIFY_STRICT=1  tolerated 也升级为阻断（清零后应常开）
# ============================================================
set -uo pipefail

COMMIT_SHA="${1:-$(git rev-parse HEAD 2>/dev/null || echo unknown)}"
BUILD_DIR="${BUILD_DIR:-.next}"
REPORT_FILE="${REPORT_FILE:-/tmp/build-verify-report-${COMMIT_SHA}.json}"
STRICT="${BUILD_VERIFY_STRICT:-0}"
IS_CI="${CI:-false}"
IS_LINUX=0; [ "$(uname -s 2>/dev/null)" = "Linux" ] && IS_LINUX=1

echo "============================================================"
echo "🔍  Build Verify — .cn 产物纯度校验"
echo "    Commit: ${COMMIT_SHA}"
echo "    Build : ${BUILD_DIR}"
echo "    Mode  : $([ "$STRICT" = "1" ] && echo STRICT || echo DEFAULT) | CI=${IS_CI}"
echo "============================================================"

BLOCKERS=()
TOLERATED=()
INFO=()
BLOCK=0
TOL=0

fail_now() { echo "  ❌  $1"; BLOCKERS+=("$1"); BLOCK=$((BLOCK+1)); }
pass()     { echo "  ✅  $1"; }
tolerate() { echo "  ⚠️   $1"; TOLERATED+=("$1"); TOL=$((TOL+1)); }
info()     { echo "  ℹ️   $1"; INFO+=("$1"); }

# ---------- 域名清单 ----------
# A. 境内/自有服务：运行期真实使用，产物中必须允许出现
ALLOWED_DOMAINS=(
  "aliyuncs.com"
  "usedfarmmach.cn"
  "usedfarmmach.com"
  "api.weixin.qq.com"
  "api.mch.weixin.qq.com"
  "open.weixin.qq.com"
  "res.wx.qq.com"
  "openapi.alipay.com"
  "ark.cn-beijing.volces.com"
  "volces.com"
  "w3.org"
  "schema.org"
)

# B. 境外域名：命中即阻断
FORBIDDEN_DOMAINS=(
  "resend.com"
  "sendgrid.net"
  "mailgun.net"
  "stripe.com"
  "neon.tech"
  "supabase.co"
  "planetscale.com"
  "vercel.app"
  "vercel.com"
  "vercel-dns.com"
  "firebaseapp.com"
  "cloudflare.com"
  "amazonaws.com"
  "googleapis.com"
  "gstatic.com"
  "githubusercontent.com"
  "github.com"
  # 汇率源：.cn 不得出网（exchange-rate-service 在 .cn 被替换为静态实现）
  "frankfurter.app"
  "exchangerate-api.com"
  "er-api.com"
  "open.er-api.com"
  # 统计与收单：.cn 走境内方案（微信支付 + 无境外统计）
  "yandex.ru"
  "mc.yandex.ru"
  "paddle.com"
)

# C. 已知字符串残留（运行期不可达，待清零）。每项必须写明原因。
#    目标：该数组清空。新增条目必须在 PR 描述里说明「为什么不可达」。
TOLERATED_DOMAINS=(
  # Next.js 产物中的规范/文档性 URL（非运行时请求）
  "nextjs.org"
  "reactjs.org"
  "mozilla.org"
  "w3c.org"
  "whatwg.org"
)

is_in() { local d="$1"; shift; local x; for x in "$@"; do [ "$d" = "$x" ] && return 0; done; return 1; }
is_sub_of() { local d="$1"; shift; local x; for x in "$@"; do [ "$d" = "$x" ] && return 0; case "$d" in *".$x") return 0;; esac; done; return 1; }

# ---------- 0. 前置 ----------
if [ ! -d "${BUILD_DIR}" ]; then
  fail_now "构建目录 ${BUILD_DIR} 不存在（请确认本步骤位于 next build 之后）"
  echo "💥  BUILD VERIFY FAILED — 无法校验"
  exit 1
fi
pass "构建目录存在"

# 基线迁移必须入库（2026-11-29 事故：baseline 被 .gitignore 吃掉，CI 里根本不存在）
BASELINE_SQL="prisma/migrations/0_init_baseline/migration.sql"
if [ -f "${BASELINE_SQL}" ]; then
  pass "基线迁移存在（$(wc -l < "${BASELINE_SQL}" | tr -d ' ') 行）"
else
  fail_now "缺少基线迁移 ${BASELINE_SQL}（migrate deploy 将无法在空库建表）"
fi
if git ls-files --error-unmatch "${BASELINE_SQL}" >/dev/null 2>&1; then
  pass "基线迁移已被 git 跟踪"
else
  fail_now "基线迁移未被 git 跟踪（CI checkout 后不存在）"
fi

# ---------- 1. 禁用域名（黑名单，命中即阻断） ----------
echo ""
echo "🔎  [1/5] 禁用域名扫描"
for d in "${FORBIDDEN_DOMAINS[@]}"; do
  pattern="$(printf '%s' "$d" | sed 's/\./\\./g')"
  hits=$(find "${BUILD_DIR}" -type f \( -name "*.js" -o -name "*.mjs" \) -print0 2>/dev/null \
    | xargs -0 -r grep -alE "${pattern}" 2>/dev/null | head -3)
  if [ -n "$hits" ]; then
    fail_now "命中禁用域名: ${d}"
    echo "$hits" | sed 's/^/         → /'
  fi
done
[ ${BLOCK} -eq 0 ] && pass "禁用域名 0 命中"

# ---------- 2. 外部域名（白名单外即阻断） ----------
echo ""
echo "🔎  [2/5] 外部域名清点"
ALL_DOMAINS=$(find "${BUILD_DIR}" -type f \( -name "*.js" -o -name "*.mjs" \) -print0 2>/dev/null \
  | xargs -0 -r grep -ahoE 'https?://[a-zA-Z0-9._-]+\.[a-zA-Z]{2,}' 2>/dev/null \
  | sed -E 's#^https?://##' | cut -d: -f1 | sort -u)
if [ -z "$ALL_DOMAINS" ]; then
  tolerate "未抽取到任何 http(s) 域名（可能产物异常，请人工确认）"
else
  while IFS= read -r d; do
    [ -z "$d" ] && continue
    case "$d" in localhost|127.0.0.1) continue;; esac
    if is_sub_of "$d" "${ALLOWED_DOMAINS[@]}"; then
      continue
    elif is_sub_of "$d" "${TOLERATED_DOMAINS[@]}"; then
      if [ "$STRICT" = "1" ]; then fail_now "strict：已知残留域名 ${d}"; else tolerate "已登记残留（运行期不可达）: ${d}"; fi
    else
      fail_now "未登记的外部域名: ${d}（境内服务请加 ALLOWED，确属残留请加 TOLERATED 并写明原因）"
    fi
  done <<< "$ALL_DOMAINS"
  [ "$TOL" -eq 0 ] && pass "外部域名全部为境内白名单"
fi

# ---------- 3. 关键境内依赖正向断言 ----------
echo ""
echo "🔎  [3/5] 境内关键依赖正向断言（缺失仅提示，不阻断）"
for d in "api.mch.weixin.qq.com" "ark.cn-beijing.volces.com" "usedfarmmach.cn"; do
  if find "${BUILD_DIR}" -type f \( -name "*.js" -o -name "*.mjs" \) -print0 2>/dev/null \
     | xargs -0 -r grep -alE "$(printf '%s' "$d" | sed 's/\./\\./g')" >/dev/null 2>&1; then
    pass "存在: ${d}"
  else
    info "未出现: ${d}（若该能力在 .cn 应可用，请人工确认是否被误剔除）"
  fi
done

# ---------- 4. standalone 产物 ----------
echo ""
echo "🔎  [4/5] standalone 产物"
if [ "${IMAGE_MODE:-0}" = "1" ]; then
  # 镜像产物模式：校验对象就是从镜像里导出的 /app/.next（本身即 standalone 内容），
  # 不存在嵌套的 standalone 子目录，跳过该判定。
  info "IMAGE_MODE=1：校验对象为镜像内产物，跳过 standalone 子目录判定"
elif [ -d "${BUILD_DIR}/standalone" ]; then
  SZ=$(du -sb "${BUILD_DIR}/standalone" 2>/dev/null | cut -f1)
  pass "standalone 存在（${SZ} bytes）"
  if [ -n "${EXPECTED_STANDALONE_SIZE:-}" ]; then
    TOL_B=$((EXPECTED_STANDALONE_SIZE * 15 / 100))
    if [ "${SZ}" -lt $((EXPECTED_STANDALONE_SIZE - TOL_B)) ] || [ "${SZ}" -gt $((EXPECTED_STANDALONE_SIZE + TOL_B)) ]; then
      fail_now "standalone 大小漂移超 ±15%（期望 ${EXPECTED_STANDALONE_SIZE}，实际 ${SZ}）"
    else
      pass "standalone 大小在基线 ±15% 内"
    fi
  else
    info "未设 EXPECTED_STANDALONE_SIZE 基线，本次仅记录：${SZ}"
  fi
else
  # .cn 生产使用 output: standalone；缺失说明构建配置异常
  if [ "${IS_LINUX}" = "1" ] || [ "${IS_CI}" = "true" ]; then
    fail_now "缺少 ${BUILD_DIR}/standalone（.cn 生产依赖 standalone 产物）"
  else
    tolerate "本机（非 Linux/CI）未生成 standalone，以 CI 结果为准"
  fi
fi

# ---------- 5. 报告产物 ----------
echo ""
echo "🔎  [5/5] 报告与供应链"
SCHEMA_HASH=""
if [ -f "prisma/schema.prisma" ]; then
  SCHEMA_HASH=$(sha256sum "prisma/schema.prisma" 2>/dev/null | cut -d' ' -f1 || shasum -a 256 "prisma/schema.prisma" | cut -d' ' -f1)
  info "schema.prisma sha256: ${SCHEMA_HASH}"
else
  fail_now "缺少 prisma/schema.prisma"
fi

SBOM_PATH="/tmp/sbom-${COMMIT_SHA}.spdx.json"
if command -v syft >/dev/null 2>&1; then
  syft packages dir:. -o spdx-json > "${SBOM_PATH}" 2>/dev/null && [ -s "${SBOM_PATH}" ] \
    && pass "SBOM 已生成: ${SBOM_PATH}" \
    || fail_now "SBOM 生成失败（syft 执行异常）"
else
  if [ "${IS_CI}" = "true" ]; then
    fail_now "CI 中缺少 syft（SBOM 为 Phase 0 验收项，不可跳过）"
  else
    tolerate "本机未安装 syft，CI 中为阻断项"
  fi
fi

# ---------- 汇总 ----------
json_arr() { printf '%s\n' "$@" | grep -v '^$' | sed 's/\\/\\\\/g; s/"/\\"/g' | awk 'BEGIN{printf "["} {printf "%s\"%s\"", (NR>1?",":""), $0} END{printf "]"}'; }
STATUS="passed"; RC=0
if [ ${BLOCK} -gt 0 ]; then STATUS="failed"; RC=1; fi

{
  printf '{\n'
  printf '  "commit": "%s",\n' "${COMMIT_SHA}"
  printf '  "timestamp": "%s",\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  printf '  "status": "%s",\n' "${STATUS}"
  printf '  "blockers": %s,\n' "$(json_arr "${BLOCKERS[@]}")"
  printf '  "tolerated": %s,\n' "$(json_arr "${TOLERATED[@]}")"
  printf '  "info": %s,\n' "$(json_arr "${INFO[@]}")"
  printf '  "schema_hash": "%s",\n' "${SCHEMA_HASH}"
  printf '  "blocker_count": %d,\n' "${BLOCK}"
  printf '  "tolerated_count": %d\n' "${TOL}"
  printf '}\n'
} > "${REPORT_FILE}"

echo ""
echo "============================================================"
if [ ${RC} -eq 0 ]; then
  echo "🎉  BUILD VERIFY PASSED — 阻断项 0，登记残留 ${TOL} 项（见报告 tolerated）"
else
  echo "💥  BUILD VERIFY FAILED — 阻断项 ${BLOCK} 项"
  for b in "${BLOCKERS[@]}"; do echo "   - ${b}"; done
fi
echo "   报告: ${REPORT_FILE}"
echo "============================================================"
exit ${RC}
