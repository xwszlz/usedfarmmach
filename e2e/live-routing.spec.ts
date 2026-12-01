/**
 * E2E 门禁 · 真实站点路由断言（可选模式，需 E2E_BASE_URL）
 *
 * 未设置 E2E_BASE_URL 时全部 skip —— 保证默认门禁零依赖可跑。
 * 设置后验证 W1 三件套的核心线上行为：
 *   - .com：24 语路由返回 200（抽样 de / sw / en / zh）
 *   - .cn ：仅 zh/en 200，/de/ 应 404（2 语锁定，防止语言菜单泄漏回归）
 *
 * 用法：
 *   E2E_BASE_URL=https://www.usedfarmmach.com E2E_SITE=com npm run test:e2e
 *   E2E_BASE_URL=https://www.usedfarmmach.cn   E2E_SITE=cn  npm run test:e2e
 */
import { test, expect } from "@playwright/test";

const baseURL = process.env.E2E_BASE_URL?.replace(/\/$/, "");
const site = (process.env.E2E_SITE === "cn" ? "cn" : "com") as "com" | "cn";

test.describe(`真实站点路由 · ${site}`, () => {
  test.skip(!baseURL, "未设置 E2E_BASE_URL，跳过真实站点拨测");

  test("首页默认语返回 200", async ({ request }) => {
    const response = await request.get(`${baseURL}/`);
    expect(response.status()).toBe(200);
  });

  if (site === "com") {
    for (const locale of ["de", "sw", "en", "zh", "ar"]) {
      test(`.com /${locale}/ 返回 200`, async ({ request }) => {
        const response = await request.get(`${baseURL}/${locale}/`);
        expect(response.status()).toBe(200);
      });
    }
  } else {
    for (const locale of ["zh", "en"]) {
      test(`.cn /${locale}/ 返回 200`, async ({ request }) => {
        const response = await request.get(`${baseURL}/${locale}/`);
        expect(response.status()).toBe(200);
      });
    }
    test(".cn /de/ 返回 404（2 语锁定，防多语泄漏）", async ({ request }) => {
      const response = await request.get(`${baseURL}/de/`);
      expect(response.status()).toBe(404);
    });
  }
});
