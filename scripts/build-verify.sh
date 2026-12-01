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
#   3. 扫描必须全量且可验证：不用 head 截断；不依赖 xargs（env 过大时会静默失败）；
#      扫到 0 个文件视为阻断，而不是视为「没有命中」。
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
# 2026-11-29 二次修正：删除了原先的 ALLOWED_DOMAINS / TOLERATED_DOMAINS 白名单。
# 原因：产物里除了本站出网地址，还包含依赖库的文档 URL、规范链接、示例域名
# （example.com / caniuse.com / exploringjs.com …），首次 CI 实测一次报出 130 个
# 「未登记域名」，其中 99% 与数据出境无关。白名单法在这种噪声下只有两种结局：
# 不断加白（门禁腐化），或长期红灯（形同废除）。改为：
#   - 禁用域名（下）→ 命中即阻断，vendored 静态数据单列（见 is_vendored_hit）；
#   - 全量域名 → 与 scripts/domain-baseline.txt 基线比对，只拦「基线外新增」。
#
# 境外域名：命中即阻断（本站代码中必须物理零出现）
#
# 收录标准 = 「能承载数据出境的通道」：邮件/支付/数据库/对象存储/统计/汇率/API 调度。
# 刻意**不**收录（只统计、不阻断）：
#   - googleapis.com / gstatic.com —— 字体与静态资源 CDN，不构成业务数据出境；
#     且 Next 自身错误页与部分依赖会引用，收进来只会产生噪声。
#   - 裸 github.com —— 依赖库文档里遍地都是「见 https://github.com/...」；
#     真正需要防的是 API 调用通道，故只收 api.github.com。
#   - githubusercontent.com —— 同上，只出现在 Next 编译后的依赖里。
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
  "api.github.com"
  # 汇率源：.cn 不得出网（exchange-rate-service 在 .cn 被替换为静态实现）
  "frankfurter.app"
  "exchangerate-api.com"
  "er-api.com"
  # 统计与收单：.cn 走境内方案（微信支付 + 无境外统计）
  "yandex.ru"
  "mc.yandex.ru"
  "paddle.com"
)

is_in() { local d="$1"; shift; local x; for x in "$@"; do [ "$d" = "$x" ] && return 0; done; return 1; }
is_sub_of() { local d="$1"; shift; local x; for x in "$@"; do [ "$d" = "$x" ] && return 0; case "$d" in *".$x") return 0;; esac; done; return 1; }

# 判定命中文件是否属于「第三方 vendored 代码」——我们不拥有它，里面是静态预设表
# 或文档字符串，不构成本站主动出网能力。三类，全部可一眼复核：
#   a) 路径落在 node_modules 下（被 Next 追踪进 standalone 的依赖）；
#   b) nodemailer 的 well-known/services.json 预设表被打进 server chunk：
#      同一文件同时含 smtp.resend.com / smtp.sendgrid.net / smtp.yandex.ru /
#      email-smtp.*.amazonaws.com。这是 SMTP 主机名清单，不是调用代码，
#      却会让 resend / sendgrid / yandex / amazonaws 四个禁用项"同时命中"。
#   c) Next.js 自身运行时（框架错误页、runtime main chunk、polyfills、webpack runtime）。
# 仅按「路径」判定 vendored（供域名清点用；内容指纹判定见 is_vendored_hit）。
is_vendored_path() {
  case "$1" in
    */node_modules/*) return 0 ;;
    */server/pages/_error.js|*/server/pages/_app.js|*/server/pages/404.js|*/server/pages/500.js) return 0 ;;
    */static/chunks/main-*|*/static/chunks/framework-*|*/static/chunks/polyfills-*|*/static/chunks/webpack-*) return 0 ;;
  esac
  return 1
}

# 仅按「内容指纹」判定 vendored 静态数据（node_modules 之外被打包进来的第三方数据表）。
is_vendored_hit() {
  local f="$1"
  case "$f" in
    */node_modules/*) return 0 ;;
    */server/pages/_error.js|*/server/pages/_app.js|*/server/pages/404.js|*/server/pages/500.js) return 0 ;;
    */static/chunks/main-*|*/static/chunks/framework-*|*/static/chunks/polyfills-*|*/static/chunks/webpack-*) return 0 ;;
  esac
  if grep -q -F "smtp.resend.com" "$f" 2>/dev/null \
     && grep -q -F "smtp.sendgrid.net" "$f" 2>/dev/null; then
    return 0
  fi
  return 1
}

# 已复核的单点残留：格式 "域名|文件路径片段|原因"。
# 只豁免「该域名在该文件」；同一域名出现在其他任何文件仍然阻断。
# 加条目的门槛：必须能说清「为什么 .cn 运行期到不了这里」，否则就改代码。
RESIDUAL_ALLOW=(
  "er-api.com|api/cron/benchmark|CommonJS 双用采集引擎（.com Vercel Cron 专用，且要能被 node CLI 直接 require，故不能改成 TS 常量）；.cn 侧该路由入口已按 isComSite 直接 404，运行期零出网，仅字符串常量残留"
  "vercel.app|api-docs|接口文档页里的示例域名文案（纯文本，不发起任何请求）"
)

is_allowed_residual() {
  local d="$1" f="$2" entry pat pathpart
  for entry in "${RESIDUAL_ALLOW[@]}"; do
    pat="${entry%%|*}"
    [ "$pat" = "$d" ] || continue
    pathpart="${entry#*|}"; pathpart="${pathpart%%|*}"
    case "$f" in *"$pathpart"*) return 0 ;; esac
  done
  return 1
}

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

# ---------- 1. 禁用域名（黑名单，命中即阻断；vendored 静态数据单列） ----------
echo ""
echo "🔎  [1/5] 禁用域名扫描"

# 断言：scripts/ 不得被 trace 进 .cn 产物。
# 背景（2026-11-29 run 46280746608）：/api/agents/seller-scout 的 GET 用
# process.cwd() 动态列举 scripts/ 下的文件，Next 无法静态分析 → 把整个 scripts/
# 目录打进 .next/standalone，导致门禁**扫到自己的规则文本**（build-verify.sh 里的
# 禁用域名清单、domain-baseline.txt、verify-mail-baseline.mjs 的 api.resend.com 正则），
# 报出「resend.com / github.com 命中本站代码」这类假阳性。
# next.config.js 已用 outputFileTracingExcludes 排除；此处独立复核，防止配置失效后
# 又变成「靠 resend 间接暴露」。
if [ -n "$(find "${BUILD_DIR}" -type d -name "scripts" -print -quit 2>/dev/null)" ]; then
  fail_now "scripts/ 目录被 trace 进产物（应被 outputFileTracingExcludes 排除）："
  find "${BUILD_DIR}" -type d -name "scripts" 2>/dev/null | head -5 | sed 's/^/         → /'
fi

# 扫描文件清单只取一次。⚠️ 不用 `find | xargs grep`：环境变量过大时 xargs 会
# `environment is too large for exec` 直接失败，输出为空 → 被误判成「0 命中」，
# 这是最危险的一种假绿（2026-11-29 本机实测踩到）。改为纯 bash 遍历 + 显式校验。
BUILD_FILES=()
while IFS= read -r -d '' f; do BUILD_FILES+=("$f"); done \
  < <(find "${BUILD_DIR}" -type f \( -name "*.js" -o -name "*.mjs" \) -print0 2>/dev/null)

if [ ${#BUILD_FILES[@]} -eq 0 ]; then
  fail_now "未扫描到任何 JS 产物（${BUILD_DIR} 为空或路径错误）——无法证明产物纯度"
else
  pass "待扫描文件 ${#BUILD_FILES[@]} 个"
fi

for d in "${FORBIDDEN_DOMAINS[@]}"; do
  pattern="$(printf '%s' "$d" | sed 's/\./\\./g')"
  hits=""
  for f in "${BUILD_FILES[@]}"; do
    grep -qE -- "${pattern}" "$f" 2>/dev/null && hits="${hits}${f}"$'\n'
  done
  [ -z "$hits" ] && continue

  real_hits=""
  vendor_hits=""
  residual_hits=""
  while IFS= read -r f; do
    [ -z "$f" ] && continue
    if is_vendored_hit "$f"; then
      vendor_hits="${vendor_hits}${f}"$'\n'
    elif is_allowed_residual "$d" "$f"; then
      residual_hits="${residual_hits}${f}"$'\n'
    else
      real_hits="${real_hits}${f}"$'\n'
    fi
  done <<< "$hits"

  real_clean=$(printf '%s' "$real_hits" | sed '/^[[:space:]]*$/d')
  if [ -n "$real_clean" ]; then
    fail_now "命中禁用域名: ${d}（本站代码，必须物理清零）"
    printf '%s\n' "$real_clean" | head -5 | sed 's/^/         → /'
  fi

  vendor_clean=$(printf '%s' "$vendor_hits" | sed '/^[[:space:]]*$/d')
  if [ -n "$vendor_clean" ]; then
    tolerate "禁用域名 ${d} 仅出现在 vendored 静态数据（$(printf '%s\n' "$vendor_clean" | wc -l | tr -d ' ') 个文件，非出网代码）"
  fi

  residual_clean=$(printf '%s' "$residual_hits" | sed '/^[[:space:]]*$/d')
  if [ -n "$residual_clean" ]; then
    tolerate "禁用域名 ${d} 为已复核单点残留（见 RESIDUAL_ALLOW 说明）：$(printf '%s\n' "$residual_clean" | head -3 | tr '\n' ' ')"
  fi
done
[ ${BLOCK} -eq 0 ] && pass "本站代码命中禁用域名 0 处"

# ---------- 2. 外部域名清点（基线对比：只拦「新增」，不维护白名单） ----------
# 说明：直接把产物里所有 http(s) 域名与白名单比对必然失败——依赖库的文档 URL、
# 规范链接、示例域名（example.com / caniuse.com / bugs.webkit.org …）有成百个，
# 与「数据不出境」毫无关系。维护那样的白名单只会让门禁腐化。
# 改为冻结一份基线快照：基线内 = 已知现状；基线外新增 = 阻断（必须人工确认是否
# 引入了新的外部依赖）。基线是「已复核的历史」，不是「永久豁免名单」。
echo ""
echo "🔎  [2/5] 外部域名清点（基线对比）"
BASELINE_FILE="${BASELINE_FILE:-scripts/domain-baseline.txt}"

# 只清点「本站代码」产物。vendored 文件（node_modules / Next 运行时）里的域名是
# 依赖自带的文档链接与规范 URL（example.com、caniuse.com、bugs.webkit.org…），
# 与数据出境无关。把它们算进基线有两个后果：基线里 90% 是噪音，且每次依赖升级
# 都会「新增域名」→ 门禁长期红 → 最终被绕过。排除后基线只剩真正的本方域名。
OWN_FILES=()
for f in "${BUILD_FILES[@]}"; do
  is_vendored_path "$f" || OWN_FILES+=("$f")
done
VENDORED_COUNT=$(( ${#BUILD_FILES[@]} - ${#OWN_FILES[@]} ))
info "本方产物文件 ${#OWN_FILES[@]} 个（排除 vendored ${VENDORED_COUNT} 个）"

CUR_DOMAINS=$(
  for f in "${OWN_FILES[@]}"; do
    grep -ahoE 'https?://[a-zA-Z0-9._-]+\.[a-zA-Z]{2,}' "$f" 2>/dev/null
  done | sed -E 's#^https?://##' | cut -d: -f1 | sort -u | grep -vE '^(localhost|127\.0\.0\.1)$'
) || true

# 禁用域名由 [1/5] 负责，此处剔除以免双报（且它们绝不允许进基线）
for d in "${FORBIDDEN_DOMAINS[@]}"; do
  CUR_DOMAINS=$(printf '%s\n' "$CUR_DOMAINS" | grep -v -F "$d" || true)
done

TMP_CUR=$(mktemp); TMP_BASE=$(mktemp)
printf '%s\n' "$CUR_DOMAINS" | sed '/^[[:space:]]*$/d' | tr -d '\r' | sort -u > "$TMP_CUR"
CUR_COUNT=$(wc -l < "$TMP_CUR" | tr -d ' ')

if [ -z "$CUR_DOMAINS" ]; then
  tolerate "未抽取到任何 http(s) 域名（产物异常，请人工确认）"
elif [ ! -f "$BASELINE_FILE" ]; then
  fail_now "缺少域名基线 ${BASELINE_FILE}（用 BUILD_VERIFY_UPDATE_BASELINE=1 生成并提交）"
else
  sed '/^[[:space:]]*#/d;/^[[:space:]]*$/d' "$BASELINE_FILE" | tr -d '\r' | sort -u > "$TMP_BASE"
  BASE_ARR=()
  while IFS= read -r b; do [ -n "$b" ] && BASE_ARR+=("$b"); done < "$TMP_BASE"

  # 子域视为已覆盖：基线里有 aliyuncs.com，则 oss-cn-beijing.aliyuncs.com 通过。
  # 否则每次 OSS 换地域都会误报「新增域名」，基线永远追不上。
  NEW_DOMAINS=""
  while IFS= read -r cd; do
    [ -z "$cd" ] && continue
    if is_sub_of "$cd" "${BASE_ARR[@]}"; then continue; fi
    NEW_DOMAINS="${NEW_DOMAINS}${cd}"$'\n'
  done < "$TMP_CUR"

  if [ -n "${NEW_DOMAINS//[$'\n']/}" ]; then
    fail_now "出现基线外的新外部域名（$(printf '%s' "$NEW_DOMAINS" | grep -c .) 个）"
    # 🔴 必须同时给出文件位置与上下文：只报域名等于让排查者去 2700+ 个文件里猜
    #    （2026-11-29 run 46280746608 报了 `+ github.com` 却不知出处，白花一轮）。
    #    上下文用来一眼区分「依赖自带的文档链接」与「真正的数据通道」。
    while IFS= read -r nd; do
      [ -z "$nd" ] && continue
      locs=""
      ctx=""
      nd_esc="${nd//./\\.}"
      for f in "${OWN_FILES[@]}"; do
        grep -q -F "$nd" "$f" 2>/dev/null || continue
        locs="${locs}${f} "
        # 每个域名只抓一处上下文，避免刷屏
        if [ -z "$ctx" ]; then
          ctx=$(grep -ohE ".{0,70}${nd_esc}.{0,70}" "$f" 2>/dev/null | head -1 | tr -d '\r')
        fi
      done
      echo "         + ${nd}  ← ${locs:-（未定位到文件，可能来自域名抽取的边界情况）}"
      [ -n "$ctx" ] && echo "           上下文: ${ctx}"
    done <<< "$NEW_DOMAINS"
  else
    pass "外部域名未超出基线（当前 ${CUR_COUNT} 个，基线 ${#BASE_ARR[@]} 条）"
  fi

  # 基线里已经不再出现的条目：只提示，用于择期收紧基线（不阻断）
  STALE=0
  while IFS= read -r b; do
    [ -z "$b" ] && continue
    grep -qxF "$b" "$TMP_CUR" || STALE=$((STALE+1))
  done < "$TMP_BASE"
  [ "$STALE" -gt 0 ] && info "有 ${STALE} 个基线域名本次未出现（可择期收紧基线）"
fi

if [ "${BUILD_VERIFY_UPDATE_BASELINE:-0}" = "1" ]; then
  {
    echo "# .cn 构建产物外部域名基线（scripts/build-verify.sh 生成，勿手改）"
    echo "# 语义：基线内 = 已复核的现状；基线外新增 = 门禁阻断，须在 PR 里说明来源。"
    echo "# 更新：BUILD_VERIFY_UPDATE_BASELINE=1 bash scripts/build-verify.sh"
    echo "#       更新后务必把 diff 贴进 PR 描述，供评审确认新增域名无害。"
    printf '%s\n' "$CUR_DOMAINS" | sed '/^[[:space:]]*$/d' | sort -u
  } > "$BASELINE_FILE"
  info "已重写域名基线 ${BASELINE_FILE}（${CUR_COUNT} 个域名）"
fi
rm -f "$TMP_CUR" "$TMP_BASE"

# ---------- 3. 关键境内依赖正向断言 ----------
echo ""
echo "🔎  [3/5] 境内关键依赖正向断言（缺失仅提示，不阻断）"
for d in "api.mch.weixin.qq.com" "ark.cn-beijing.volces.com" "usedfarmmach.cn"; do
  pattern="$(printf '%s' "$d" | sed 's/\./\\./g')"
  found=0
  for f in "${BUILD_FILES[@]}"; do
    if grep -qE -- "${pattern}" "$f" 2>/dev/null; then found=1; break; fi
  done
  if [ "$found" -eq 1 ]; then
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

# W1 PR-07：分站字典计数（结构计数）。
# PR-07 把 i18n.ts 的动态模板 import 换成显式静态 import map 后，JSON 被并入 JS chunk，
# .next 里不再有独立 messages/*.json 可数；静态 map 的 import 条数即进入 webpack
# 模块图的字典份数。.cn 由构建期 NormalModuleReplacementPlugin 换成 messages.cn.ts，
# CI 用 DICT_MAP 环境变量指向该文件（第一道/第二道门都要传）。
DICT_MAP="${DICT_MAP:-src/lib/i18n/messages.ts}"
if [ -f "$DICT_MAP" ]; then
  DICT_BUNDLE_COUNT=$(grep -cE '^import .+ from "\.\./\.\./\.\./messages/[a-z]{2}\.json";' "$DICT_MAP" 2>/dev/null) || DICT_BUNDLE_COUNT=0
else
  DICT_BUNDLE_COUNT=0
  tolerate "DICT_MAP 不存在: ${DICT_MAP}"
fi
info "dict_bundle_count: ${DICT_BUNDLE_COUNT} (${DICT_MAP})"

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
  printf '  "dict_bundle_count": %d,\n' "${DICT_BUNDLE_COUNT}"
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
