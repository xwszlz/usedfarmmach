"use client";

import Link from "next/link";
import { Globe } from "lucide-react";
import { useState } from "react";
import { getLocales } from "@/config/locales";
import { getSiteVariant } from "@/config/site";

interface LanguageSwitcherProps {
  locale: string;
  className?: string;
}

/**
 * 显示名 / 国旗元数据：只收录已有真实字典的 8 语。
 * 16 语字典在 W2-3 补齐，提前放进来会让用户点到「显示英文」的假翻译。
 * 语种集合本身不在这里定义，一律从真相源 getLocales() 取。
 */
const LANGUAGE_META: Record<string, { label: string; flag: string }> = {
  zh: { label: "中文", flag: "🇨🇳" },
  en: { label: "English", flag: "🇺🇸" },
  ru: { label: "Русский", flag: "🇷🇺" },
  es: { label: "Español", flag: "🇪🇸" },
  pt: { label: "Português", flag: "🇧🇷" },
  ar: { label: "العربية", flag: "🇸🇦" },
  fr: { label: "Français", flag: "🇫🇷" },
  hi: { label: "हिन्दी", flag: "🇮🇳" },
};

/**
 * 当前站点下拉菜单真正可点的语种：.cn = zh/en 两语，.com = 8 语。
 * 纯函数，便于单测锁死「.cn 不外露其他语种」。
 */
export function getSwitcherLanguages(site: "com" | "cn") {
  return getLocales(site)
    .filter((code) => code in LANGUAGE_META)
    .map((code) => ({ code, ...LANGUAGE_META[code] }));
}

export function LanguageSwitcher({ locale, className }: LanguageSwitcherProps) {
  const [open, setOpen] = useState(false);
  const languages = getSwitcherLanguages(getSiteVariant());
  const current = languages.find((l) => l.code === locale) || languages[0];

  return (
    <div className={`relative ${className ?? ""}`}>
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-100 hover:text-primary-600"
      >
        <Globe className="h-4 w-4" />
        <span>{current.flag} {current.label}</span>
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-50" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-full z-50 mt-1 w-36 rounded-lg border bg-white py-1 shadow-lg">
            {languages.map((lang) => (
              <Link
                key={lang.code}
                href={`/${lang.code}`}
                onClick={() => setOpen(false)}
                className={`flex items-center gap-2 px-3 py-2 text-sm hover:bg-gray-50 ${
                  lang.code === locale
                    ? "font-medium text-primary-600 bg-primary-50"
                    : "text-gray-600"
                }`}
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
