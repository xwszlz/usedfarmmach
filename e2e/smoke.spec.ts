/**
 * E2E 门禁 · 引擎自检（默认模式，零外部依赖）
 *
 * 目的：证明 Playwright 工具链 + Chromium 在本机 / CI 可真实启动并完成一次导航断言。
 * 这是「门禁可跑」的最小可信证据 —— 不依赖 DATABASE_URL、不依赖 Next 构建产物、
 * 不依赖网络。任何环境只要 `npm ci && npm run test:e2e` 绿，就说明 E2E 基础设施就绪。
 *
 * 业务路由的真实 HTTP 断言在 live-routing.spec.ts（需 E2E_BASE_URL）。
 */
import { test, expect } from "@playwright/test";

test.describe("Playwright 引擎自检", () => {
  test("Chromium 可启动并完成 data URL 导航与 DOM 断言", async ({ page }) => {
    await page.goto(
      "data:text/html,<html><head><title>gate</title></head><body><h1 id='ok'>playwright-ready</h1></body></html>"
    );
    await expect(page).toHaveTitle("gate");
    await expect(page.locator("#ok")).toHaveText("playwright-ready");
  });

  test("route 拦截可用（为后续 mock 后端用例打底）", async ({ page }) => {
    // 注意：page.route 只拦截「页面发起的」请求；page.request / APIRequestContext
    // 走独立通道、不受其影响。故这里用 page 内 fetch 触发拦截。
    await page.route("**/api/health", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' })
    );
    await page.goto("data:text/html,<html><body><div id='result'></div></body></html>");
    const body = await page.evaluate(async () => {
      const res = await fetch("https://example.invalid/api/health");
      return { status: res.status, json: await res.json() };
    });
    expect(body.status).toBe(200);
    expect(body.json).toEqual({ ok: true });
  });
});
