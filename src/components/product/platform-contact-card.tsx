import { Mail } from "lucide-react";
import { getSalesEmail } from "@/config/support-email";
import { WhatsAppChannels } from "@/components/ui/whatsapp-channels";

/**
 * 平台联系邮箱（游客可见，独立于卖家自有联系方式卡片）
 *
 * 为什么单独做一个组件、不放进 SellerContactCard：
 * - SellerContactCard 是「卖家自留联系方式」，强制登录 + 字段级 PII 闸门（老板 2026-11-22 拍板，不能动）。
 * - 本组件展示的是「平台公共销售邮箱」，不是卖家 PII，没有登录必要——买家不登录也能联系到我们，
 *   由平台转达给卖家。这正是存量神雕产品（卖家没留自己的联系方式）的兜底联系通道。
 * - 邮箱按站点取 getSalesEmail()：.com=sales@usedfarmmach.com，.cn 回退=support@shendiaotech.cn，
 *   单一真源，绝不在此硬编码地址。
 *
 * 纯服务端组件（不声明客户端指令）：邮箱是公开信息，SSR 直接出链接，爬虫可见也无妨。
 */

const LABELS: Record<string, { title: string; hint: string }> = {
  zh: {
    title: "平台联系邮箱",
    hint: "发邮件给我们的销售团队，我们会尽快回复并协助您联系卖家。",
  },
  en: {
    title: "Platform contact email",
    hint: "Email our sales team — we'll reply promptly and help you reach the seller.",
  },
  ru: {
    title: "Контактная почта платформы",
    hint: "Напишите нашей службе продаж — мы ответим и поможем связаться с продавцом.",
  },
  ar: {
    title: "بريد المنصة للتواصل",
    hint: "راسل فريق المبيعات لدينا وسنرد عليك ونhelpك بالتواصل مع البائع.",
  },
  de: {
    title: "Kontakt-E-Mail der Plattform",
    hint: "Schreiben Sie unserem Vertriebsteam — wir antworten schnell und vermitteln den Kontakt zum Verkäufer.",
  },
  es: {
    title: "Correo de contacto de la plataforma",
    hint: "Escriba a nuestro equipo de ventas: le responderemos y le ayudaremos a contactar con el vendedor.",
  },
  fr: {
    title: "E-mail de contact de la plateforme",
    hint: "Écrivez à notre équipe commerciale — nous vous répondrons et vous mettrons en relation avec le vendeur.",
  },
  hi: {
    title: "प्लेटफ़ॉर्म संपर्क ईमेल",
    hint: "हमारी बिक्री टीम को ईमेल करें — हम जल्द जवाब देंगे और विक्रेता से संपर्क करने में मदद करेंगे।",
  },
  pl: {
    title: "E-mail kontaktowy platformy",
    hint: "Napisz do naszego zespołu sprzedaży — szybko odpowiemy i pomożemy skontaktować się ze sprzedawcą.",
  },
  pt: {
    title: "E-mail de contato da plataforma",
    hint: "Escreva para nossa equipe de vendas — responderemos em breve e ajudaremos você a falar com o vendedor.",
  },
  tr: {
    title: "Platform iletişim e-postası",
    hint: "Satış ekibimize e-posta gönderin — hızlı yanıt verip satıcıyla iletişim kurmanıza yardımcı olacağız.",
  },
};

export function PlatformContactCard({ locale }: { locale: string }) {
  const email = getSalesEmail();
  const label = LABELS[locale] ?? LABELS.en;
  return (
    <div className="mt-3 rounded-lg border border-border/60 bg-muted/40 p-3">
      <div className="flex items-start gap-2">
        <Mail className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
        <div className="min-w-0">
          <p className="text-xs font-medium text-foreground">{label.title}</p>
          <a
            href={`mailto:${email}`}
            className="break-all text-sm font-medium text-accent-700 hover:underline"
          >
            {email}
          </a>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{label.hint}</p>
        </div>
      </div>
      <div className="mt-3">
        <WhatsAppChannels locale={locale} />
      </div>
    </div>
  );
}
