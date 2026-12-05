import { describe, expect, it } from "vitest";

import { generateProductJsonLd } from "../jsonld";

const base = {
  id: "cmpzm1pb7001wyllpgk6kucvy",
  name: "CLAAS 695",
  brand: "CLAAS",
  category: "forage harvester",
  year: 2018,
  description: "Well-maintained CLAAS 695 forage harvester.",
  priceCny: 880000,
  condition: "good",
  location: "",
  imageUrl: "https://usedfarmmach-oss.oss-cn-beijing.aliyuncs.com/products/x/cover.jpg",
  locale: "en",
};

describe("generateProductJsonLd — SEO/GEO 结构化数据回归", () => {
  it("只输出一个 offers，且必备字段齐全", () => {
    const ld = generateProductJsonLd(base) as any;
    expect(Array.isArray(ld.offers)).toBe(false);
    expect(ld.offers["@type"]).toBe("Offer");
    expect(ld.offers.price).toBe(base.priceCny);
    expect(ld.offers.priceCurrency).toBe("CNY");
    expect(ld.offers.seller).toBeTruthy();
    expect(ld.offers.availability).toBe("https://schema.org/InStock");
  });

  it("有 location 时仍只有一个 offers，且 availableAtOrFrom 并入同一个对象", () => {
    const ld = generateProductJsonLd({ ...base, location: "石家庄" }) as any;
    expect(Array.isArray(ld.offers)).toBe(false);
    expect(ld.offers.availableAtOrFrom?.address?.addressLocality).toBe("石家庄");
    // 不能被 location 覆盖掉 seller/price
    expect(ld.offers.seller).toBeTruthy();
    expect(ld.offers.price).toBe(base.priceCny);
  });

  it("所有成色都输出标准 itemCondition URL（good/excellent/fair/poor）", () => {
    for (const c of ["good", "excellent", "fair", "poor", "良", "优"]) {
      const ld = generateProductJsonLd({ ...base, condition: c }) as any;
      expect(ld.itemCondition).toBe("https://schema.org/UsedCondition");
      expect(ld.offers.itemCondition).toBe("https://schema.org/UsedCondition");
    }
  });

  it("细分品相写入 additionalProperty，itemCondition 保持标准枚举", () => {
    const ld = generateProductJsonLd({ ...base, condition: "excellent" }) as any;
    const props = Array.isArray(ld.additionalProperty)
      ? ld.additionalProperty
      : [ld.additionalProperty];
    expect(props.some((p: any) => p.name === "Condition Grade" && p.value === "Excellent")).toBe(true);
  });

  it("SKU 为可读的 品牌-型号-年份-短ID，不再是内部 CUID", () => {
    const ld = generateProductJsonLd(base) as any;
    expect(ld.sku).not.toBe(base.id);
    expect(ld.sku).toContain("CLAAS");
    expect(ld.sku).toContain("695");
    expect(ld.sku).toContain("2018");
    expect(ld.sku.endsWith(base.id.slice(-6).toUpperCase())).toBe(true);
  });

  it("保留工作时长属性，与品相共存不互相覆盖", () => {
    const ld = generateProductJsonLd({ ...base, workingHours: 1200, condition: "good" }) as any;
    const props = Array.isArray(ld.additionalProperty)
      ? ld.additionalProperty
      : [ld.additionalProperty];
    expect(props.some((p: any) => p.name === "Working Hours" && p.value === 1200)).toBe(true);
    expect(props.some((p: any) => p.name === "Condition Grade")).toBe(true);
  });
});
