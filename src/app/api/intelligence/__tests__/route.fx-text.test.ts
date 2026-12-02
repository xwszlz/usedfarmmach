/**
 * 市场情报折叠态 text 字段的汇率占位符回归锁。
 *
 * 背景：周报三语 detailedContent 与 text 都会写 {{EUR/CNY}} 等占位符；
 * 若只替换 detailedContent，折叠态会把占位符原样漏给前端。
 * 本文件同时锁住运行时行为（GET 真跑）与源码形态（needsFx / text 两处）。
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const state = vi.hoisted(() => ({
  items: [] as any[],
  ratesCalls: 0,
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    marketIntel: {
      findMany: async () => state.items,
      aggregate: async () => ({ _max: { date: new Date("2026-12-01T00:00:00.000Z") } }),
    },
  },
}));

vi.mock("@/lib/services/exchange-rate-service", () => ({
  exchangeRateService: {
    getAllRates: async () => {
      state.ratesCalls += 1;
      return {
        rates: { EUR: 1 / 7.91, USD: 1 / 7.25, GBP: 1 / 9.2, RUB: (1 / 7.91) * 90 },
        dataAt: "2026-12-01T00:00:00.000Z",
      };
    },
  },
}));

import { GET } from "@/app/api/intelligence/route";

function makeReq(locale: string) {
  return new NextRequest(
    `https://usedfarmmach.cn/api/intelligence?date=2026-12-01&locale=${locale}`
  );
}

const baseItem = {
  id: "intel-1",
  icon: "📰",
  url: null,
  dataSummary: null,
  actionTips: null,
  sortOrder: 1,
  region: "全球",
  regionEn: "Global",
  regionRu: "Глобально",
  tags: "[]",
  tagsEn: "[]",
  tagsRu: "[]",
  // 展开态正文故意不带占位符，逼迫 needsFx 只靠 text 三语触发取汇率
  detailedContent: "展开态正文，无汇率占位符",
  detailedContentEn: "Expanded body, no FX placeholder",
  detailedContentRu: "Развёрнутый текст без плейсхолдера",
};

beforeEach(() => {
  state.items = [];
  state.ratesCalls = 0;
});

describe("市场情报折叠态 text 的 FX 占位符替换", () => {
  it.each([
    ["zh", "本周欧元约 {{EUR/CNY}}", "本周欧元约 7.91"],
    ["en", "USD ~ {{USD/CNY}}", "USD ~ 7.25"],
    ["ru", "GBP ~ {{GBP/CNY}}", "GBP ~ 9.20"],
  ])("%s 的 text 占位符被实时汇率替换，且触发了汇率获取", async (locale, raw, expected) => {
    state.items = [{ ...baseItem, text: raw, textEn: raw, textRu: raw }];

    const res = await GET(makeReq(locale));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data[0].text).toBe(expected);
    expect(state.ratesCalls).toBeGreaterThan(0);
  });

  it("源码断言：needsFx 覆盖 text 三语，text 返回走 resolveIntelFxPlaceholders", () => {
    const source = readFileSync(
      join(process.cwd(), "src/app/api/intelligence/route.ts"),
      "utf8"
    );

    const needsFxBlock = source.match(/const needsFx = items\.some\([\s\S]*?\n    \);/)?.[0] ?? "";
    expect(needsFxBlock).toContain("item.text");
    expect(needsFxBlock).toContain("item.textEn");
    expect(needsFxBlock).toContain("item.textRu");

    expect(source).toMatch(
      /text:\s*fx\s*\?\s*resolveIntelFxPlaceholders\(\s*getField\(item,\s*"text",\s*item\.textEn,\s*item\.textRu\)[\s\S]*?\)\s*:\s*getField\(item,\s*"text",\s*item\.textEn,\s*item\.textRu\)/
    );
  });
});
