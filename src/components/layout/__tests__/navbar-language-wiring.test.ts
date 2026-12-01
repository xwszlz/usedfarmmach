import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * 接线锁：语言下拉必须真的接在 getSwitcherLanguages 上。
 *
 * 背景（2026-12-01 线上事故）：
 *   PR #453 把 src/components/layout/language-switcher.tsx 改成「按站点收敛」
 *   （.cn = 2 语 / .com = 8 语），纯函数单测 3/3 全绿、CI 全绿、部署 conclusion=success、
 *   镜像 tag 也确实是 merge commit —— 但 .cn 线上下拉依旧 8 语，硬刷新与无痕窗口都不变。
 *
 *   真因：navbar.tsx 自己在文件底部定义了同名本地组件 `function LanguageSwitcher`，
 *   内部硬编码 8 项语种表；页面渲染的是那一份，而独立文件**全仓库无人 import**
 *   —— 是孤儿代码。改动本身没错，只是改在了一个不会被加载的文件上。
 *
 *   教训：只测「纯函数返回什么」不足以证明「页面真的调用了它」。
 *   本测试对调用点本身做源码断言，锁死接线关系。
 */

const NAVBAR = join(process.cwd(), "src", "components", "layout", "navbar.tsx");

/** 去掉注释行后的代码 —— 注释里出现语种名属正常说明文字，不应判违规 */
const code = readFileSync(NAVBAR, "utf8")
  .split(/\r?\n/)
  .filter((text) => {
    const t = text.trim();
    return !(t.startsWith("//") || t.startsWith("*") || t.startsWith("/*"));
  })
  .join("\n");

describe("navbar 语言下拉 —— 必须接在真相源上", () => {
  it("从 @/components/layout/language-switcher 导入 getSwitcherLanguages", () => {
    expect(code).toMatch(
      /import\s*\{[^}]*getSwitcherLanguages[^}]*\}\s*from\s*"@\/components\/layout\/language-switcher"/
    );
  });

  it("语种集合由 getSwitcherLanguages(getSiteVariant()) 求得，而非字面量", () => {
    expect(code).toMatch(/getSwitcherLanguages\(\s*getSiteVariant\(\)\s*\)/);
  });

  it("代码中不得再硬编码语种表（6 个非中文站语种任一出现即失败）", () => {
    for (const label of ["Русский", "Español", "Português", "العربية", "Français", "हिन्दी"]) {
      expect(code).not.toContain(`label: "${label}"`);
    }
  });
});
