"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { Globe, Menu, X, Store, LayoutDashboard, LayoutGrid, ChevronDown } from "lucide-react";
import { useState, useEffect, useRef } from "react";
import { mainNav, isDropdown, type NavItem, type TopNavItem } from "@/config/navigation";
import { isCnSite, getSiteVariant } from "@/config/site";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/lib/theme/theme-toggle";
import { NotificationBell } from "@/components/notification-bell";
import { getSwitcherLanguages } from "@/components/layout/language-switcher";

interface NavbarProps {
  locale: string;
}

type Userinfo = {
  role: string;
  email: string;
  credits: number;
} | null;

export function Navbar({ locale }: NavbarProps) {
  const t = useTranslations();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [user, setUser] = useState<Userinfo>(null);
  const navItems = mainNav;

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/me", { credentials: "include" })
      .then(async (res) => {
        if (cancelled) return;
        if (res.ok) {
          const json = await res.json();
          if (json?.success && json?.data?.user) {
            setUser({
              role: json.data.user.role,
              email: json.data.user.email,
              credits: json.data.user.credits || 0,
            });
            return;
          }
        }
        setUser(null);
      })
      .catch(() => {
        if (!cancelled) setUser(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const logout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      /* noop */
    }
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    setUser(null);
    window.location.href = `/${locale}`;
  };

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-gray-200 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/80 dark:border-gray-700 dark:bg-gray-950/95 dark:supports-[backdrop-filter]:bg-gray-950/80">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        {/* Logo */}
        <Link href={`/${locale}`} className="flex shrink-0 items-center gap-2">
          <img
            src="/logo.jpg"
            alt="神雕农机"
            className="h-10 w-auto object-contain"
          />
        </Link>

        {/* Desktop nav — grouped with dropdowns */}
        <nav className="hidden items-center gap-1 lg:flex">
          {navItems.map((item) =>
            isDropdown(item) ? (
              <DesktopDropdown key={item.labelKey} item={item} locale={locale} t={t} isLoggedIn={!!user} />
            ) : (
              <DesktopNavItem key={item.href} item={item} locale={locale} t={t} />
            )
          )}
        </nav>

        {/* Right side */}
        <div className="flex items-center gap-2">
          <ThemeToggle />
          {user && <NotificationBell locale={locale} />}
          <LanguageSwitcher locale={locale} />
          <div className="hidden items-center gap-2 md:flex">
            {user ? (
              <>
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-900 dark:text-emerald-300">
                  {user.credits} 积分
                </span>
                <Link href={`/${locale}/seller/products`}>
                  <Button variant="ghost" size="sm" className="flex items-center gap-1.5">
                    <Store className="h-4 w-4" />
                    {locale === "en" ? "Seller" : "卖家中心"}
                  </Button>
                </Link>
                <Link href={`/${locale}/seller/booth`}>
                  <Button variant="ghost" size="sm" className="flex items-center gap-1.5">
                    <LayoutGrid className="h-4 w-4" />
                    {locale === "en" ? "My Booth" : "展台管理"}
                  </Button>
                </Link>
                {["admin", "super_admin", "editor"].includes(user.role) && (
                  <Link href={`/${locale}/admin`}>
                    <Button variant="ghost" size="sm" className="flex items-center gap-1.5">
                      <LayoutDashboard className="h-4 w-4" />
                      {locale === "en" ? "Admin" : "管理后台"}
                    </Button>
                  </Link>
                )}
                <Button variant="outline" size="sm" onClick={logout}>
                  {t("nav.logout")}
                </Button>
              </>
            ) : (
              <>
                <Link href={`/${locale}/auth/login`}>
                  <Button variant="ghost" size="sm">{t("nav.login")}</Button>
                </Link>
                <Link href={`/${locale}/auth/register`}>
                  <Button size="sm">{t("nav.register")}</Button>
                </Link>
              </>
            )}
          </div>
          <button
            className="rounded-lg p-2 text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800 md:hidden"
            onClick={() => setMobileOpen(!mobileOpen)}
          >
            {mobileOpen ? (
              <X className="h-5 w-5" />
            ) : (
              <Menu className="h-5 w-5" />
            )}
          </button>
        </div>
      </div>

      {/* Mobile nav */}
      {mobileOpen && (
        <div className="border-t border-gray-200 dark:border-gray-700 md:hidden">
          <div className="space-y-1 px-4 py-3">
            {navItems.map((item) =>
              isDropdown(item) ? (
                <MobileDropdown key={item.labelKey} item={item} locale={locale} t={t} setMobileOpen={setMobileOpen} isLoggedIn={!!user} />
              ) : (
                <MobileNavItem key={item.href} item={item} locale={locale} t={t} setMobileOpen={setMobileOpen} />
              )
            )}
            <div className="flex gap-2 pt-2">
              {user ? (
                <>
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-900 dark:text-emerald-300">
                    {user.credits} 积分
                  </span>
                  <Link href={`/${locale}/seller/products`} className="flex-1" onClick={() => setMobileOpen(false)}>
                    <Button size="sm" className="w-full">{locale === "en" ? "Seller" : "卖家中心"}</Button>
                  </Link>
                  <Link href={`/${locale}/seller/booth`} className="flex-1" onClick={() => setMobileOpen(false)}>
                    <Button variant="outline" size="sm" className="w-full">{locale === "en" ? "My Booth" : "展台管理"}</Button>
                  </Link>
                  {["admin", "super_admin", "editor"].includes(user.role) && (
                    <Link href={`/${locale}/admin`} className="flex-1" onClick={() => setMobileOpen(false)}>
                      <Button variant="outline" size="sm" className="w-full">{locale === "en" ? "Admin" : "管理后台"}</Button>
                    </Link>
                  )}
                  <Button variant="outline" size="sm" onClick={() => { logout(); setMobileOpen(false); }}>
                    {t("nav.logout")}
                  </Button>
                </>
              ) : (
                <>
                  <Link href={`/${locale}/auth/login`} className="flex-1">
                    <Button variant="outline" size="sm" className="w-full">{t("nav.login")}</Button>
                  </Link>
                  <Link href={`/${locale}/auth/register`} className="flex-1">
                    <Button size="sm" className="w-full">{t("nav.register")}</Button>
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </header>

    {/* Tagline banner — English locale only */}
    {locale === "en" && (
      <div className="bg-gray-900 text-center text-xs sm:text-sm text-white py-1.5 tracking-wide">
        Reliable Used Farm Machinery &nbsp;|&nbsp; Export Worldwide &nbsp;|&nbsp; FOB China Port
      </div>
    )}
  </>
  );
}

interface DesktopNavItemProps {
  item: NavItem;
  locale: string;
  t: (key: string) => string;
}

function splitNavLabel(label: string): string {
  if (label.length <= 2) return label;

  // 中文+英文混合：在中英文边界处切分
  // 研究Hub → 研究 \n Hub
  let m = label.match(/^([\u4e00-\u9fa5]+)([A-Za-z].*)$/);
  if (m) return m[1] + "\n" + m[2];
  // AI竞技场 → AI \n 竞技场
  m = label.match(/^([A-Za-z]+)([\u4e00-\u9fa5].*)$/);
  if (m) return m[1] + "\n" + m[2];

  // 纯中文：从中间切
  const mid = Math.ceil(label.length / 2);
  return label.slice(0, mid) + "\n" + label.slice(mid);
}

function DesktopNavItem({ item, locale, t }: DesktopNavItemProps) {
  const label = t(item.labelKey);

  return (
    <Link
      href={`/${locale}${item.href}`}
        className={cn(
          "rounded-lg px-2 py-1.5 text-sm font-medium text-center leading-tight min-w-[3.5rem]",
          item.spotlight
          ? "rounded-full bg-gradient-to-r from-amber-500 via-orange-500 to-red-500 px-3 font-bold text-white shadow-md shadow-orange-500/30 transition-all duration-300 animate-[pulse_2s_ease-in-out_infinite] hover:scale-105 hover:brightness-110 hover:shadow-lg hover:shadow-orange-500/50 dark:shadow-orange-400/30 dark:hover:shadow-orange-400/50"
          : item.highlight
          ? "bg-brand-accent-light text-brand-accent transition-colors dark:text-brand-accent"
          : "text-gray-600 transition-colors hover:bg-gray-100 hover:text-primary-600 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-primary-400"
      )}
    >
      <span className="whitespace-pre-line block">{splitNavLabel(label)}</span>
    </Link>
  );
}

interface MobileNavItemProps {
  item: NavItem;
  locale: string;
  t: (key: string) => string;
  setMobileOpen: (open: boolean) => void;
}

function MobileNavItem({ item, locale, t, setMobileOpen }: MobileNavItemProps) {
  const label = t(item.labelKey);

  return (
    <Link
      href={`/${locale}${item.href}`}
      onClick={() => setMobileOpen(false)}
      className={cn(
        "block rounded-lg px-3 py-2 text-sm font-medium transition-all",
        item.spotlight
          ? "rounded-full bg-gradient-to-r from-amber-500 via-orange-500 to-red-500 font-bold text-white shadow-md shadow-orange-500/30 animate-[pulse_2s_ease-in-out_infinite] hover:scale-[1.02] hover:brightness-110 dark:shadow-orange-400/30"
          : item.highlight
          ? "bg-brand-accent-light text-brand-accent dark:text-brand-accent"
          : "text-gray-600 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-800"
      )}
    >
      {label}
    </Link>
  );
}

interface DesktopDropdownProps {
  item: TopNavItem & { children: NavItem[] };
  locale: string;
  t: (key: string) => string;
  /** 是否已登录（用于"发布产品"入口未登录时跳登录页） */
  isLoggedIn?: boolean;
}

/** 桌面端下拉菜单（hover 展开） */
function DesktopDropdown({ item, locale, t, isLoggedIn }: DesktopDropdownProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const label = t(item.labelKey);

  useEffect(() => {
    if (!open) return;
    const onMouseLeave = () => setOpen(false);
    const onMouseEnter = () => setOpen(true);
    const el = ref.current;
    if (!el) return;
    el.addEventListener("mouseleave", onMouseLeave);
    el.addEventListener("mouseenter", onMouseEnter);
    return () => {
      el.removeEventListener("mouseleave", onMouseLeave);
      el.removeEventListener("mouseenter", onMouseEnter);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        className={cn(
          "flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm font-medium transition-colors",
          open
            ? "bg-gray-100 text-primary-600 dark:bg-gray-800 dark:text-primary-400"
            : "text-gray-600 hover:bg-gray-100 hover:text-primary-600 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-primary-400"
        )}
        aria-expanded={open}
      >
        <span>{label}</span>
        <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div className="absolute left-0 top-full z-50 mt-1 min-w-[13rem] rounded-xl border border-gray-200 bg-white p-1.5 shadow-lg dark:border-gray-700 dark:bg-gray-900">
          {item.children.filter((child) => !child.cnOnly || isCnSite()).map((child) => {
            const childLabel = t(child.labelKey);
            // 「发布产品」未登录时跳登录页（带回跳），登录后直达发布页
            const isPublish = child.href === "/seller/products/new" || child.href === "/seller/parts/new";
            const href = isPublish && !isLoggedIn
              ? `/${locale}/auth/login?redirect=${encodeURIComponent(`/${locale}${child.href}`)}`
              : `/${locale}${child.href}`;
            return (
              <Link
                key={child.href + child.labelKey}
                href={href}
                className={cn(
                  "flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors",
                  child.spotlight
                    ? "font-bold text-white bg-gradient-to-r from-amber-500 via-orange-500 to-red-500 hover:brightness-110"
                    : child.highlight
                    ? "font-medium text-brand-accent bg-brand-accent-light hover:bg-brand-accent/20 dark:text-brand-accent"
                    : "text-gray-600 hover:bg-gray-50 hover:text-primary-600 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-primary-400"
                )}
              >
                {childLabel}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface MobileDropdownProps {
  item: TopNavItem & { children: NavItem[] };
  locale: string;
  t: (key: string) => string;
  setMobileOpen: (open: boolean) => void;
  isLoggedIn?: boolean;
}

/** 移动端下拉：点击标题展开子项 */
function MobileDropdown({ item, locale, t, setMobileOpen, isLoggedIn }: MobileDropdownProps) {
  const [open, setOpen] = useState(false);
  const label = t(item.labelKey);

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-800"
      >
        <span>{label}</span>
        <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="ml-3 space-y-0.5 border-l border-gray-200 pl-3 dark:border-gray-700">
          {item.children.filter((child) => !child.cnOnly || isCnSite()).map((child) => {
            const isPublish = child.href === "/seller/products/new" || child.href === "/seller/parts/new";
            const href = isPublish && !isLoggedIn
              ? `/${locale}/auth/login?redirect=${encodeURIComponent(`/${locale}${child.href}`)}`
              : `/${locale}${child.href}`;
            return (
              <Link
                key={child.href + child.labelKey}
                href={href}
                onClick={() => setMobileOpen(false)}
                className={cn(
                  "block rounded-lg px-3 py-2 text-sm",
                  child.spotlight
                    ? "font-bold text-orange-600 dark:text-orange-400"
                    : child.highlight
                    ? "font-medium text-brand-accent dark:text-brand-accent"
                    : "text-gray-600 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-800"
                )}
              >
                {t(child.labelKey)}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * 🔴 这是 navbar 文件内的本地实现，与 src/components/layout/language-switcher.tsx
 * 里的独立组件同名但互不引用。2026-12-01 事故正是由此产生：有人改了独立文件，
 * 以为下拉已经收敛，而页面用的是下面这份 → .cn 依旧露出 8 语。
 * 语种集合已统一走 getSwitcherLanguages()；渲染逻辑待与独立组件合并（技术债）。
 */
function LanguageSwitcher({ locale }: { locale: string }) {
  const [open, setOpen] = useState(false);

  // 🔴 语种集合必须从真相源取（.cn = zh/en 2 语，.com = 8 语）。
  // 此处曾硬编码 8 项，绕过了 getLocales()，导致 .cn 下拉露出 6 个
  // 根本没有字典与路由的语种（点了直接 404）。2026-12-01 修复。
  const languages = getSwitcherLanguages(getSiteVariant());

  const current = languages.find((l) => l.code === locale) || languages[0];

  return (
    <div className="relative">
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
      >
        <Globe className="h-4 w-4" />
        <span className="hidden sm:inline">{current.flag} {current.label}</span>
        <span className="sm:hidden">{current.flag}</span>
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-50" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-full z-50 mt-1 w-36 rounded-lg border border-gray-200 bg-white py-1 shadow-lg dark:border-gray-700 dark:bg-gray-900">
            {languages.map((lang) => (
              <Link
                key={lang.code}
                href={`/${lang.code}`}
                onClick={() => setOpen(false)}
                className={cn(
                  "flex items-center gap-2 px-3 py-2 text-sm hover:bg-gray-50 dark:hover:bg-gray-800",
                  lang.code === locale
                    ? "font-medium text-primary-600 bg-primary-50 dark:bg-primary-900/30 dark:text-primary-400"
                    : "text-gray-600 dark:text-gray-300"
                )}
              >
                <span>{lang.flag}</span>
                <span>{lang.label}</span>
              </Link>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
