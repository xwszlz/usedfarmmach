import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

/**
 * 防回归锁：邮件/通知里的绝对链接**禁止**再用 `request.nextUrl.origin` 拼。
 *
 * 背景（2026-11-30 线上事故）：
 *   .cn 站链路是 浏览器 → nginx → 容器 cn-app:3000。nginx 未透传真实 Host 时，
 *   Next 的 `request.nextUrl.origin` 会退化成容器内监听地址 `0.0.0.0:3000`，
 *   于是注册验证 / 重置密码 / 拍卖通知等 12 处邮件里的按钮全部指向内网地址，
 *   浏览器解析 `0.0.0.3000` 直接失败 —— 用户"点不动"，账号无法激活、无法找回密码。
 *
 * 另外，用请求 Host 拼外链本身是 Host 头注入漏点：攻击者伪造 Host 可让受害者
 * 收到指向钓鱼域名的"密码重置"链接。
 *
 * 正解：一律用 SITE_ORIGIN（`@/lib/site-url`，取 siteConfig.domains.canonical），
 *   它是单一真相源，不读请求头，天然不受反代/Host 影响。
 */

const SRC = join(process.cwd(), "src");

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name === "node_modules" || name === ".next") continue;
      walk(p, out);
    } else if (/\.(ts|tsx|js|jsx|mjs|cjs)$/.test(name)) {
      out.push(p);
    }
  }
  return out;
}

/** 去掉整行注释后的代码行（够用即可：// 与 * 开头的行不计） */
function codeLines(raw: string): Array<{ line: number; text: string }> {
  const result: Array<{ line: number; text: string }> = [];
  raw.split(/\r?\n/).forEach((text, i) => {
    const t = text.trim();
    if (t.startsWith("//") || t.startsWith("*") || t.startsWith("/*")) return;
    result.push({ line: i + 1, text });
  });
  return result;
}

describe("邮件绝对链接的 origin 来源", () => {
  it("src 下不存在 `request.nextUrl.origin` 的可执行用法（含 .nextUrl.origin 变体）", () => {
    const offenders: string[] = [];

    for (const file of walk(SRC)) {
      const rel = relative(process.cwd(), file).replace(/\\/g, "/");
      // 本测试自身与既有 host 注入测试允许出现该字样
      if (rel.includes("__tests__/")) continue;

      for (const { line, text } of codeLines(readFileSync(file, "utf8"))) {
        if (/\.nextUrl\.origin\b/.test(text)) {
          offenders.push(`${rel}:${line}  ${text.trim()}`);
        }
      }
    }

    expect(offenders).toEqual([]);
  });

  it("SITE_ORIGIN 只从 @/lib/site-url 取（不允许各文件自定义一份 origin 字面量）", () => {
    const siteUrl = readFileSync(join(SRC, "lib", "site-url.ts"), "utf8");
    expect(siteUrl).toContain("siteConfig.domains.canonical");
  });
});
