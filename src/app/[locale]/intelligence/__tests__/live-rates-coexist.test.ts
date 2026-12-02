import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * 汇率展示统一改造防回归（老板 2026-12-02 否掉 C 方案并存）：
 * 情报页不再另加实时汇率条；周报卡里的汇率数字由 /api/intelligence
 * 服务端用统一汇率源替换占位符后返回。
 *
 * 这里用源码断言而非渲染快照：接线关系一旦被改回「另起一条」，
 * 单测函数返回值证明不了页面真的还在用周报卡（#453 孤儿组件教训）。
 */
const SRC = readFileSync(
  join(process.cwd(), "src", "app", "[locale]", "intelligence", "page-client.tsx"),
  "utf8"
);

describe("汇率展示：统一数据源，无实时汇率条", () => {
  it("LiveRatesBar 及其专属文案/接口已移除", () => {
    expect(SRC).not.toContain("function LiveRatesBar(");
    expect(SRC).not.toContain("<LiveRatesBar");
    expect(SRC).not.toContain('fetch("/api/exchange-rates")');
    expect(SRC).not.toContain("inverseRate");
    expect(SRC).not.toContain("实时汇率（每日更新）");
    expect(SRC).not.toContain("LIVE_RATE_COPY");
  });

  it("周报卡仍由 IntelCard 渲染 detailedContent", () => {
    expect(SRC).toContain("interface MarketIntelItem");
    expect(SRC).toContain("detailedContent?: string");
    expect(SRC).toContain("renderContent(item.detailedContent)");
    expect(SRC).toContain("<IntelCard");
  });

  it("市场情报数据仍来自 /api/intelligence 并写入页面状态", () => {
    expect(SRC).toContain("`/api/intelligence?locale=${locale}&date=${dateParam}`");
    expect(SRC).toContain("`/api/intelligence?locale=${locale}`");
    expect(SRC).toContain("setMarketData(d.data)");
    expect(SRC).toContain("setDataDate(d.date)");
  });

  it("不新增 messages 字典文案（内联/服务端替换即可）", () => {
    expect(SRC).not.toContain("messages/");
    expect(SRC).not.toContain('useTranslations("exchangeRates")');
    expect(SRC).toContain('useTranslations("intelligence")');
  });
});
