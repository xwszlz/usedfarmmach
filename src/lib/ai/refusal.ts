/**
 * AI 内容过滤命中时的通用拒答文案。
 *
 * - 只返回统一话术，不暴露命中了哪条规则 / 哪个关键词，避免被反向探测。
 * - 文案自带「仅供参考 + 以线下实地评估为准」免责，与报告页脚、用户协议口径一致。
 * - 服务端模块：只被 ark-client 引用，不进前端 bundle。
 */
export type AiGuardLang = "zh" | "en";

export const AI_REFUSAL_TEXT: Record<AiGuardLang, string> = {
  zh: "抱歉，该请求涉及敏感或违法内容，我无法提供帮助。本平台 AI 生成内容仅供参考，交易决策以线下实地评估为准。",
  en: "Sorry, this request involves sensitive or unlawful content and I cannot assist. AI-generated content on this platform is for reference only; on-site appraisal prevails.",
};

export function getRefusalText(lang: AiGuardLang): string {
  return AI_REFUSAL_TEXT[lang] ?? AI_REFUSAL_TEXT.en;
}
