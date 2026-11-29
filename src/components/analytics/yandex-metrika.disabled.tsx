/**
 * Yandex Metrica 埋点（.cn 占位实现）
 *
 * `.cn` 构建时由 next.config.js 的 NormalModuleReplacementPlugin 替换
 * `yandex-metrika` 模块指向本文件，产物内不含任何境外统计地址与上报代码。
 *
 * 合规依据：`.cn` 向俄罗斯统计服务上报用户行为（含 webvisor 会话录制）
 * 属于个人信息出境，与「数据不出境」红线冲突；`.cn` 侧不接任何境外统计。
 */
export function YandexMetrika() {
  return null;
}
