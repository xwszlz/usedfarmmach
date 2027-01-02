/**
 * WhatsApp 通道真源的 `.cn` 构建占位实现（结构性替换）
 *
 * 与 components/ui/whatsapp-channels.disabled.tsx 配套：.cn 构建下本模块
 * 不含任何号码与 wa.me 字面量，确保 build-verify.sh 的域名基线门禁通过。
 * 若被意外调用则显式抛错，暴露分站隔离缺陷。
 */

export interface WhatsAppChannel {
  role: "primary" | "backup";
  display: string;
  digits: string;
}

export const WHATSAPP_CHANNELS: readonly WhatsAppChannel[] = [];
export const WHATSAPP_COPY: Record<
  string,
  { title: string; primary: string; backup: string; hint: string }
> = {};

export function whatsappUrl(_digits: string, _text?: string): string {
  throw new Error("[whatsapp] .cn 构建中 WhatsApp 通道已禁用，此调用不应发生");
}

export function getWhatsappCopy(_locale: string): {
  title: string;
  primary: string;
  backup: string;
  hint: string;
} {
  throw new Error("[whatsapp] .cn 构建中 WhatsApp 通道已禁用，此调用不应发生");
}
