import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * 汇率展示「快照与实时并存」防回归（老板 2026-12-02 拍板 C 方案）。
 *
 * 背景：/zh/intelligence 的「当期汇率（真实抓取，11-29）」是 MarketIntel 表里
 * 按周导入的历史快照，写死在 detailedContent 里。老板指出用户会误以为是实时牌价。
 * C 方案 = 快照原文保留作为历史依据 + 另起实时汇率条，二者互不覆盖。
 *
 * 这里用源码断言而非渲染快照：并存是一种「接线关系」，
 * 单测函数返回值证明不了页面真的渲染了它（#453 改孤儿组件的教训）。
 */
const SRC = readFileSync(
  join(process.cwd(), "src", "app", "[locale]", "intelligence", "page-client.tsx"),
  "utf8"
);

describe("汇率展示：快照与实时并存", () => {
  it("实时汇率组件已定义且已接入渲染树", () => {
    expect(SRC).toContain("function LiveRatesBar(");
    // 必须在 JSX 中真实出现，不能只是定义在那儿（孤儿组件陷阱）
    expect(SRC).toMatch(/<LiveRatesBar\s+locale=\{locale\}\s*\/>/);
  });

  it("实时数据来自 /api/exchange-rates，不是周报快照接口", () => {
    expect(SRC).toContain('fetch("/api/exchange-rates")');
    // 限定在 LiveRatesBar 函数体（到下一个 interface 声明）内，避免误判后面的市场情报组件
    const start = SRC.indexOf("function LiveRatesBar(");
    const end = SRC.indexOf("interface IntelCardProps", start);
    const liveBlock = SRC.slice(start, end);
    expect(liveBlock).not.toContain("/api/intelligence");
  });

  it("折算口径用 inverseRate（1 外币 = 多少 CNY），与快照 EUR/CNY 7.91 同口径", () => {
    expect(SRC).toContain('r.baseCurrency === "CNY"');
    expect(SRC).toContain("row.inverseRate");
    expect(SRC).toContain("picked.push({ cur, value: row.inverseRate })");
    // 不得拿 rate（CNY->外币，0.13xx）当牌价直接展示
    expect(SRC).not.toContain("picked.push({ cur, value: row.rate })");
  });

  it("展示 EUR/USD/GBP/RUB 四对，与快照卡口径对齐且不引入无数据项", () => {
    expect(SRC).toContain('const LIVE_RATE_PAIRS = ["EUR", "USD", "GBP", "RUB"]');
  });

  it("展示数据时间 dataAt 与来源 source，避免再次被误认为静态", () => {
    expect(SRC).toContain("meta?.dataAt");
    expect(SRC).toContain("meta?.source");
    expect(SRC).toContain("{copy.source}: {meta?.source}");
    expect(SRC).toContain("meta?.isLive");
  });

  it("保留快照的历史定位提示，不删除或修改周报内容", () => {
    expect(SRC).toContain("snapshotHint");
    // 组件只新增，不触碰市场情报的 fetch 与渲染
    expect(SRC).toContain('fetch(url)');
    expect(SRC).toContain("<IntelCard");
  });

  it("文案内联映射覆盖 zh/en/ru，其它 locale 回落 en，不动 messages 禁区", () => {
    expect(SRC).toContain("const LIVE_RATE_COPY = {");
    expect(SRC).toContain("  zh:");
    expect(SRC).toContain("  en:");
    expect(SRC).toContain("  ru:");
    expect(SRC).toContain("LIVE_RATE_COPY.en;");
    expect(SRC).not.toContain('useTranslations("exchangeRates")');
  });
});
