import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { middleware } from "@/middleware";

/**
 * 邮件里的验证链接必须「免登录可打开」。
 *
 * 事故（2026-12-01 老板实测，两站均复现）：
 *   卖家点邮件里的「验证邮箱」按钮 → 浏览器只有一行裸 JSON
 *     {"success":false,"error":"Unauthorized"}
 *   根因：middleware 的 PROTECTED_PATHS 里有 "/api/seller"，前缀匹配把
 *   /api/seller/products/contact-email/verify 也算了进去，要求 Bearer token；
 *   而用户是在邮件客户端点开链接，浏览器根本没有登录态。
 *
 * 这类缺陷的共性是「单测测不到」：路由自身的验签逻辑完全正确，
 * 只有把请求真的送进 middleware 才会暴露。所以这里直接调用 middleware，
 * 而不是读源码断言字符串 —— 断言源码只证明"写了这行"，证明不了"拦不拦"。
 */

/** 构造一个无 Authorization 头、无 cookie 的裸请求（等价于从邮件客户端点开） */
function anonymousGet(url: string): NextRequest {
  return new NextRequest(url, { method: "GET" });
}

describe("middleware —— 邮件验证链接免登录豁免", () => {
  it(".cn 站：联系邮箱验证链接未登录不返回 401", async () => {
    const res = await middleware(
      anonymousGet("https://usedfarmmach.cn/api/seller/products/contact-email/verify?token=abc")
    );
    expect(res.status).not.toBe(401);
    // 豁免后应落到 NextResponse.next()，绝不能是那条裸 JSON
    const contentType = res.headers.get("content-type") || "";
    expect(contentType).not.toContain("application/json");
  });

  it(".com 站：同一链接同样不返回 401", async () => {
    const res = await middleware(
      anonymousGet(
        "https://www.usedfarmmach.com/api/seller/products/contact-email/verify?token=abc"
      )
    );
    expect(res.status).not.toBe(401);
  });

  it("豁免只放开这一条：同前缀的其他卖家接口仍受保护", async () => {
    const cases = [
      // 产品列表：卖家数据，必须登录
      "https://usedfarmmach.cn/api/seller/products",
      // 单产品读写：必须登录
      "https://usedfarmmach.cn/api/seller/products/abc123",
      // 发起验证邮件：必须登录（否则可被当成骚扰邮件触发器）
      "https://usedfarmmach.cn/api/seller/products/abc123/contact-email",
    ];
    for (const url of cases) {
      const res = await middleware(anonymousGet(url));
      expect(res.status, `未受保护：${url}`).toBe(401);
    }
  });

  it("豁免不外溢：前缀相近但不相同的路径仍受保护", async () => {
    // 若把豁免写成 startsWith("/api/seller/products/contact-email")，
    // 这条就会漏 —— 只放开 verify 这一个动作。
    const res = await middleware(
      anonymousGet(
        "https://usedfarmmach.cn/api/seller/products/contact-email/verify-other?token=abc"
      )
    );
    expect(res.status).toBe(401);
  });
});

describe("找回密码 —— .com 站不提供手机号通道", () => {
  // 与 login-form.tsx 同一口径：tabBar 由 `!isCom &&` 控制，
  // 四个手机号分支也要各自带 `!isCom &&`，否则切换条没了但分支还在。
  const src = readFileSync(
    join(process.cwd(), "src", "components", "auth", "forgot-password-form.tsx"),
    "utf8"
  );

  it("Tab 切换条只在 .cn 渲染", () => {
    expect(src).toMatch(/const tabBar = !isCom && \(/);
  });

  it("四个手机号分支都带 !isCom 守卫", () => {
    for (const marker of [
      'if (!isCom && tab === "sms" && step === "done")',
      'if (!isCom && tab === "sms" && step === "select")',
      'if (!isCom && tab === "sms" && step === "password")',
      'if (!isCom && tab === "sms") {',
    ]) {
      expect(src, `守卫缺失：${marker}`).toContain(marker);
    }
  });

  it("不存在遗漏守卫的手机号分支", () => {
    // 任何 `if (tab === "sms"` 都说明该分支在 .com 站也会命中
    expect(src).not.toContain('if (tab === "sms"');
  });
});
