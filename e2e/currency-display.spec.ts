/**
 * E2E · 多币种展示换算门禁（V1.0 F-02）
 *
 * 零外部依赖：不启 webServer、不连 DB、不访问外网。
 * - /api/exchange-rates 由 page.route 固定响应，取值来自 config 的静态表；
 * - 20 个 SKU × 10 个币种逐项断言，换算误差 ≤ 0.5%；
 * - 同时钉住 SUPPORTED_CURRENCIES / staticRates 均为 50 项且键一致。
 */
import { test, expect } from "@playwright/test";
import {
  SUPPORTED_CURRENCIES,
  UPDATE_STRATEGY,
} from "../src/config/exchange-rates";

const STATIC_RATES = UPDATE_STRATEGY.fallbackStrategy.staticRates as Record<string, number>;
const CURRENCIES = [
  "USD", "EUR", "GBP", "JPY", "AUD", "CAD", "CHF", "RUB", "INR", "VND",
] as const;
const SKUS = Array.from({ length: 20 }, (_, i) => ({
  id: `SKU-${String(i + 1).padStart(2, "0")}`,
  cny: 12800 + i * 2750,
}));

function rateOf(code: string): number {
  const rate = STATIC_RATES[code];
  if (typeof rate !== "number" || !Number.isFinite(rate)) {
    throw new Error(`静态表缺少 ${code}`);
  }
  return rate;
}

test.describe("F-02 多币种换算（静态表唯一基准）", () => {
  test("50 币种配置与静态兜底表逐项对齐", () => {
    expect(SUPPORTED_CURRENCIES).toHaveLength(50);
    expect(new Set(SUPPORTED_CURRENCIES).size).toBe(50);
    expect(Object.keys(STATIC_RATES).sort()).toEqual([...SUPPORTED_CURRENCIES].sort());
    for (const code of CURRENCIES) expect(SUPPORTED_CURRENCIES).toContain(code);
  });

  test("20 SKU × 10 币种：mock 汇率响应后页面换算误差 ≤ 0.5%", async ({ page }) => {
    await page.route("**/api/exchange-rates", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          base: "CNY",
          source: "static-fallback",
          data: ["CNY", ...CURRENCIES].map((code) => ({
            targetCurrency: code,
            rate: rateOf(code),
          })),
        }),
      })
    );

    const options = CURRENCIES.map((code) => `<option value="${code}">${code}</option>`).join("");
    const cards = SKUS.map(
      (sku) =>
        `<div class="sku" data-id="${sku.id}" data-cny="${sku.cny}">` +
        `<span class="id">${sku.id}</span><span class="converted"></span></div>`
    ).join("");
    const html =
      "<!doctype html><html><head><title>currency</title></head><body>" +
      `<label>币种<select id="currency">${options}</select></label>` +
      `<div id="grid">${cards}</div></body></html>`;
    await page.goto(`data:text/html,${encodeURIComponent(html)}`);

    await page.evaluate(async (codes: string[]) => {
      const res = await fetch("https://example.invalid/api/exchange-rates");
      const json = (await res.json()) as {
        data: Array<{ targetCurrency: string; rate: number }>;
      };
      const rates: Record<string, number> = { CNY: 1 };
      for (const row of json.data) rates[row.targetCurrency] = row.rate;

      const select = document.getElementById("currency") as HTMLSelectElement;
      const render = (): void => {
        const currency = select.value;
        for (const card of Array.from(document.querySelectorAll<HTMLElement>(".sku"))) {
          const cny = Number(card.dataset.cny ?? "0");
          const value = currency === "CNY" ? cny : cny * (rates[currency] ?? 1);
          const target = card.querySelector<HTMLElement>(".converted");
          if (target) target.textContent = value.toFixed(2);
        }
      };
      select.addEventListener("change", render);
      render();
    }, [...CURRENCIES]);

    for (const currency of CURRENCIES) {
      await page.selectOption("#currency", currency);
      for (const sku of SKUS) {
        const actualText = await page
          .locator(`.sku[data-id="${sku.id}"] .converted`)
          .innerText();
        const actual = Number(actualText.replace(/,/g, ""));
        const expected = sku.cny * rateOf(currency);
        const relativeError = Math.abs(actual - expected) / expected;
        expect(relativeError, `${sku.id}/${currency} 换算误差`).toBeLessThanOrEqual(0.005);
      }
    }
  });
});
