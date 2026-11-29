/**
 * 境外端点集中登记（.com 版）
 *
 * 为什么单列一个文件：`.cn` 构建要求产物内**物理零命中**境外域名（数据不出境红线）。
 * 散落在 service / 组件里的 URL 字符串会被原样打进客户端与服务端 chunk，
 * 即使运行期有 `isComSite()` 守卫也挡不住产物被扫描命中。
 *
 * 故把所有境外 URL 收敛到此文件，`next.config.js` 在 `SITE=cn` 时用
 * NormalModuleReplacementPlugin 把本模块整体替换为 `external-endpoints.cn.ts`
 * （值改为境内占位）。改一处、两站自动分流，新增境外服务只需在此登记。
 *
 * 🔴 新增境外 URL 时：必须同时更新 external-endpoints.cn.ts，
 *    否则 .cn 产物会带出真实境外地址，被 scripts/build-verify.sh 拦下。
 */

/** 汇率主源（exchangerate-api.com，免费层 1500 请求/月） */
export const FX_PRIMARY_BASE_URL = "https://v6.exchangerate-api.com/v6";

/** 汇率备用源（Frankfurter，免 key） */
export const FX_FALLBACK_BASE_URL = "https://api.frankfurter.app";

/**
 * 汇率源的**展示名**（写入 ExchangeRate.source 字段 / 接口返回的 source）。
 *
 * 这两个常量存在的唯一原因：名字里含域名，会被原样打进 server chunk。
 * 仅替换 baseUrl 不够——`name: 'exchangerate-api.com'` 这种字符串照样命中
 * 境内外扫描（2026-11-29 CI run 46280746608 报出的真实残留即此一处）。
 */
export const FX_PRIMARY_NAME = "exchangerate-api.com";
export const FX_FALLBACK_NAME = "Frankfurter.app";

/** Paddle 结账 SDK（仅 .com 使用；.cn 走微信支付） */
export const PADDLE_JS_SRC = "https://cdn.paddle.com/paddle/v2/paddle.js";

/** Yandex Metrica 主机（仅 .com 使用；.cn 不加载任何境外统计） */
export const YANDEX_METRIKA_HOST = "https://mc.yandex.ru";

/**
 * Paddle 服务端 API（仅 .com 使用）。
 * .cn 侧结账走微信支付，payments/paddle.ts 在 .cn 为死代码，
 * 但字符串会被打进 server chunk，故必须在此登记以便构建期替换。
 */
export const PADDLE_API_BASE = "https://api.paddle.com";
export const PADDLE_SANDBOX_API_BASE = "https://sandbox-api.paddle.com";

/**
 * GitHub API / Web（#1 卖方采集 agent 的 workflow_dispatch 通道 + run 链接回填）。
 * 仅 .com 云端模式使用；.cn 侧 execute.ts 已在入口按 SITE=cn 短路，
 * .cn 采集由 cn-scout 容器定时任务走本地 Python，不经过 GitHub。
 */
export const GITHUB_API_BASE = "https://api.github.com";
export const GITHUB_WEB_BASE = "https://github.com";
