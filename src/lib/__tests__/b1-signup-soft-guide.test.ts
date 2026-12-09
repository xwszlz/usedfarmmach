/**
 * B1 · 境内用户「软引导不硬拦」回归（2026-12-09）
 *
 * 背景：.com 注册页对 +86 / country=CN / 大陆手机号一律 403，
 * 用户实测「点 .com 全球站国内用户不能登录」——其实是注册被堵死，
 * 前端只有一句红字、无跳转，体验上等于登不进去。
 * 老板拍板 B1：允许境内用户注册 .com，改成非阻断引导。
 *
 * 这里对源码做断言，而不是 mock NextRequest/prisma 跑集成：
 *   - 「403 硬拦是否存在」是纯代码结构事实，集成测试未必覆盖到该分支
 *   - 同时锁住合规红线：dataCrossBorderConsent 强制校验不得被顺手删掉
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROUTE = readFileSync(
  join(process.cwd(), "src/app/api/auth/register/route.ts"),
  "utf8"
);
const FORM = readFileSync(
  join(process.cwd(), "src/components/auth/register-form.tsx"),
  "utf8"
);
const VALIDATORS = readFileSync(
  join(process.cwd(), "src/lib/validators.ts"),
  "utf8"
);

/** 去掉整行 // 注释后的代码体（注释里会提到旧逻辑，不应干扰断言） */
const codeOnly = (s: string) =>
  s
    .split(/\r?\n/)
    .filter((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*"))
    .join("\n");

describe("B1 · .com 注册境内用户不再被硬拦", () => {
  it("路由中不再返回 DOMESTIC_USER_NOT_ALLOWED 403", () => {
    const code = codeOnly(ROUTE);
    expect(code).not.toContain("DOMESTIC_USER_NOT_ALLOWED");
    expect(code).not.toContain("境内用户暂不支持");
  });

  it("前端注册表单保留前往 .cn 的非阻断引导链接", () => {
    expect(FORM).toContain("https://www.usedfarmmach.cn/zh/register");
  });

  it("合规红线：数据出境同意仍为 .com 必勾选项", () => {
    const code = codeOnly(VALIDATORS);
    // registerSchema 里 consent 仍以 isComSite() 为条件强制勾选
    expect(code).toMatch(/dataCrossBorderConsent:\s*isComSite\(\)/);
    expect(code).toContain("请勾选并同意《数据出境》单独同意条款");
  });

  it("手机号归一化仍在（查重/落库语义未被 B1 破坏）", () => {
    expect(codeOnly(ROUTE)).toContain("normalizePhone(phone)");
  });
});
