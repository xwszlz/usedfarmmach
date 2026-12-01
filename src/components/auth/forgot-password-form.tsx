"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Button } from "@/components/ui/button";
import { CheckCircle2, Mail, Smartphone, UserRound } from "lucide-react";
import { isComSite } from "@/config/site";

interface ForgotPasswordFormProps {
  locale: string;
}

/**
 * 成功态才用到的三条文案。
 *
 * 为什么不加进 `messages/*.json`：那 8 个语言文件**不能重序列化**
 * （整体读入再写出会产生全文件 DIFF），只能做块级文本手术，风险远大于收益。
 * 这里只有三句，随组件走本地表，跟 register-form 的 SUCCESS_COPY 一个套路。
 */
const SENT_COPY: Record<string, { title: string; toLabel: string; hint: string }> = {
  zh: {
    title: "重置链接已发送",
    toLabel: "接收人",
    hint: "链接 30 分钟内有效，且只能使用一次。没收到？请等 1 分钟后再发一次。",
  },
  en: {
    title: "Reset link sent",
    toLabel: "Sent to",
    hint: "The link is valid for 30 minutes and can only be used once. Nothing arrived? Wait a minute and send again.",
  },
  ru: {
    title: "Ссылка отправлена",
    toLabel: "Получатель",
    hint: "Ссылка действует 30 минут и может быть использована только один раз. Письма нет? Подождите минуту и отправьте снова.",
  },
  es: {
    title: "Enlace enviado",
    toLabel: "Enviado a",
    hint: "El enlace es válido durante 30 minutos y solo se puede usar una vez. ¿No llegó? Espera un minuto y vuelve a enviarlo.",
  },
  pt: {
    title: "Link enviado",
    toLabel: "Enviado para",
    hint: "O link é válido por 30 minutos e só pode ser usado uma vez. Não chegou? Aguarde um minuto e envie novamente.",
  },
  fr: {
    title: "Lien envoyé",
    toLabel: "Destinataire",
    hint: "Le lien est valable 30 minutes et ne peut être utilisé qu'une seule fois. Rien reçu ? Patientez une minute puis renvoyez.",
  },
  ar: {
    title: "تم إرسال الرابط",
    toLabel: "أُرسل إلى",
    hint: "الرابط صالح لمدة 30 دقيقة ويمكن استخدامه مرة واحدة فقط. لم يصلك؟ انتظر دقيقة ثم أعد الإرسال.",
  },
  hi: {
    title: "रीसेट लिंक भेज दिया गया",
    toLabel: "भेजा गया",
    hint: "लिंक 30 मिनट तक मान्य है और केवल एक बार उपयोग हो सकता है। नहीं मिला? एक मिनट रुककर फिर भेजें।",
  },
};

/**
 * 手机号找回通道的文案（2026-12-01 新增）。
 *
 * `.cn` 站只有 zh/en，所以只做这两套；其余语言理论上不会走到这个 Tab
 * （`.com` 站默认邮箱通道），命中时回落 zh。
 */
const SMS_COPY: Record<
  string,
  {
    tabSms: string;
    tabEmail: string;
    title: string;
    subtitle: string;
    phoneLabel: string;
    phonePlaceholder: string;
    codeLabel: string;
    codePlaceholder: string;
    send: string;
    sending: string;
    resend: string;
    next: string;
    gotCode: string;
    selectTitle: string;
    selectHint: string;
    newPwdLabel: string;
    confirmPwdLabel: string;
    submit: string;
    submitting: string;
    doneTitle: string;
    doneBody: string;
    goLogin: string;
    back: string;
    pwdTooShort: string;
    pwdMismatch: string;
    selectRequired: string;
    phoneInvalid: string;
    codeRequired: string;
  }
> = {
  zh: {
    tabSms: "手机号找回",
    tabEmail: "邮箱找回",
    title: "手机号找回密码",
    subtitle: "输入注册时的手机号，我们会发送短信验证码",
    phoneLabel: "手机号",
    phonePlaceholder: "请输入 11 位手机号",
    codeLabel: "短信验证码",
    codePlaceholder: "6 位数字",
    send: "获取验证码",
    sending: "发送中…",
    resend: "重新获取",
    next: "下一步",
    gotCode: "验证码已发至",
    selectTitle: "选择要重置的账号",
    selectHint: "该手机号关联了多个账号，请选择需要重置密码的那一个",
    newPwdLabel: "新密码",
    confirmPwdLabel: "确认新密码",
    submit: "重置密码",
    submitting: "提交中…",
    doneTitle: "密码已重置",
    doneBody: "请使用新密码登录。",
    goLogin: "去登录",
    back: "返回上一步",
    pwdTooShort: "密码至少 6 位",
    pwdMismatch: "两次输入的密码不一致",
    selectRequired: "请先选择账号",
    phoneInvalid: "请输入正确的 11 位手机号",
    codeRequired: "请填写 6 位短信验证码",
  },
  en: {
    tabSms: "By phone",
    tabEmail: "By email",
    title: "Reset password by phone",
    subtitle: "Enter the mobile number you registered with and we will text you a code",
    phoneLabel: "Mobile number",
    phonePlaceholder: "11-digit mobile number",
    codeLabel: "SMS code",
    codePlaceholder: "6 digits",
    send: "Get code",
    sending: "Sending…",
    resend: "Resend",
    next: "Next",
    gotCode: "Code sent to",
    selectTitle: "Choose the account",
    selectHint: "Several accounts use this number. Pick the one to reset.",
    newPwdLabel: "New password",
    confirmPwdLabel: "Confirm new password",
    submit: "Reset password",
    submitting: "Submitting…",
    doneTitle: "Password reset",
    doneBody: "Please sign in with your new password.",
    goLogin: "Sign in",
    back: "Back",
    pwdTooShort: "Password must be at least 6 characters",
    pwdMismatch: "Passwords do not match",
    selectRequired: "Please choose an account first",
    phoneInvalid: "Enter a valid 11-digit mobile number",
    codeRequired: "Enter the 6-digit SMS code",
  },
};

/** 候选账号（与后端 /api/auth/sms/verify 返回结构一致） */
interface MaskedAccount {
  userId: string;
  masked: string;
  role: string;
  since: string;
}

export function ForgotPasswordForm({ locale }: ForgotPasswordFormProps) {
  const t = useTranslations("auth.forgotPassword");
  const isCom = isComSite();
  const sms = SMS_COPY[locale] || SMS_COPY.zh;

  /**
   * 默认通道：`.cn` 用手机号（中国用户不用邮箱），`.com` 用邮箱。
   * 2026-12-01 老板拍板；两个 Tab 都保留，不是二选一。
   */
  const [tab, setTab] = useState<"sms" | "email">(isCom ? "email" : "sms");

  // ── 手机号通道状态 ──
  const [step, setStep] = useState<"input" | "select" | "password" | "done">("input");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [countdown, setCountdown] = useState(0);
  const [sendingCode, setSendingCode] = useState(false);
  const [codeSentTo, setCodeSentTo] = useState("");
  const [accounts, setAccounts] = useState<MaskedAccount[]>([]);
  const [selectedUserId, setSelectedUserId] = useState("");
  const [ticket, setTicket] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [smsLoading, setSmsLoading] = useState(false);

  // ── 邮箱通道状态（保持原有行为） ──
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [sentTo, setSentTo] = useState("");

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [countdown]);

  /** 切 Tab 时清掉错误提示，避免邮箱的错误留在手机 Tab 上 */
  function switchTab(next: "sms" | "email") {
    setTab(next);
    setError("");
  }

  // ────────────────────────── 手机号通道 ──────────────────────────

  function normalize(raw: string): string {
    return raw
      .replace(/[^\d]/g, "")
      .replace(/^0086/, "")
      .replace(/^86(?=\d{11}$)/, "");
  }

  async function handleSendCode() {
    setError("");
    const pure = normalize(phone);
    if (!/^1[3-9]\d{9}$/.test(pure)) {
      setError(sms.phoneInvalid);
      return;
    }
    setSendingCode(true);
    try {
      const res = await fetch("/api/auth/sms/send-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: pure, scene: "reset" }),
      });
      const data = await res.json();
      if (data.success) {
        setCountdown(data.data?.cooldownSeconds ?? 60);
        setCodeSentTo(data.data?.phoneMasked || pure);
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

  /** 第二步：校验验证码 → 拿候选账号 */
  async function handleVerify(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const pure = normalize(phone);
    if (!/^1[3-9]\d{9}$/.test(pure)) {
      setError(sms.phoneInvalid);
      return;
    }
    if (!/^\d{6}$/.test(code.trim())) {
      setError(sms.codeRequired);
      return;
    }

    setSmsLoading(true);
    try {
      const res = await fetch("/api/auth/sms/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: pure, code: code.trim(), scene: "reset" }),
      });
      const data = await res.json();
      if (data.success) {
        const list: MaskedAccount[] = data.data?.accounts || [];
        setAccounts(list);
        setTicket(data.data?.ticket || "");
        if (list.length === 1) {
          // 只有一个账号时不折腾用户，直接进设密码
          setSelectedUserId(list[0].userId);
          setStep("password");
        } else {
          setSelectedUserId("");
          setStep("select");
        }
      } else {
        setError(data.error || t("error"));
      }
    } catch {
      setError(t("error"));
    } finally {
      setSmsLoading(false);
    }
  }

  /** 第三步：设新密码 */
  async function handleResetSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    if (!selectedUserId) {
      setError(sms.selectRequired);
      return;
    }
    if (newPassword.length < 6) {
      setError(sms.pwdTooShort);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(sms.pwdMismatch);
      return;
    }

    setSmsLoading(true);
    try {
      const res = await fetch("/api/auth/sms/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ticket,
          userId: selectedUserId,
          newPassword,
          confirmPassword,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setStep("done");
      } else {
        setError(data.error || t("error"));
      }
    } catch {
      setError(t("error"));
    } finally {
      setSmsLoading(false);
    }
  }

  // ────────────────────────── 邮箱通道（原逻辑） ──────────────────────────

  async function handleEmailSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError("");

    const form = e.currentTarget;
    const identifier = (form.elements.namedItem("identifier") as HTMLInputElement).value.trim();

    if (!identifier) {
      setError(t("errorEmpty") || "请输入用户名或邮箱");
      setLoading(false);
      return;
    }

    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier }),
      });
      const result = await res.json();

      if (result.success) {
        setSentTo(identifier);
        setSent(true);
      } else {
        setError(result.error || t("error"));
      }
    } catch {
      setError(t("error"));
    } finally {
      setLoading(false);
    }
  }

  // ────────────────────────── 渲染 ──────────────────────────

  /**
   * Tab 切换条：只在 `.cn` 渲染。
   *
   * `.com` 面向境外买家，阿里云国内短信覆盖不到，手机号通道整条不可用；
   * 早先仍把「手机号找回」Tab 摆出来，用户点进去填完手机号点「获取验证码」
   * 必然失败（老板 2026-12-01 实测截图）。既然不能用，就不该出现在界面上 ——
   * 与 login-form.tsx 的 `const tabBar = !isCom && (...)` 保持同一口径。
   */
  const tabBar = !isCom && (
    <div className="flex rounded-lg border border-gray-200 bg-gray-50 p-1">
      {/* tabBar 只在 `.cn` 由上方的 !isCom 守卫放行，故这里固定为「手机号在左」 */}
      {(["sms", "email"] as const).map((key) => {
        const active = tab === key;
        const label = key === "sms" ? sms.tabSms : sms.tabEmail;
        const Icon = key === "sms" ? Smartphone : Mail;
        return (
          <button
            key={key}
            type="button"
            onClick={() => switchTab(key)}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium transition ${
              active ? "bg-white text-primary-600 shadow-sm" : "text-gray-500 hover:text-gray-700"
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        );
      })}
    </div>
  );

  // ── 手机号：完成态（仅 `.cn`） ──
  if (!isCom && tab === "sms" && step === "done") {
    return (
      <div className="space-y-4 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-green-100">
          <CheckCircle2 className="h-7 w-7 text-green-600" />
        </div>
        <h1 className="text-2xl font-bold text-gray-900">{sms.doneTitle}</h1>
        <p className="text-gray-600">{sms.doneBody}</p>
        <Link href={`/${locale}/auth/login`} className="inline-block">
          <Button type="button">{sms.goLogin}</Button>
        </Link>
      </div>
    );
  }

  // ── 手机号：账号选择（仅 `.cn`） ──
  if (!isCom && tab === "sms" && step === "select") {
    return (
      <div className="space-y-5">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-gray-900">{sms.selectTitle}</h1>
          <p className="mt-1 text-sm text-gray-500">{sms.selectHint}</p>
        </div>
        <div className="space-y-2">
          {accounts.map((acc) => (
            <button
              key={acc.userId}
              type="button"
              onClick={() => {
                setSelectedUserId(acc.userId);
                setStep("password");
              }}
              className="flex w-full items-center gap-3 rounded-lg border border-gray-200 px-4 py-3 text-left transition hover:border-primary-400 hover:bg-primary-50/40"
            >
              <UserRound className="h-5 w-5 flex-shrink-0 text-gray-400" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-gray-900">
                  {acc.masked}
                </span>
                <span className="block text-xs text-gray-500">
                  {acc.role} · {acc.since}
                </span>
              </span>
            </button>
          ))}
        </div>
        {error && <p className="text-sm text-red-500">{error}</p>}
        <button
          type="button"
          onClick={() => {
            setStep("input");
            setError("");
          }}
          className="block w-full text-center text-sm text-gray-500 hover:text-gray-700"
        >
          {sms.back}
        </button>
      </div>
    );
  }

  // ── 手机号：设新密码（仅 `.cn`） ──
  if (!isCom && tab === "sms" && step === "password") {
    const chosen = accounts.find((a) => a.userId === selectedUserId);
    return (
      <div className="space-y-5">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-gray-900">{sms.newPwdLabel}</h1>
          {chosen && <p className="mt-1 text-sm text-gray-500">{chosen.masked}</p>}
        </div>
        <form onSubmit={handleResetSubmit} className="space-y-4">
          <PasswordInput
            id="sms-new-password"
            name="newPassword"
            label={sms.newPwdLabel}
            placeholder={sms.pwdTooShort}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            required
            minLength={6}
          />
          <PasswordInput
            id="sms-confirm-password"
            name="confirmPassword"
            label={sms.confirmPwdLabel}
            placeholder={sms.confirmPwdLabel}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
            minLength={6}
          />
          {error && <p className="text-sm text-red-500">{error}</p>}
          <Button type="submit" className="w-full" disabled={smsLoading}>
            {smsLoading ? sms.submitting : sms.submit}
          </Button>
          <button
            type="button"
            onClick={() => {
              setStep(accounts.length > 1 ? "select" : "input");
              setError("");
            }}
            className="block w-full text-center text-sm text-gray-500 hover:text-gray-700"
          >
            {sms.back}
          </button>
        </form>
      </div>
    );
  }

  // ── 手机号：输入手机号 + 验证码（仅 `.cn`） ──
  if (!isCom && tab === "sms") {
    return (
      <div className="space-y-5">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-gray-900">{sms.title}</h1>
          <p className="mt-1 text-gray-500">{sms.subtitle}</p>
        </div>

        {tabBar}

        <form onSubmit={handleVerify} className="space-y-4">
          <Input
            id="forgot-phone"
            name="phone"
            label={sms.phoneLabel}
            type="tel"
            inputMode="numeric"
            placeholder={sms.phonePlaceholder}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            required
          />

          <div>
            <label
              htmlFor="forgot-smscode"
              className="mb-1.5 block text-sm font-medium text-gray-700"
            >
              {sms.codeLabel}
            </label>
            <div className="flex items-stretch gap-2">
              <input
                id="forgot-smscode"
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder={sms.codePlaceholder}
                className="h-10 w-full min-w-0 flex-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm tracking-widest focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/20"
              />
              <button
                type="button"
                onClick={handleSendCode}
                disabled={countdown > 0 || sendingCode}
                className="h-10 shrink-0 rounded-lg border border-primary-500 px-3 text-sm font-medium text-primary-600 transition hover:bg-primary-50 disabled:cursor-not-allowed disabled:border-gray-300 disabled:text-gray-400 disabled:hover:bg-transparent"
              >
                {sendingCode
                  ? sms.sending
                  : countdown > 0
                    ? `${countdown}s`
                    : codeSentTo
                      ? sms.resend
                      : sms.send}
              </button>
            </div>
            {codeSentTo && (
              <p className="mt-1 text-xs text-green-600">
                {sms.gotCode} {codeSentTo}
              </p>
            )}
          </div>

          {error && <p className="text-sm text-red-500">{error}</p>}
          <Button type="submit" className="w-full" disabled={smsLoading}>
            {smsLoading ? "..." : sms.next}
          </Button>
          <p className="text-center text-sm text-gray-500">
            <Link
              href={`/${locale}/auth/login`}
              className="font-medium text-primary-600 hover:underline"
            >
              {t("backToLogin") || "返回登录"}
            </Link>
          </p>
        </form>
      </div>
    );
  }

  // ── 邮箱通道（完全保持原有行为） ──
  if (sent) {
    const sentCopy = SENT_COPY[locale] || SENT_COPY.en;
    return (
      <div className="space-y-4 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-green-100">
          <Mail className="h-7 w-7 text-green-600" />
        </div>
        <h1 className="text-2xl font-bold text-gray-900">{sentCopy.title}</h1>
        <p className="text-gray-600">
          {t("sentMessage") ||
            "如果该账号存在且填写了邮箱，重置链接已发送到您的邮箱。请查收邮件（注意检查垃圾邮件文件夹）。"}
        </p>
        {sentTo && (
          <p className="break-all text-sm text-gray-500">
            {sentCopy.toLabel}：{sentTo}
          </p>
        )}
        <p className="rounded-md bg-gray-50 px-3 py-2 text-xs text-gray-500">{sentCopy.hint}</p>
        <Link
          href={`/${locale}/auth/login`}
          className="inline-block font-medium text-primary-600 hover:underline"
        >
          {t("backToLogin") || "返回登录"}
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="text-center">
        <h1 className="text-2xl font-bold text-gray-900">{t("title") || "忘记密码"}</h1>
        <p className="mt-1 text-gray-500">
          {t("subtitle") || "输入用户名或邮箱，我们将发送重置链接"}
        </p>
      </div>

      {tabBar}

      <form onSubmit={handleEmailSubmit} className="space-y-4">
        <Input
          id="forgot-identifier"
          name="identifier"
          label={t("identifier") || "用户名或邮箱"}
          type="text"
          placeholder={t("identifierPlaceholder") || "请输入注册时的用户名或邮箱"}
          required
        />
        <p className="text-sm text-gray-500">
          {t("hint") || "我们将向您的注册邮箱发送密码重置链接"}
        </p>
        <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-700">
          {t("contactAdmin") ||
            "如您注册时没有填写邮箱，将无法自助重置，请联系客服或管理员核实身份后重置。"}
        </p>
        {error && <p className="text-sm text-red-500">{error}</p>}
        <Button type="submit" className="w-full" disabled={loading}>
          {loading ? "..." : t("submit") || "发送重置链接"}
        </Button>
        <p className="text-center text-sm text-gray-500">
          <Link
            href={`/${locale}/auth/login`}
            className="font-medium text-primary-600 hover:underline"
          >
            {t("backToLogin") || "返回登录"}
          </Link>
        </p>
      </form>
    </div>
  );
}
