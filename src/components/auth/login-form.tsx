"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Button } from "@/components/ui/button";
import { LogIn, CheckCircle2, Loader2, KeyRound, UserRound } from "lucide-react";
import { isComSite } from "@/config/site";

interface LoginFormProps {
  locale: string;
}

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

/**
 * 手机验证码登录的文案（仅 `.cn`）。
 *
 * 不进 `messages/*.json`：那 8 个文件不可重序列化。`.cn` 只有 zh/en，写两张表足够。
 */
const SMS_LOGIN_COPY: Record<
  string,
  {
    tabPassword: string;
    tabSms: string;
    smsTitle: string;
    phoneLabel: string;
    phonePlaceholder: string;
    codeLabel: string;
    codePlaceholder: string;
    send: string;
    sending: string;
    resend: string;
    submit: string;
    submitting: string;
    gotCode: string;
    selectTitle: string;
    selectHint: string;
    back: string;
    phoneInvalid: string;
    codeRequired: string;
  }
> = {
  zh: {
    tabPassword: "密码登录",
    tabSms: "手机号登录",
    smsTitle: "手机号免密登录",
    phoneLabel: "手机号",
    phonePlaceholder: "请输入 11 位手机号",
    codeLabel: "短信验证码",
    codePlaceholder: "6 位数字",
    send: "获取验证码",
    sending: "发送中…",
    resend: "重新获取",
    submit: "登录",
    submitting: "登录中…",
    gotCode: "验证码已发至",
    selectTitle: "选择要登录的账号",
    selectHint: "该手机号关联了多个账号，请选择需要登录的那一个",
    back: "返回上一步",
    phoneInvalid: "请输入正确的 11 位手机号",
    codeRequired: "请填写 6 位短信验证码",
  },
  en: {
    tabPassword: "Password",
    tabSms: "By phone",
    smsTitle: "Sign in with your phone",
    phoneLabel: "Mobile number",
    phonePlaceholder: "11-digit mobile number",
    codeLabel: "SMS code",
    codePlaceholder: "6 digits",
    send: "Get code",
    sending: "Sending…",
    resend: "Resend",
    submit: "Sign in",
    submitting: "Signing in…",
    gotCode: "Code sent to",
    selectTitle: "Choose the account",
    selectHint: "Several accounts use this number. Pick the one to sign in.",
    back: "Back",
    phoneInvalid: "Enter a valid 11-digit mobile number",
    codeRequired: "Enter the 6-digit SMS code",
  },
};

interface MaskedAccount {
  userId: string;
  masked: string;
  role: string;
  since: string;
}

export function LoginForm({ locale }: LoginFormProps) {
  const t = useTranslations("auth.login");
  const searchParams = useSearchParams();
  const redirectParam = searchParams.get("redirect");
  const isCom = isComSite();
  const smsCopy = SMS_LOGIN_COPY[locale] || SMS_LOGIN_COPY.zh;

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  /**
   * 登录方式 Tab。
   *
   * `.com` 站完全不渲染 Tab（只有密码登录，境外用户没有国内手机号）；
   * `.cn` 站默认仍停在密码登录——既有用户已经习惯这条路径，
   * 把默认切成验证码会让老用户找不到输入框。手机登录作为并列入口，位置显眼即可。
   */
  const [tab, setTab] = useState<"password" | "sms">("password");

  // ── 手机登录状态 ──
  const [step, setStep] = useState<"input" | "select">("input");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [countdown, setCountdown] = useState(0);
  const [sendingCode, setSendingCode] = useState(false);
  const [codeSentTo, setCodeSentTo] = useState("");
  const [accounts, setAccounts] = useState<MaskedAccount[]>([]);
  const [ticket, setTicket] = useState("");
  const [smsLoading, setSmsLoading] = useState(false);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [countdown]);

  /** 登录成功的统一收尾：存 token → 提示 → 整页跳转（与密码登录完全一致） */
  function finishLogin(token: string, user: unknown) {
    localStorage.setItem("token", token);
    localStorage.setItem("user", JSON.stringify(user));
    setSuccess(true);
    setLoading(false);
    setSmsLoading(false);
    setTimeout(() => {
      // 使用 window.location.href 进行完整页面跳转，避免 router.push + reload 竞争
      window.location.href = resolveSafeRedirect(redirectParam, `/${locale}`);
    }, 800);
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError("");
    setSuccess(false);

    const form = e.currentTarget;
    const data = {
      identifier: (form.elements.namedItem("identifier") as HTMLInputElement).value,
      password: (form.elements.namedItem("password") as HTMLInputElement).value,
    };

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });

      // 检查响应是否为 JSON 格式
      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        // 非 JSON 响应（可能是 HTML 错误页或网关错误）
        setLoading(false);
        if (res.status >= 500) {
          setError("服务器繁忙，请稍后重试");
        } else {
          setError("服务器返回异常，请稍后重试");
        }
        return;
      }

      const result = await res.json();

      if (result.success) {
        finishLogin(result.data.token, result.data.user);
      } else {
        // 后端返回了业务错误（如密码错误、账号不存在等）
        setLoading(false);
        if (res.status >= 500) {
          setError("服务器繁忙，请稍后重试");
        } else {
          setError(result.error || t("error"));
        }
      }
    } catch (err: unknown) {
      // 网络错误、超时、DNS 解析失败等会进入 catch
      setLoading(false);
      const errMsg = err instanceof Error ? err.message : "";
      if (
        errMsg.includes("Failed to fetch") ||
        errMsg.includes("NetworkError") ||
        errMsg.includes("network") ||
        errMsg.includes("timeout") ||
        errMsg.includes("aborted")
      ) {
        setError("网络错误，请检查网络连接后重试");
      } else {
        setError(t("error"));
      }
    }
  }

  // ────────────────────────── 手机验证码登录 ──────────────────────────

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
      setError(smsCopy.phoneInvalid);
      return;
    }
    setSendingCode(true);
    try {
      const res = await fetch("/api/auth/sms/send-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: pure, scene: "login" }),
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

  async function handleSmsVerify(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const pure = normalize(phone);
    if (!/^1[3-9]\d{9}$/.test(pure)) {
      setError(smsCopy.phoneInvalid);
      return;
    }
    if (!/^\d{6}$/.test(code.trim())) {
      setError(smsCopy.codeRequired);
      return;
    }

    setSmsLoading(true);
    try {
      const res = await fetch("/api/auth/sms/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: pure, code: code.trim(), scene: "login" }),
      });
      const data = await res.json();
      if (data.success) {
        const list: MaskedAccount[] = data.data?.accounts || [];
        const nextTicket = data.data?.ticket || "";
        setTicket(nextTicket);
        if (list.length === 1) {
          // 单账号直接登，不让用户在只有一个选项时还要点一次
          await doSmsLogin(nextTicket, list[0].userId);
        } else {
          setAccounts(list);
          setStep("select");
          setSmsLoading(false);
        }
      } else {
        setError(data.error || t("error"));
        setSmsLoading(false);
      }
    } catch {
      setError(t("error"));
      setSmsLoading(false);
    }
  }

  async function doSmsLogin(tk: string, userId: string) {
    setSmsLoading(true);
    try {
      const res = await fetch("/api/auth/sms/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticket: tk, userId }),
      });
      const data = await res.json();
      if (data.success) {
        finishLogin(data.data.token, data.data.user);
      } else {
        setError(data.error || t("error"));
        setSmsLoading(false);
      }
    } catch {
      setError(t("error"));
      setSmsLoading(false);
    }
  }

  // ────────────────────────── 渲染 ──────────────────────────

  const tabBar = !isCom && (
    <div className="mb-4 flex rounded-lg border border-gray-200 bg-gray-50 p-1">
      {(["password", "sms"] as const).map((key) => {
        const active = tab === key;
        const label = key === "sms" ? smsCopy.tabSms : smsCopy.tabPassword;
        const Icon = key === "sms" ? KeyRound : LogIn;
        return (
          <button
            key={key}
            type="button"
            onClick={() => {
              setTab(key);
              setError("");
            }}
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

  // ── 手机登录：选账号 ──
  if (!isCom && tab === "sms" && step === "select") {
    return (
      <>
        {tabBar}
        <div className="space-y-4">
          <div className="text-center">
            <h2 className="text-lg font-bold text-gray-900">{smsCopy.selectTitle}</h2>
            <p className="mt-1 text-sm text-gray-500">{smsCopy.selectHint}</p>
          </div>
          <div className="space-y-2">
            {accounts.map((acc) => (
              <button
                key={acc.userId}
                type="button"
                disabled={smsLoading}
                onClick={() => doSmsLogin(ticket, acc.userId)}
                className="flex w-full items-center gap-3 rounded-lg border border-gray-200 px-4 py-3 text-left transition hover:border-primary-400 hover:bg-primary-50/40 disabled:opacity-60"
              >
                <UserRound className="h-5 w-5 flex-shrink-0 text-gray-400" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-gray-900">{acc.masked}</span>
                  <span className="block text-xs text-gray-500">
                    {acc.role} · {acc.since}
                  </span>
                </span>
              </button>
            ))}
          </div>
          {error && <p className="text-sm font-medium text-red-500">{error}</p>}
          {success && (
            <p className="flex items-center gap-1.5 text-sm font-medium text-green-600">
              <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
              {t("success")}，{locale === "zh" ? "正在跳转..." : "redirecting..."}
            </p>
          )}
          <button
            type="button"
            onClick={() => {
              setStep("input");
              setError("");
            }}
            className="block w-full text-center text-sm text-gray-500 hover:text-gray-700"
          >
            {smsCopy.back}
          </button>
        </div>
      </>
    );
  }

  // ── 手机登录：输入手机号 + 验证码 ──
  if (!isCom && tab === "sms") {
    return (
      <>
        {tabBar}
        <form onSubmit={handleSmsVerify} className="space-y-4">
          <Input
            id="login-phone"
            name="phone"
            label={smsCopy.phoneLabel}
            type="tel"
            inputMode="numeric"
            placeholder={smsCopy.phonePlaceholder}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            required
          />
          <div>
            <label
              htmlFor="login-smscode"
              className="mb-1.5 block text-sm font-medium text-gray-700"
            >
              {smsCopy.codeLabel}
            </label>
            <div className="flex items-stretch gap-2">
              <input
                id="login-smscode"
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder={smsCopy.codePlaceholder}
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

          {error && <p className="text-sm font-medium text-red-500">{error}</p>}
          {success && (
            <p className="flex items-center gap-1.5 text-sm font-medium text-green-600">
              <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
              {t("success")}，{locale === "zh" ? "正在跳转..." : "redirecting..."}
            </p>
          )}

          <Button type="submit" className="w-full" disabled={smsLoading || success}>
            {smsLoading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                {smsCopy.submitting}
              </>
            ) : (
              <>
                <LogIn className="mr-2 h-4 w-4" />
                {smsCopy.submit}
              </>
            )}
          </Button>

          <div className="flex items-center justify-between text-sm">
            <Link
              href={`/${locale}/auth/forgot-password`}
              className="text-gray-500 hover:text-primary-600 hover:underline"
            >
              {t("forgotPassword") || "忘记密码？"}
            </Link>
            <span className="text-gray-500">
              {t("noAccount")}{" "}
              <Link
                href={`/${locale}/auth/register`}
                className="font-medium text-primary-600 hover:underline"
              >
                {t("registerLink")}
              </Link>
            </span>
          </div>
        </form>
      </>
    );
  }

  // ── 密码登录（原有行为） ──
  return (
    <>
      {tabBar}
      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          id="login-identifier"
          name="identifier"
          label={t("identifier") || "用户名或邮箱"}
          type="text"
          placeholder={t("identifierPlaceholder") || "请输入用户名或邮箱"}
          required
        />
        <PasswordInput
          id="login-password"
          name="password"
          label={t("password")}
          placeholder={t("passwordPlaceholder")}
          required
        />
        {error && <p className="text-sm font-medium text-red-500">{error}</p>}
        {success && (
          <p className="flex items-center gap-1.5 text-sm font-medium text-green-600">
            <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
            {t("success")}，{locale === "zh" ? "正在跳转..." : "redirecting..."}
          </p>
        )}
        <Button type="submit" className="w-full" disabled={loading || success}>
          {loading ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              {locale === "zh" ? "登录中..." : "Logging in..."}
            </>
          ) : success ? (
            <>
              <CheckCircle2 className="mr-2 h-4 w-4" />
              {t("success")}
            </>
          ) : (
            <>
              <LogIn className="mr-2 h-4 w-4" />
              {t("submit")}
            </>
          )}
        </Button>
        <div className="flex items-center justify-between text-sm">
          <Link
            href={`/${locale}/auth/forgot-password`}
            className="text-gray-500 hover:text-primary-600 hover:underline"
          >
            {t("forgotPassword") || "忘记密码？"}
          </Link>
          <span className="text-gray-500">
            {t("noAccount")}{" "}
            <Link
              href={`/${locale}/auth/register`}
              className="font-medium text-primary-600 hover:underline"
            >
              {t("registerLink")}
            </Link>
          </span>
        </div>
      </form>
    </>
  );
}
