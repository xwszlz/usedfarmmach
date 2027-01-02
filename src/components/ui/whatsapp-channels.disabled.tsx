/**
 * WhatsApp 展示组件的 `.cn` 构建占位实现（结构性替换）
 *
 * 背景（2027-01-02 老板拍板）：WhatsApp 仅用于 .com 国际站买家沟通，
 * 国内站 .cn 不展示 WhatsApp 入口；同时 .cn 构建产物须保持 External Domain
 * 基线不变（build-verify.sh `[2/5]` 会阻断基线外新域名 wa.me）。
 *
 * 与 email/provider-resend.disabled.ts、analytics/yandex-metrika.disabled.tsx
 * 同一机制：next.config.js 在 SITE=cn 时用 NormalModuleReplacementPlugin 把
 * 本组件替换进模块图，不依赖 Terser 死代码消除，产物物理上零命中 wa.me 与号码。
 * 若真被渲染说明构建替换失败（返回 null 而非抛错，避免整页崩溃）。
 */
export function WhatsAppChannels(_props: {
  locale: string;
  variant?: "card" | "inline";
}) {
  return null;
}
