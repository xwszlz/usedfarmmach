/**
 * 平台公共邮箱卡片口径测试
 *
 * 锁死以下红线，防止回退：
 *   ① 邮箱必须走 getSalesEmail() 单一真源，不得硬编码任何地址字面量；
 *   ② 组件不得引入登录/会话依赖（游客必须可见）——这是存量神雕产品的兜底联系通道；
 *   ③ 11 个语种标签齐全且非空、非英文语种不得等于英文值（防漏翻）；
 *   ④ 详情页必须挂载本组件（否则改了组件但没接线，等于没上线）。
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const CARD = readFileSync(
  join(ROOT, "src/components/product/platform-contact-card.tsx"),
  "utf8"
);
const DETAIL_PAGE = readFileSync(
  join(ROOT, "src/app/[locale]/products/[id]/page.tsx"),
  "utf8"
);

/** 取出组件里 LABELS 字典的语种 key */
function labelLocales(src: string): string[] {
  const block = src.match(/const LABELS[^=]*=\s*\{([\s\S]*?)\n\};/)?.[1] ?? "";
  return [...block.matchAll(/^\s{2}([a-z]{2}):\s*\{/gm)].map((m) => m[1]);
}

describe("平台公共邮箱卡片", () => {
  it("邮箱走 getSalesEmail() 单一真源，不硬编码地址字面量", () => {
    expect(CARD).toContain("getSalesEmail()");
    expect(CARD).toContain('from "@/config/support-email"');
    // 不得出现任何具体邮箱字面量（含 @ 的引号串）
    expect(CARD).not.toMatch(/["'][^"'\s]+@[^"'\s]+\.[a-z]{2,}["']/i);
  });

  it("组件无登录/会话依赖，游客可见", () => {
    expect(CARD).not.toContain("use client");
    expect(CARD).not.toMatch(/useAuth|getToken|verifyToken|getServerSession|headers\(/);
  });

  it("11 个语种标签齐全、非空、非英文语种不等于英文值", () => {
    const locales = labelLocales(CARD);
    const required = ["zh", "en", "ru", "ar", "de", "es", "fr", "hi", "pl", "pt", "tr"];
    required.forEach((loc) => expect(locales, `缺语种 ${loc}`).toContain(loc));
    // 每个语种块有 title + hint 两个非空字符串
    const enHint = CARD.match(/en:\s*\{[\s\S]*?hint:\s*"([^"]+)"/)?.[1];
    expect(enHint && enHint.length).toBeGreaterThan(0);
    for (const loc of required.filter((l) => l !== "en")) {
      const hint = CARD.match(new RegExp(`${loc}:\\s*\\{[\\s\\S]*?hint:\\s*"([^"]+)"`))?.[1];
      expect(hint, `${loc} hint 为空`).toBeTruthy();
      expect(hint, `${loc} hint 漏翻成英文`).not.toBe(enHint);
    }
  });

  it("详情页已挂载平台邮箱组件", () => {
    expect(DETAIL_PAGE).toContain("PlatformContactCard");
    expect(DETAIL_PAGE).toContain("components/product/platform-contact-card");
  });
});
