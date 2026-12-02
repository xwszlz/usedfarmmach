import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildLocationText, isCountryNameLocation } from "@/lib/location-parser";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const readSource = (rel: string): string => readFileSync(resolve(repoRoot, rel), "utf8");

const COUNTRY_CODES = ["DE", "JP", "NO", "FR", "US", "BE"];
const COUNTRY_NAMES = ["德国", "日本", "挪威", "法国", "美国", "比利时"];

describe("location country pollution guard", () => {
  it("international input without province/city never yields a country name", () => {
    for (const code of COUNTRY_CODES) {
      const text = buildLocationText(code, null, null);
      expect(text).toBe("");
      expect(isCountryNameLocation(text)).toBe(false);
    }
    for (const name of COUNTRY_NAMES) {
      expect(isCountryNameLocation(` ${name} `)).toBe(true);
    }
    expect(isCountryNameLocation("河北石家庄")).toBe(false);
    expect(isCountryNameLocation("山东德国机械")).toBe(false);
    expect(buildLocationText("DE", "山东", "潍坊")).toBe("山东潍坊");
  });

  it("recognize fieldMap splits 产地/产地位置 from location", () => {
    const source = readSource("src/app/api/agents/seller-helper/recognize/route.ts");
    expect(source).toMatch(/"产地":\s*"originCountry"/);
    expect(source).toMatch(/"产地位置":\s*"originCountry"/);
    expect(source).toMatch(/"位置":\s*"location"/);
    expect(source).toMatch(/"所在地":\s*"location"/);
    expect(source).not.toMatch(/"产地":\s*"location"/);
    expect(source).not.toMatch(/"产地位置":\s*"location"/);
    expect(source).toContain("国家名只填 originCountry；location 只填发布者/库存所在地（省市），无省市则留空。");
  });

  it("products route rejects country-name-only location", () => {
    const source = readSource("src/app/api/seller/products/route.ts");
    expect(source).toMatch(/isCountryNameLocation\(finalLocation\)/);
    expect(source).toContain("所在地必须为省市，原产国请填写在产地字段");
  });

  it("import script no longer uses country as location fallback", () => {
    const source = readSource("scripts/import-seller-scout.ts");
    expect(source).toMatch(/location:\s*l\.item\.location \|\| ""/);
    expect(source).not.toContain("l.item.country");
  });
});
