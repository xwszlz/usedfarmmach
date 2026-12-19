import { ShieldAlert } from "lucide-react";

/**
 * 全站反诈提示（游客可见，纯服务端组件）
 *
 * 背景（2026-12-19）：有人冒用 usedfarmmach.com 客服邮箱向买家发
 * "Re: Purchase Order / Re: Proceed with payment / No changes in bank details"
 * 等邮件实施商务邮件诈骗（BEC），诱导买家向"新账户"汇款。故全站常驻提示：
 * 平台绝不会通过邮件通知变更收款账户，付款前必须电话核实。
 *
 * 为什么不进 8 语字典：messages/*.json 重序列化会全 DIFF（项目红线），
 * 沿用 platform-contact-card 的内联 LABELS 模式，11 语齐全、.cn 的 zh/en 亦覆盖。
 * 纯展示组件：无登录/会话依赖、无外部服务调用，.cn 构建期不引入任何境外端点。
 */
const LABELS: Record<string, string> = {
  zh: "反诈提醒：我们不会通过邮件通知变更收款账户，也不会要求汇款至新账户。付款前请通过官网公布的联系方式电话核实。",
  en: "Fraud alert: We will never notify you of any change to our bank account by email, nor ask you to remit payment to a new account. Verify by phone using the contact details published on this site before paying.",
  ru: "Внимание, мошенничество: мы никогда не уведомляем об изменении наших банковских реквизитов по электронной почте и не просим переводить деньги на новый счёт. Перед оплатой подтвердите реквизиты по телефону через контакты на этом сайте.",
  ar: "تنبيه احتيال: لن نُخبرك أبداً بتغيير حسابنا البنكي عبر البريد الإلكتروني، ولن نطلب منك التحويل إلى حساب جديد. تحقق عبر الهاتف باستخدام بيانات الاتصال المنشورة في هذا الموقع قبل الدفع.",
  de: "Betrugswarnung: Wir informieren Sie niemals per E-Mail über eine Änderung unserer Bankverbindung und bitten Sie nicht, auf ein neues Konto zu überweisen. Bestätigen Sie die Daten vor der Zahlung telefonisch über die auf dieser Website veröffentlichten Kontaktdaten.",
  es: "Alerta de fraude: Nunca le notificaremos por correo electrónico ningún cambio en nuestra cuenta bancaria, ni le pediremos que realice una transferencia a una cuenta nueva. Verifique por teléfono con los datos de contacto publicados en este sitio antes de pagar.",
  fr: "Alerte fraude : Nous ne vous informerons jamais par e-mail d'un changement de notre compte bancaire et ne vous demanderons pas de virer des fonds vers un nouveau compte. Vérifiez par téléphone avec les coordonnées publiées sur ce site avant de payer.",
  hi: "धोखाधड़ी चेतावनी: हम आपको कभी भी ईमेल द्वारा हमारे बैंक खाते में परिवर्तन की सूचना नहीं देते, और न ही नए खाते में धन भेजने का अनुरोध करते हैं। भुगतान से पहले इस साइट पर प्रकाशित संपर्क विवरण से फ़ोन पर पुष्टि करें।",
  pl: "Ostrzeżenie o oszustwie: Nigdy nie informujemy e-mailem o zmianie naszego konta bankowego i nie prosimy o przelew na nowy rachunek. Przed zapłatą potwierdź dane telefonicznie, korzystając z danych kontaktowych opublikowanych na tej stronie.",
  pt: "Alerta de fraude: Nunca notificaremos por e-mail qualquer alteração da nossa conta bancária, nem pediremos que você faça uma transferência para uma nova conta. Confirme por telefone usando os contatos publicados neste site antes de pagar.",
  tr: "Dolandırıcılık uyarısı: Banka hesabımızın değiştiğini hiçbir zaman e-posta ile bildirmeyiz ve yeni bir hesaba para göndermenizi istemeyiz. Ödeme yapmadan önce bu sitede yayınlanan iletişim bilgileriyle telefon doğrulaması yapın.",
};

export function AntiFraudNotice({ locale }: { locale: string }) {
  const text = LABELS[locale] ?? LABELS.en;
  return (
    <div className="mt-6 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-center dark:border-amber-900 dark:bg-amber-950/40">
      <p className="flex items-start justify-center gap-2 text-xs leading-relaxed text-amber-800 dark:text-amber-200">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden />
        <span>{text}</span>
      </p>
    </div>
  );
}
