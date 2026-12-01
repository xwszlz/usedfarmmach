/**
 * Playwright E2E 门禁配置（V1.0 提测前置，2026-12-01）
 *
 * 两种运行模式：
 * 1) 默认（零依赖）：不启动 webServer，跑 e2e/smoke.spec.ts 里的「引擎自检」用例，
 *    证明 Playwright 工具链 + Chromium 在本机可用。CI / 新 clone 后第一时间可跑，
 *    不依赖 DATABASE_URL、不依赖 Next 构建产物。
 * 2) 真实站点拨测：设置 E2E_BASE_URL（如 https://www.usedfarmmach.com）后，
 *    e2e/live-routing.spec.ts 会追加执行，验证 24 语路由 / .cn 2 语锁定的真实 HTTP 行为。
 *
 * 环境变量：
 *   E2E_BASE_URL      可选，真实站点根 URL；未设置则 live-routing.spec.ts 自动 skip。
 *   E2E_SITE          com | cn，配合 E2E_BASE_URL 决定断言口径（默认 com）。
 *   CI                设置后：workers=1、retries=2、禁用交互、强制 HTML reporter。
 *   PLAYWRIGHT_BROWSERS_PATH  浏览器目录（本机已预设 D:\ms-playwright）。
 */
import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.E2E_BASE_URL?.replace(/\/$/, "") || undefined;
const site = (process.env.E2E_SITE === "cn" ? "cn" : "com") as "com" | "cn";

export default defineConfig({
  testDir: "./e2e",
  // 门禁只跑明确标注的 spec；live 用例靠 E2E_BASE_URL 控制 skip
  testMatch: "**/*.spec.ts",
  fullyParallel: !process.env.CI,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI
    ? [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]]
    : [["list"]],
  timeout: 30_000,
  expect: { timeout: 5_000 },
  use: {
    baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    headless: true,
    ...devices["Desktop Chrome"],
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  metadata: {
    site,
    mode: baseURL ? "live" : "engine-selfcheck",
  },
});
