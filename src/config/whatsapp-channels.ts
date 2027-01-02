/**
 * 平台 WhatsApp 销售通道（主号 + 备用号，游客可见）
 *
 * 背景（2026-12-28 老板拍板）：邮箱通道打通后，WhatsApp 成为当前最有效的海外买家
 * 即时沟通方式。两个号按「主号 + 备用号」展示，不对外暴露分工，避免买家挑号。
 *
 * 为什么单独建文件：
 * - 号码是平台公共销售通道，不是卖家自留 PII；不得放进 SellerContactCard /
 *   contact-visibility.ts / stripContactFields 的隐私闸门语义里。
 * - 网站与小程序共用同一份号码真源，避免三端改号时漏改。
 * - 文案走内联 11 语表，不碰 messages/*.json（项目红线：重序列化会全 DIFF）。
 */

export interface WhatsAppChannel {
  role: "primary" | "backup";
  /** 明文展示，便于用户复制兜底 */
  display: string;
  /** wa.me 用的纯数字：<国家码><号码>，不含 + 与空格 */
  digits: string;
}

export const WHATSAPP_CHANNELS: readonly WhatsAppChannel[] = [
  { role: "primary", display: "+86 17731139379", digits: "8617731139379" },
  { role: "backup", display: "+86 15511395016", digits: "8615511395016" },
];

/** 生成 wa.me 链接；可选预填文案 */
export function whatsappUrl(digits: string, text?: string): string {
  const base = `https://wa.me/${digits}`;
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
}

export interface WhatsAppCopy {
  title: string;
  primary: string;
  backup: string;
  hint: string;
}

export const WHATSAPP_COPY: Record<string, WhatsAppCopy> = {
  zh: {
    title: "WhatsApp 在线咨询",
    primary: "主号",
    backup: "备用号",
    hint: "发图问机况最快。我们不通过聊天通知变更收款账户，付款前请通过官网公布的联系方式电话核实。",
  },
  en: {
    title: "Chat on WhatsApp",
    primary: "Main",
    backup: "Backup",
    hint: "Fastest way to send photos and ask about a machine. We never change bank details by chat — verify by phone using the contact details on this site before paying.",
  },
  ru: {
    title: "Написать в WhatsApp",
    primary: "Основной",
    backup: "Резервный",
    hint: "Быстрее всего отправить фото и уточнить состояние техники. Мы никогда не меняем реквизиты в чате — перед оплатой подтвердите их по телефону через контакты на сайте.",
  },
  ar: {
    title: "تحدث معنا عبر واتساب",
    primary: "الرئيسي",
    backup: "الاحتياطي",
    hint: "الأسرع لإرسال الصور والاستفسار عن حالة الآلة. لا نُغيّر الحساب البنكي عبر المحادثة أبداً — تحقق عبر الهاتف من بيانات الاتصال بالموقع قبل الدفع.",
  },
  de: {
    title: "Per WhatsApp schreiben",
    primary: "Hauptnummer",
    backup: "Ersatznummer",
    hint: "Am schnellsten für Fotos und Fragen zum Zustand der Maschine. Wir ändern Bankdaten niemals im Chat — bestätigen Sie vor der Zahlung telefonisch über die Kontaktdaten auf dieser Website.",
  },
  es: {
    title: "Escríbenos por WhatsApp",
    primary: "Principal",
    backup: "Suplente",
    hint: "La forma más rápida de enviar fotos y consultar el estado de la máquina. Nunca cambiamos datos bancarios por chat: verifique por teléfono con los contactos de este sitio antes de pagar.",
  },
  fr: {
    title: "Écrivez-nous sur WhatsApp",
    primary: "Principal",
    backup: "Secours",
    hint: "Le moyen le plus rapide d'envoyer des photos et de demander l'état de la machine. Nous ne modifions jamais nos coordonnées bancaires par chat : vérifiez par téléphone avant de payer.",
  },
  hi: {
    title: "WhatsApp पर बात करें",
    primary: "मुख्य",
    backup: "वैकल्पिक",
    hint: "मशीन की तस्वीरें भेजने और स्थिति पूछने का सबसे तेज़ तरीका। हम चैट में बैंक विवरण कभी नहीं बदलते — भुगतान से पहले साइट के संपर्क से फ़ोन पर पुष्टि करें।",
  },
  pl: {
    title: "Napisz na WhatsAppie",
    primary: "Główny",
    backup: "Zapasowy",
    hint: "Najszybszy sposób, by wysłać zdjęcia i zapytać o stan maszyny. Nigdy nie zmieniamy danych bankowych na czacie — przed zapłatą potwierdź je telefonicznie przez kontakty na stronie.",
  },
  pt: {
    title: "Fale pelo WhatsApp",
    primary: "Principal",
    backup: "Reserva",
    hint: "A forma mais rápida de enviar fotos e perguntar sobre o estado da máquina. Nunca alteramos dados bancários por chat — confirme por telefone pelos contatos do site antes de pagar.",
  },
  tr: {
    title: "WhatsApp'tan yazın",
    primary: "Ana",
    backup: "Yedek",
    hint: "Fotoğraf göndermek ve makinenin durumunu sormak için en hızlı yol. Banka bilgilerini hiçbir zaman sohbette değiştirmeyiz — ödemeden önce sitedeki iletişimden telefonla doğrulayın.",
  },
};

export function getWhatsappCopy(locale: string): WhatsAppCopy {
  return WHATSAPP_COPY[locale] ?? WHATSAPP_COPY.en;
}
