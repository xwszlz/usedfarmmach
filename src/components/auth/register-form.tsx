"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { CheckCircle2, Home, Mail, UserPlus } from "lucide-react";
import { isComSite } from "@/config/site";
import { getCountryOptions, getProvinceOptions } from "@/config/regions";
import {
  applyDraft,
  clearDraft,
  collectDraft,
  readDraft,
  writeDraft,
  type DraftSpec,
} from "@/lib/form-draft";

interface RegisterFormProps {
  locale: string;
}

/**
 * 注册表单草稿的字段白名单（机制见 `src/lib/form-draft.ts` 顶部）。
 *
 * 🔴 `password` / `confirmPassword` **故意不在名单里**：草稿落在 sessionStorage，多数
 * 浏览器重启/崩溃恢复后它还在盘上，同源任意 XSS 也读得到，密码不配进这个名单。
 * 好消息是老板报的那个场景已经不靠它了 —— 点《数据出境》条款现在是**新标签打开**，
 * 原标签的表单动都不动，密码也不丢；只有手动刷新页面才需要重填密码。
 *
 * `smsCode` 同样不入草稿：验证码 5 分钟就过期，存下来只会让用户看到一个必然失败的旧码。
 */
const REGISTER_DRAFT: DraftSpec = {
  key: "ufm:register-draft:v1",
  textFields: ["username", "email", "phone", "companyName", "country", "province", "role"],
  checkboxFields: ["consent"],
};

/**
 * 短信验证码相关的 8 语提示文案。
 *
 * 同上，内联而不进 `messages/*.json`（那 8 个文件不可重序列化）。
 * `.cn` 站只有 zh/en，其余语言仅作兜底（`.com` 不显示这些控件）。
 */
const SMS_COPY: Record<
  string,
  { label: string; placeholder: string; send: string; sending: string; resend: string; gotCode: string; phoneInvalid: string; codeRequired: string }
> = {
  zh: {
    label: "短信验证码",
    placeholder: "6 位数字",
    send: "获取验证码",
    sending: "发送中…",
    resend: "重新获取",
    gotCode: "验证码已发至",
    phoneInvalid: "请输入正确的 11 位手机号",
    codeRequired: "请填写 6 位短信验证码",
  },
  en: {
    label: "SMS code",
    placeholder: "6 digits",
    send: "Get code",
    sending: "Sending…",
    resend: "Resend",
    gotCode: "Code sent to",
    phoneInvalid: "Please enter a valid 11-digit mobile number",
    codeRequired: "Please enter the 6-digit SMS code",
  },
  ru: {
    label: "Код из SMS",
    placeholder: "6 цифр",
    send: "Получить код",
    sending: "Отправка…",
    resend: "Отправить снова",
    gotCode: "Код отправлен на",
    phoneInvalid: "Введите корректный 11-значный номер",
    codeRequired: "Введите 6-значный код из SMS",
  },
  es: {
    label: "Código SMS",
    placeholder: "6 dígitos",
    send: "Obtener código",
    sending: "Enviando…",
    resend: "Reenviar",
    gotCode: "Código enviado a",
    phoneInvalid: "Introduce un número de 11 dígitos válido",
    codeRequired: "Introduce el código SMS de 6 dígitos",
  },
  pt: {
    label: "Código SMS",
    placeholder: "6 dígitos",
    send: "Obter código",
    sending: "Enviando…",
    resend: "Reenviar",
    gotCode: "Código enviado para",
    phoneInvalid: "Informe um número de 11 dígitos válido",
    codeRequired: "Informe o código SMS de 6 dígitos",
  },
  fr: {
    label: "Code SMS",
    placeholder: "6 chiffres",
    send: "Obtenir le code",
    sending: "Envoi…",
    resend: "Renvoyer",
    gotCode: "Code envoyé au",
    phoneInvalid: "Saisissez un numéro à 11 chiffres valide",
    codeRequired: "Saisissez le code SMS à 6 chiffres",
  },
  ar: {
    label: "رمز SMS",
    placeholder: "6 أرقام",
    send: "احصل على الرمز",
    sending: "جارٍ الإرسال…",
    resend: "إعادة الإرسال",
    gotCode: "تم إرسال الرمز إلى",
    phoneInvalid: "أدخل رقمًا صحيحًا من 11 رقمًا",
    codeRequired: "أدخل رمز SMS المكوّن من 6 أرقام",
  },
  hi: {
    label: "SMS कोड",
    placeholder: "6 अंक",
    send: "कोड प्राप्त करें",
    sending: "भेजा जा रहा है…",
    resend: "फिर से भेजें",
    gotCode: "कोड भेजा गया",
    phoneInvalid: "कृपया 11 अंकों का सही मोबाइल नंबर दर्ज करें",
    codeRequired: "कृपया 6 अंकों का SMS कोड दर्ज करें",
  },
};

/**
 * 「已恢复草稿」提示的 8 语文案。
 *
 * 刻意内联在这里而不是塞进 `messages/*.json`：那 8 个文件不可重序列化（见项目铁律），
 * 为一句提示去对 8 个文件做字节级手术不值当。跟联系页 `ContactClient` 的做法一致。
 */
const DRAFT_RESTORED_HINT: Record<string, string> = {
  zh: "已恢复你上次填写的内容，密码需要重新输入。",
  en: "We restored what you entered earlier. Please re-enter your password.",
  ru: "Мы восстановили ранее введённые данные. Пароль нужно ввести заново.",
  es: "Hemos restaurado los datos que introdujiste antes. Vuelve a escribir la contraseña.",
  pt: "Restauramos os dados que você preencheu antes. Digite a senha novamente.",
  fr: "Nous avons restauré ce que vous aviez saisi. Veuillez saisir à nouveau votre mot de passe.",
  ar: "استعدنا البيانات التي أدخلتها سابقًا. يرجى إعادة إدخال كلمة المرور.",
  hi: "आपने पहले जो जानकारी भरी थी, वह बहाल कर दी गई है। कृपया अपना पासवर्ड फिर से दर्ज करें।",
};

/**
 * 「注册成功」卡片的 8 语文案。
 *
 * 同上，内联而不进 `messages/*.json`（那 8 个文件不可重序列化，为一个新页面做字节级手术不划算）。
 */
interface SuccessCopy {
  title: string;
  body: string;
  goHome: string;
  resend: string;
  resending: string;
  resent: string;
  resendErr: string;
  noEmailHint: string;
}

const SUCCESS_COPY: Record<string, SuccessCopy> = {
  zh: {
    title: "注册成功",
    body: "账号已创建，并已为你自动登录。",
    goHome: "进入首页",
    resend: "没收到验证邮件？点此重新发送",
    resending: "发送中…",
    resent: "已重新发送，请查收（先看垃圾邮件文件夹）",
    resendErr: "发送失败，请稍后再试",
    noEmailHint: "你没有填写邮箱，稍后可在账号资料中补充并验证。",
  },
  en: {
    title: "Account created",
    body: "Your account is ready and you are signed in.",
    goHome: "Go to homepage",
    resend: "Didn't get the verification email? Resend it",
    resending: "Sending…",
    resent: "Sent again. Please check your inbox (and spam folder).",
    resendErr: "Could not send. Please try again later.",
    noEmailHint: "You did not provide an email. You can add and verify one later.",
  },
  ru: {
    title: "Регистрация завершена",
    body: "Аккаунт создан, вы вошли в систему.",
    goHome: "На главную",
    resend: "Не получили письмо? Отправить снова",
    resending: "Отправка…",
    resent: "Письмо отправлено повторно. Проверьте почту и папку «Спам».",
    resendErr: "Не удалось отправить. Попробуйте позже.",
    noEmailHint: "Вы не указали email. Его можно добавить и подтвердить позже.",
  },
  es: {
    title: "Registro completado",
    body: "Tu cuenta está lista y has iniciado sesión.",
    goHome: "Ir al inicio",
    resend: "¿No recibiste el correo? Reenviar",
    resending: "Enviando…",
    resent: "Reenviado. Revisa tu bandeja de entrada y la carpeta de spam.",
    resendErr: "No se pudo enviar. Inténtalo más tarde.",
    noEmailHint: "No indicaste un correo. Puedes añadirlo y verificarlo más tarde.",
  },
  pt: {
    title: "Cadastro concluído",
    body: "Sua conta foi criada e você já está conectado.",
    goHome: "Ir para a página inicial",
    resend: "Não recebeu o e-mail? Reenviar",
    resending: "Enviando…",
    resent: "Reenviado. Verifique sua caixa de entrada e o spam.",
    resendErr: "Não foi possível enviar. Tente novamente mais tarde.",
    noEmailHint: "Você não informou um e-mail. Pode adicionar e verificar depois.",
  },
  fr: {
    title: "Inscription réussie",
    body: "Votre compte est créé et vous êtes connecté.",
    goHome: "Aller à l’accueil",
    resend: "Vous n’avez pas reçu l’e-mail ? Renvoyer",
    resending: "Envoi…",
    resent: "E-mail renvoyé. Vérifiez votre boîte de réception et les spams.",
    resendErr: "Envoi impossible. Réessayez plus tard.",
    noEmailHint: "Vous n’avez pas indiqué d’e-mail. Vous pourrez l’ajouter et le vérifier plus tard.",
  },
  ar: {
    title: "تم إنشاء الحساب",
    body: "تم إنشاء حسابك وتم تسجيل دخولك تلقائيًا.",
    goHome: "الانتقال إلى الصفحة الرئيسية",
    resend: "لم تستلم رسالة التحقق؟ أعد الإرسال",
    resending: "جارٍ الإرسال…",
    resent: "تمت إعادة الإرسال. يرجى التحقق من بريدك ومجلد الرسائل غير المرغوب فيها.",
    resendErr: "تعذّر الإرسال. حاول لاحقًا.",
    noEmailHint: "لم تُدخل بريدًا إلكترونيًا. يمكنك إضافته والتحقق منه لاحقًا.",
  },
  hi: {
    title: "पंजीकरण सफल",
    body: "आपका खाता बन गया है और आप साइन इन हैं।",
    goHome: "होम पेज पर जाएँ",
    resend: "सत्यापन ईमेल नहीं मिला? फिर से भेजें",
    resending: "भेजा जा रहा है…",
    resent: "फिर से भेज दिया गया। अपना इनबॉक्स और स्पैम फ़ोल्डर देखें।",
    resendErr: "भेजा नहीं जा सका। बाद में पुनः प्रयास करें।",
    noEmailHint: "आपने ईमेल नहीं दिया। इसे बाद में जोड़कर सत्यापित कर सकते हैं।",
  },
};

// 重定向目标净化：只接受「解析后同源」的站内路径。
// 用 WHATWG URL 解析再比对 origin，天然免疫 //evil.com、/\evil.com、\\evil.com、
// javascript:、前导 tab 等解析期绕过手法（字符串前缀检查做不到这一点）。
function resolveSafeRedirect(raw: string | null, fallback: string): string {
  if (!raw || typeof window === "undefined") return fallback;
  try {
    const resolved = new URL(raw, window.location.origin);
    if (resolved.origin !== window.location.origin) return fallback;
    // 防御：pathname 解码后若出现 "\" 或以 "//" 开头，下游再解析可能变成 authority/外站 → 拒绝
    const decodedPath = decodeURIComponent(resolved.pathname);
    if (decodedPath.includes("\\") || decodedPath.startsWith("//")) return fallback;
    return resolved.pathname + resolved.search + resolved.hash;
  } catch {
    return fallback;
  }
}

export function RegisterForm({ locale }: RegisterFormProps) {
  const t = useTranslations("auth.register");
  // 数据出境单独同意仅在 .com 站适用（.cn 数据境内存储，不出境）
  const isCom = isComSite();
  // 短信验证码文案：`.cn` 站点用 zh/en，其余语言按表回落
  const smsCopy = SMS_COPY[locale] || SMS_COPY.zh;
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  // 数据出境单独同意（后端 register 已强制校验 dataCrossBorderConsent）
  const [consent, setConsent] = useState(false);

  const formRef = useRef<HTMLFormElement>(null);
  // 是否真的恢复出了内容 —— 决定要不要显示「已恢复上次填写的内容」
  const [draftRestored, setDraftRestored] = useState(false);

  /**
   * 短信验证码状态（仅 `.cn` 使用）。
   *
   * 手机号本身**不做受控**：草稿机制按 `name` 直接读写 DOM，
   * 受控 input 会被 React 的 value 覆盖回上一次 state，导致草稿恢复后号码消失。
   * 需要号码时统一从 `formRef.current` 里取。
   */
  const [smsCode, setSmsCode] = useState("");
  const [countdown, setCountdown] = useState(0);
  const [sendingCode, setSendingCode] = useState(false);
  const [codeSentTo, setCodeSentTo] = useState("");

  // 倒计时：setTimeout 每次减 1，比 setInterval 更不容易在组件卸载后继续跑
  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [countdown]);

  /**
   * 注册成功态（2026-11-28 老板实测反馈）。
   *
   * 旧的收尾是 `router.push(target)` 紧接着 `window.location.reload()`：
   * reload 会把还没完成的客户端跳转打断，并重载**当前**的 `/auth/register`，
   * 结果就是「已经登录了（header 显示积分/退出）但页面还是空白注册表单」。
   * 现在改为同页切成功卡片，由用户点按钮再走 `router.push`，不再 reload。
   */
  const [registered, setRegistered] = useState(false);
  const [registeredEmail, setRegisteredEmail] = useState("");
  const [continueHref, setContinueHref] = useState("");
  const [resendState, setResendState] = useState<"idle" | "sending" | "sent" | "error">("idle");

  /**
   * 恢复草稿。必须放在 effect 里，不能在 useState 初始化函数里读：
   * 首屏走服务端渲染，那时没有 sessionStorage，读到空值、到客户端才补上，
   * 首屏 DOM 与客户端不一致会直接触发 hydration 报错。
   */
  useEffect(() => {
    const form = formRef.current;
    if (!form) return;
    const draft = readDraft(REGISTER_DRAFT);
    if (!applyDraft(form, draft, REGISTER_DRAFT)) return;
    // 勾选框是受控的（checked={consent}），DOM 改了还得同步 state，否则下次渲染被 React 抹掉
    if (draft?.consent === true && isCom) setConsent(true);
    setDraftRestored(true);
  }, [isCom]);

  /**
   * 表单任意字段一变就存一次草稿。8 个字段序列化出来一百多字节，
   * sessionStorage 同步写这个量级完全感觉不到，不值得为它引防抖。
   */
  const handleDraftChange = useCallback(() => {
    writeDraft(REGISTER_DRAFT, collectDraft(formRef.current, REGISTER_DRAFT));
  }, []);

  /**
   * 发送短信验证码（仅 `.cn`）。
   *
   * 手机号从表单 DOM 里读（不做受控，理由见 smsCode 状态的注释）。
   * 返回体里的 `retryAfterSeconds` 会直接灌进倒计时，让"发送过于频繁"这类
   * 429 也能给出准确的剩余等待时间，而不是干巴巴一句"稍后再试"。
   */
  async function handleSendCode() {
    setError("");
    const raw = (formRef.current?.elements.namedItem("phone") as HTMLInputElement | null)?.value || "";
    const phone = raw.replace(/[^\d]/g, "").replace(/^0086/, "").replace(/^86(?=\d{11}$)/, "");

    if (!/^1[3-9]\d{9}$/.test(phone)) {
      setError(smsCopy.phoneInvalid);
      return;
    }

    setSendingCode(true);
    try {
      const res = await fetch("/api/auth/sms/send-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, scene: "register" }),
      });
      const data = await res.json();
      if (data.success) {
        setCountdown(data.data?.cooldownSeconds ?? 60);
        setCodeSentTo(data.data?.phoneMasked || phone);
      } else {
        setError(data.error || t("error"));
        if (typeof data.retryAfterSeconds === "number" && data.retryAfterSeconds > 0) {
          setCountdown(Math.min(data.retryAfterSeconds, 3600));
        }
      }
    } catch {
      setError(t("error"));
    } finally {
      setSendingCode(false);
    }
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError("");

    const form = e.currentTarget;
    const username = (form.elements.namedItem("username") as HTMLInputElement).value.trim();
    const password = (form.elements.namedItem("password") as HTMLInputElement).value;
    const confirmPassword = (form.elements.namedItem("confirmPassword") as HTMLInputElement).value;

    // 用户名校验
    if (username.length < 3) {
      setError(t("usernameTooShort") || "用户名至少3位");
      setLoading(false);
      return;
    }

    // 密码至少6位
    if (password.length < 6) {
      setError(t("passwordTooShort") || "密码至少6位");
      setLoading(false);
      return;
    }

    if (password !== confirmPassword) {
      setError(t("passwordMismatch"));
      setLoading(false);
      return;
    }

    // 数据出境单独同意：未勾选则拦截（后端亦强制校验）
    if (isCom && !consent) {
      setError(t("crossBorderConsentRequired") || "请勾选并同意《数据出境》单独同意条款");
      setLoading(false);
      return;
    }

    /**
     * `.cn` 站：手机号与短信验证码均为必填（后端 registerSchema 同样强制）。
     * 前端先挡一遍是为了避免无谓的请求，也为了让错误提示紧跟在控件旁边出现。
     */
    if (!isCom) {
      const rawPhone = (form.elements.namedItem("phone") as HTMLInputElement).value || "";
      const purePhone = rawPhone
        .replace(/[^\d]/g, "")
        .replace(/^0086/, "")
        .replace(/^86(?=\d{11}$)/, "");
      if (!/^1[3-9]\d{9}$/.test(purePhone)) {
        setError(smsCopy.phoneInvalid);
        setLoading(false);
        return;
      }
      if (!/^\d{6}$/.test(smsCode.trim())) {
        setError(smsCopy.codeRequired);
        setLoading(false);
        return;
      }
    }

    const data = isCom
      ? {
          username,
          email: (form.elements.namedItem("email") as HTMLInputElement).value || undefined,
          password,
          confirmPassword,
          phone: (form.elements.namedItem("phone") as HTMLInputElement).value || undefined,
          companyName: (form.elements.namedItem("companyName") as HTMLInputElement).value || undefined,
          country: (form.elements.namedItem("country") as HTMLSelectElement).value || undefined,
          role: (form.elements.namedItem("role") as HTMLSelectElement).value || "buyer",
          dataCrossBorderConsent: consent,
        }
      : {
          username,
          email: (form.elements.namedItem("email") as HTMLInputElement).value || undefined,
          password,
          confirmPassword,
          phone: (form.elements.namedItem("phone") as HTMLInputElement).value,
          smsCode: smsCode.trim(),
          // 省份（替代国家，`.cn` 固定 country=CN，后端会强制覆盖）
          province: (form.elements.namedItem("province") as HTMLSelectElement)?.value || undefined,
          companyName: (form.elements.namedItem("companyName") as HTMLInputElement).value || undefined,
          role: (form.elements.namedItem("role") as HTMLSelectElement).value || "buyer",
          dataCrossBorderConsent: false,
        };

    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const result = await res.json();

      if (result.success) {
        // 注册成功就清草稿，否则下次进注册页会被灌回上一轮的旧内容
        clearDraft(REGISTER_DRAFT);
        localStorage.setItem("token", result.data.token);
        localStorage.setItem("user", JSON.stringify(result.data.user));
        // 支持 ?redirect=/membership 等回跳（仅接受站内相对路径）
        const redirect = new URLSearchParams(window.location.search).get("redirect");
        setContinueHref(resolveSafeRedirect(redirect, `/${locale}`));
        setRegisteredEmail(
          typeof result.data?.user?.email === "string" ? result.data.user.email : ""
        );
        setResendState("idle");
        setRegistered(true);
      } else {
        setError(result.error || t("error"));
      }
    } catch {
      setError(t("error"));
    } finally {
      setLoading(false);
    }
  }

  /**
   * 重发验证邮件。注册时后端已自动发过一封（T05），这里只是给「没收到」的兜底。
   * 接口按邮箱限流 1h≤3，超限返回 429，统一落到错误提示。
   */
  async function handleResend() {
    const token = localStorage.getItem("token");
    if (!token) {
      setResendState("error");
      return;
    }
    setResendState("sending");
    try {
      const res = await fetch("/api/auth/send-verify-email", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      setResendState(data?.success ? "sent" : "error");
    } catch {
      setResendState("error");
    }
  }

  const copy = SUCCESS_COPY[locale] || SUCCESS_COPY.en;

  // 注册成功 → 整页换成成功卡片（不再停在空白注册表单上）
  if (registered) {
    return (
      <div className="space-y-4 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-green-100">
          <CheckCircle2 className="h-7 w-7 text-green-600" />
        </div>
        <h2 className="text-xl font-bold text-gray-900">{copy.title}</h2>
        <p className="text-gray-600">{copy.body}</p>

        {registeredEmail ? (
          <>
            <div className="flex items-center justify-center gap-2 rounded-lg bg-gray-50 px-3 py-3 text-sm text-gray-700">
              <Mail className="h-4 w-4 flex-shrink-0 text-gray-400" />
              <span className="break-all">{registeredEmail}</span>
            </div>
            {resendState === "sent" && (
              <p className="text-xs text-green-600">{copy.resent}</p>
            )}
            {resendState === "error" && (
              <p className="text-xs text-red-500">{copy.resendErr}</p>
            )}
            <button
              type="button"
              onClick={handleResend}
              disabled={resendState === "sending"}
              className="text-sm font-medium text-primary-600 hover:underline disabled:opacity-50"
            >
              {resendState === "sending" ? copy.resending : copy.resend}
            </button>
          </>
        ) : (
          <p className="text-xs text-gray-500">{copy.noEmailHint}</p>
        )}

        <Button
          type="button"
          className="w-full"
          onClick={() => router.push(continueHref || `/${locale}`)}
        >
          <Home className="mr-2 h-4 w-4" />
          {copy.goHome}
        </Button>
      </div>
    );
  }

  /**
   * 地区下拉（2026-12-01 老板拍板区分口径）：
   * - `.cn` 站 → **省份**（34 个省级行政区），国家固定中国，用省份表达精确归属
   * - `.com` 站 → **国家**（覆盖六大区域的 ISO 清单），country 派生币种与计费
   *
   * 两者共用同一个 Select 组件但 name 不同（province / country），
   * 落库时分别进 User.province 与 User.country，语义不混。
   */
  const regionOptions = isCom ? getCountryOptions(locale) : getProvinceOptions(locale);

  const roleOptions = [
    { value: "buyer", label: t("roleBuyer") },
    { value: "seller", label: t("roleSeller") },
  ];

  return (
    <form
      ref={formRef}
      onSubmit={handleSubmit}
      // onChange 在 React 里是会冒泡的合成事件，挂在 form 上就能吃到所有子字段的变更
      // （文本框、下拉框、勾选框），以后再加字段也不用回来补埋点
      onChange={handleDraftChange}
      className="space-y-4"
    >
      {draftRestored && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-700 dark:bg-amber-900/20 dark:text-amber-300">
          {DRAFT_RESTORED_HINT[locale] || DRAFT_RESTORED_HINT.en}
        </p>
      )}
      {/* 用户名 - 最上面 */}
      <Input
        id="reg-username"
        name="username"
        label={t("username") || "用户名"}
        type="text"
        placeholder={t("usernamePlaceholder") || "请输入用户名（至少3位）"}
        required
        minLength={3}
      />

      {/* 密码（带显示/隐藏开关） */}
      <PasswordInput
        id="reg-password"
        name="password"
        label={t("password")}
        placeholder={t("passwordPlaceholder") || "至少6位密码"}
        required
        minLength={6}
      />
      <PasswordInput
        id="reg-confirm-password"
        name="confirmPassword"
        label={t("confirmPassword")}
        placeholder={t("confirmPasswordPlaceholder") || "再次输入密码"}
        required
        minLength={6}
      />

      {/* 邮箱 - 可选（`.cn` 用户不常用邮箱，仅作找回密码的备用通道） */}
      <Input
        id="reg-email"
        name="email"
        label={t("email") + "（可选）"}
        type="email"
        placeholder={t("emailPlaceholder") || "选填，用于找回密码"}
      />

      <Input
        id="reg-company"
        name="companyName"
        label={t("companyName")}
        placeholder={t("companyNamePlaceholder")}
      />

      {/*
        地区字段区分（2026-12-01 老板拍板）：
        `.cn` 选省份（国家恒为中国），`.com` 选国家。
        两个 Select 共用 regionOptions，但 name 不同，落库进不同列。
      */}
      {isCom ? (
        <Select
          id="reg-country"
          name="country"
          label={t("country")}
          options={regionOptions}
          placeholder={t("countryPlaceholder")}
        />
      ) : (
        <Select
          id="reg-province"
          name="province"
          label={locale === "zh" ? "所在省份" : "Province"}
          options={regionOptions}
          placeholder={locale === "zh" ? "请选择省份（选填）" : "Select province (optional)"}
        />
      )}
      <Select
        id="reg-role"
        name="role"
        label={t("role")}
        options={roleOptions}
        defaultValue="buyer"
      />

      {/*
        手机号 + 短信验证码放在表单最后（2026-12-01 老板实测反馈）：
        原先它们在密码后面，用户得先拿验证码、再回头填邮箱/公司/省份/角色，
        而验证码只有 60 秒倒计时，填到最后早过期了，只能再点一次"重新获取"。
        挪到提交按钮正上方后，顺序变成「填完其它 → 拿码 → 填码 → 立刻提交」，
        倒计时不再被中间的填写过程吃掉。字段名、校验、落库逻辑均未改动。
      */}
      <Input
        id="reg-phone"
        name="phone"
        label={isCom ? t("phone") : `${t("phone")}（必填）`}
        type="tel"
        inputMode="numeric"
        placeholder={
          isCom ? t("phonePlaceholder") : "请输入 11 位手机号（+86），用于登录与找回密码"
        }
        required={!isCom}
      />

      {/* 短信验证码：仅 `.cn`。`.com` 面向境外买家，阿里云国内短信覆盖不到 */}
      {!isCom && (
        <div>
          <label
            htmlFor="reg-smscode"
            className="mb-1.5 block text-sm font-medium text-gray-700"
          >
            {smsCopy.label}
            <span className="text-red-500"> *</span>
          </label>
          <div className="flex items-stretch gap-2">
            {/*
              受控 input：验证码需要"发送失败/超限"时被清空或回填，
              且不进草稿（DraftSpec 白名单里没有 smsCode），所以受控不会和草稿机制打架。
            */}
            <input
              id="reg-smscode"
              name="smsCode"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={smsCode}
              onChange={(e) => setSmsCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder={smsCopy.placeholder}
              className="h-10 w-full min-w-0 flex-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm tracking-widest focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/20"
            />
            <button
              type="button"
              onClick={handleSendCode}
              disabled={countdown > 0 || sendingCode}
              className="h-10 shrink-0 rounded-lg border border-primary-500 px-3 text-sm font-medium text-primary-600 transition hover:bg-primary-50 disabled:cursor-not-allowed disabled:border-gray-300 disabled:text-gray-400 disabled:hover:bg-transparent"
            >
              {sendingCode
                ? smsCopy.sending
                : countdown > 0
                  ? `${countdown}s`
                  : codeSentTo
                    ? smsCopy.resend
                    : smsCopy.send}
            </button>
          </div>
          {codeSentTo && (
            <p className="mt-1 text-xs text-green-600">
              {smsCopy.gotCode} {codeSentTo}
            </p>
          )}
        </div>
      )}

      {/* B1（2026-12-09）：境内用户软引导——不阻断 .com 注册，只给出更合适的选择。
          后端已去掉 403 硬拦；这里用非阻断提示，避免「填了半天最后一句红字打发走」。 */}
      {isCom && (
        <p className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs leading-relaxed text-blue-800">
          {locale === "zh"
            ? "中国境内用户推荐前往 "
            : "Users based in mainland China may prefer "}
          <a
            href="https://www.usedfarmmach.cn/zh/register"
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium underline"
          >
            usedfarmmach.cn
          </a>
          {locale === "zh"
            ? " 注册（本地手机号、人民币、境内客服）；也可继续在此注册国际站。"
            : " (local phone, CNY, domestic support). You can also continue here for the global site."}
        </p>
      )}

      {/* 数据出境单独同意（合规红线，必勾选）——仅 .com 站适用；.cn 数据境内存储，不涉及出境 */}
      {isCom && (
        <label className="flex items-start gap-2 text-sm text-gray-600">
          <input
            type="checkbox"
            // name 是给草稿用的：collectDraft 按 name 从 form.elements 里取勾选状态
            name="consent"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
            className="mt-1"
          />
          <span>
            {locale === "zh" ? "我已阅读并同意" : t("crossBorderConsent")}{" "}
            {/*
              新标签打开（2026-11-21）：老板填到一半点进条款页，点「返回注册」回来表单全空。
              改新标签后原标签的表单根本不动，一个字段都不丢，这是最省事也最彻底的一条路；
              草稿机制再兜住刷新/后退这些新标签救不了的场景。
              rel=noopener 防止新页通过 window.opener 反过来操作注册页。
            */}
            <Link
              href={`/${locale}/cross-border-consent`}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-primary-600 hover:underline"
            >
              {t("crossBorderConsentLink")}
            </Link>
          </span>
        </label>
      )}

      {error && <p className="text-sm text-red-500">{error}</p>}
      <Button type="submit" className="w-full" disabled={loading}>
        <UserPlus className="mr-2 h-4 w-4" />
        {loading ? "..." : t("submit")}
      </Button>
      <p className="text-center text-sm text-gray-500">
        {t("hasAccount")}{" "}
        <Link
          href={`/${locale}/auth/login`}
          className="font-medium text-primary-600 hover:underline"
        >
          {t("loginLink")}
        </Link>
      </p>
    </form>
  );
}
