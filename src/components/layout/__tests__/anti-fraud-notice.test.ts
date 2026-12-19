/**
 * 全站反诈提示口径测试（2026-12-19）
 *
 * 锁死以下红线：
 *   ① 11 语提示齐全且非空、非英文语种不得等于英文值（防漏翻）；
 *   ② 文案必须包含"不通过邮件通知变更收款账户"与"付款前电话核实"两个核心口径；
 *   ③ 纯服务端展示组件：无登录/会话依赖、无外部服务调用（.cn 构建期零境外端点）；
 *   ④ Footer 已挂载本组件（否则改了组件但没接线，等于没上线）。
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const NOTICE = readFileSync(
  join(ROOT, "src/components/layout/anti-fraud-notice.tsx"),
  "utf8"
);
const FOOTER = readFileSync(
  join(ROOT, "src/components/layout/footer.tsx"),
  "utf8"
);

const REQUIRED = ["zh", "en", "ru", "ar", "de", "es", "fr", "hi", "pl", "pt", "tr"];

function textFor(loc: string): string {
  const m = NOTICE.match(new RegExp(`${loc}:\\s*"((?:[^"\\\\]|\\\\.)*)"`));
  return m?.[1] ?? "";
}

describe("全站反诈提示", () => {
  it("11 语提示齐全、非空、非英文语种不等于英文值", () => {
    const en = textFor("en");
    expect(en.length).toBeGreaterThan(0);
    for (const loc of REQUIRED) {
      const txt = textFor(loc);
      expect(txt, `${loc} 提示为空`).toBeTruthy();
      if (loc !== "en") {
        expect(txt, `${loc} 提示漏翻成英文`).not.toBe(en);
      }
    }
  });

  it("中英核心口径完整：不邮件通知改账户 + 付款前电话核实", () => {
    const zh = textFor("zh");
    const en = textFor("en");
    expect(zh).toContain("不会通过邮件");
    expect(zh).toContain("收款账户");
    expect(zh).toContain("电话核实");
    expect(en.toLowerCase()).toContain("never notify");
    expect(en.toLowerCase()).toContain("bank account");
    expect(en.toLowerCase()).toContain("verify by phone");
  });

  it("纯服务端展示组件：无登录/会话/境外服务依赖", () => {
    expect(NOTICE).not.toContain("use client");
    expect(NOTICE).not.toMatch(/useAuth|getToken|verifyToken|getServerSession|headers\(/);
    expect(NOTICE).not.toMatch(/resend|neon\.tech|api\.resend\.com/i);
  });

  it("Footer 已挂载反诈提示组件", () => {
    expect(FOOTER).toContain("AntiFraudNotice");
    expect(FOOTER).toContain("components/layout/anti-fraud-notice");
  });
});
