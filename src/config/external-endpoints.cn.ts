/**
 * 境外端点集中登记（.cn 版）
 *
 * 本文件不直接 import，而是在 `SITE=cn` 构建时由 next.config.js 的
 * NormalModuleReplacementPlugin 替换掉 `external-endpoints.ts`。
 *
 * 所有值改为自有域名下的占位路径：
 *   1. 产物内不含任何境外域名，`scripts/build-verify.sh` 可对境外域名做零容忍；
 *   2. 即便某条代码路径漏了分站守卫，请求也只会打到本域（fail-closed，
 *      不会真的把数据送出境外）；
 *   3. 占位路径本身不提供服务，一旦被调用会在服务端日志里留下痕迹，便于排查。
 *
 * 注意：真正的境外能力在 .cn 侧必须另有境内替代（微信支付替代 Paddle、
 * 本地静态汇率表替代 Frankfurter），本文件只负责「不出境」这一层。
 */

const CN_DISABLED_BASE = "https://usedfarmmach.cn/__disabled__";

export const FX_PRIMARY_BASE_URL = `${CN_DISABLED_BASE}/fx-primary`;
export const FX_FALLBACK_BASE_URL = `${CN_DISABLED_BASE}/fx-fallback`;
// 展示名同样不得含境外域名。.cn 侧汇率更新通道整体关闭（refreshAllRates 已按
// isComSite fail-closed），这两个值只会出现在只读展示的 source 字段里。
export const FX_PRIMARY_NAME = "cn-static";
export const FX_FALLBACK_NAME = "cn-static";
export const PADDLE_JS_SRC = `${CN_DISABLED_BASE}/paddle.js`;
export const YANDEX_METRIKA_HOST = `${CN_DISABLED_BASE}/yandex`;
export const PADDLE_API_BASE = `${CN_DISABLED_BASE}/paddle-api`;
export const PADDLE_SANDBOX_API_BASE = `${CN_DISABLED_BASE}/paddle-sandbox-api`;
export const GITHUB_API_BASE = `${CN_DISABLED_BASE}/github-api`;
export const GITHUB_WEB_BASE = `${CN_DISABLED_BASE}/github-web`;
