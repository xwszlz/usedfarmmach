/**
 * 产品 meta description（src/lib/product-meta.ts）回归测试。
 *
 * 钉四件事（2026-12-06 回填 8 语描述后新增）：
 * 1. DB 有合格描述 → 用它，不再用写死的模板话术；
 * 2. DB 描述超过 ~160 字符 → 在句子/词边界智能截断，不硬切单词；
 * 3. 空 / 过短 / 英文字段塞中文的脏数据 → 回退模板；
 * 4. 中文按 Unicode 码点计长，CJK 不吃亏，且不在词中间切开。
 */
import { describe, it, expect } from "vitest";
import {
  buildProductMetaDescription,
  cleanDbDescription,
  type ProductDescriptions,
} from "@/lib/product-meta";

const FALLBACK = "Template fallback text with AI valuation and arbitrage analysis.";

function cpLen(s: string) {
  return [...s].length;
}

describe("cleanDbDescription", () => {
  it("折叠换行与多余空白，去 markdown 星号", () => {
    expect(cleanDbDescription("  CLAAS **850** is\r\na  2014  harvester.\n")).toBe(
      "CLAAS 850 is a 2014 harvester."
    );
  });

  it("空值统一返回空串", () => {
    expect(cleanDbDescription(null)).toBe("");
    expect(cleanDbDescription(undefined)).toBe("");
    expect(cleanDbDescription("   ")).toBe("");
  });
});

describe("buildProductMetaDescription — DB 优先", () => {
  it("取当前语种的 DB 描述，而不是兜底模板", () => {
    const db: ProductDescriptions = {
      en: "CLAAS 850 is a 2014 used forage harvester in good condition. Engine power is 422 hp.",
      ru: "CLAAS 850 — подержанный кормоуборочный комбайн 2014 года.",
    };
    expect(buildProductMetaDescription(db, "en", FALLBACK)).toContain("forage harvester");
    expect(buildProductMetaDescription(db, "ru", FALLBACK)).toContain("кормоуборочный");
  });

  it("描述短于上限时原样返回（清洗后）", () => {
    const s = "CLAAS 850 is a 2014 used forage harvester in good condition.";
    expect(buildProductMetaDescription({ en: s }, "en", FALLBACK)).toBe(s);
  });

  it("8 语字段各取各的，不串语种", () => {
    const db: ProductDescriptions = {
      zh: "克拉斯 QUADRANT 3300 RC是一台2015年生产的二手打捆机，成色良好。",
      fr: "CLAAS 850 est une ensileuse d'occasion de 2014 en bon état.",
      hi: "CLAAS 850 एक 2014 का प्रयुक्त फोरेज हार्वेस्टर है।",
    };
    expect(cpLen(buildProductMetaDescription(db, "zh", FALLBACK))).toBeGreaterThan(20);
    expect(buildProductMetaDescription(db, "fr", FALLBACK)).toContain("ensileuse");
    expect(buildProductMetaDescription(db, "hi", FALLBACK)).toContain("हार्वेस्टर");
  });
});

describe("buildProductMetaDescription — 智能截断", () => {
  it("超长英文在句末截断，不硬切单词", () => {
    const long =
      "CLAAS 850 is a 2014 used forage harvester in good condition. " +
      "Engine power is 422 hp. It features an ORBIS 600 header and ARMOUR tires. " +
      "Photos show the actual machine; on-site or video inspection available. " +
      "Trade is available via Qingdao port with full logistics support.";
    const out = buildProductMetaDescription({ en: long }, "en", FALLBACK);
    expect(cpLen(out)).toBeLessThanOrEqual(160);
    expect(out.endsWith(".")).toBe(true); // 句末，不是半个词
    expect(out).toContain("CLAAS 850");
  });

  it("无句末标点时在词边界截断并补省略号", () => {
    const long = "Used " + "tractor ".repeat(40); // 320+ 字符，无句末标点
    const out = buildProductMetaDescription({ en: long }, "en", FALLBACK);
    expect(cpLen(out)).toBeLessThanOrEqual(160);
    expect(out.endsWith("…")).toBe(true);
    expect(out.endsWith("tract…")).toBe(false); // 没有切开单词
  });

  it("中文按码点计长（160 中文字符不被误判为 320）", () => {
    const s = "二手打捆机成色良好，发动机功率强劲。".repeat(12); // 约 216 字符
    const out = buildProductMetaDescription({ zh: s }, "zh", FALLBACK);
    expect(cpLen(out)).toBeLessThanOrEqual(160);
    expect(out).toContain("二手打捆机");
  });

  it("自定义 maxChars 生效", () => {
    const s = "CLAAS 850 is a 2014 used forage harvester in good condition. " + "x".repeat(300);
    expect(cpLen(buildProductMetaDescription({ en: s }, "en", FALLBACK, 80))).toBeLessThanOrEqual(80);
  });
});

describe("buildProductMetaDescription — 脏数据兜底", () => {
  it("空描述回退模板", () => {
    expect(buildProductMetaDescription({ en: null }, "en", FALLBACK)).toBe(FALLBACK);
    expect(buildProductMetaDescription({ en: "   " }, "en", FALLBACK)).toBe(FALLBACK);
  });

  it("过短描述（历史脏数据如'配克拉斯'）回退模板", () => {
    expect(buildProductMetaDescription({ en: "配克拉斯" }, "en", FALLBACK)).toBe(FALLBACK);
    expect(buildProductMetaDescription({ hi: "全新 国四" }, "hi", FALLBACK)).toBe(FALLBACK);
  });

  it("英文字段塞中文（CJK 占比 > 50%）回退模板", () => {
    expect(buildProductMetaDescription({ en: "全新国四四驱200马力重型拖拉机整机质量良好可现场看车".repeat(2) }, "en", FALLBACK)).toBe(FALLBACK);
  });

  it("品牌名含中文但主体是英文时正常保留（不误伤）", () => {
    const s = "金轮 4008 is a 2024 used forage harvester in excellent condition with low working hours.";
    expect(buildProductMetaDescription({ en: s }, "en", FALLBACK)).toBe(s);
  });

  it("未知语种回退模板", () => {
    expect(buildProductMetaDescription({ en: "some long enough english description here" }, "xx", FALLBACK)).toBe(FALLBACK);
  });
});
