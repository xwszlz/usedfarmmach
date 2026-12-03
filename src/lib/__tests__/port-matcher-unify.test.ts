import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { getPortEnglish, matchPortByLocation } from "@/lib/port-matcher";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const readSource = (rel: string): string => readFileSync(resolve(repoRoot, rel), "utf8");

const PUBLISH_PAGE = "src/app/[locale]/seller/products/new/page.tsx";

function publishPagePortOptions(): string[] {
  const source = readSource(PUBLISH_PAGE);
  const selectBlock = source.match(/发货港口<\/label>[\s\S]*?<\/select>/)?.[0] ?? "";
  expect(selectBlock).not.toBe("");
  return Array.from(selectBlock.matchAll(/<option value="([^"]+)"/g), (m) => m[1]);
}

describe("port matcher unify", () => {
  it("recommends the nearest port using publish-page option values", () => {
    expect(matchPortByLocation("河北石家庄")).toBe("天津港");
    expect(matchPortByLocation("山东潍坊")).toBe("青岛港");
    expect(matchPortByLocation("江苏南京")).toBe("上海港");
    expect(matchPortByLocation("")).toBe("天津港");
  });

  it("never returns a value outside the publish-page select options", () => {
    const options = publishPagePortOptions();
    expect(options).toContain("天津港");
    for (const location of [
      "河北石家庄",
      "山东潍坊",
      "江苏南京",
      "",
      "浙江宁波",
      "新疆霍尔果斯",
      "福建厦门",
      "未知地区",
    ]) {
      expect(options, `location=${location}`).toContain(matchPortByLocation(location));
    }
  });

  it("getPortEnglish accepts both bare and 港-suffixed port names", () => {
    expect(getPortEnglish("天津港")).toBe("Tianjin");
    expect(getPortEnglish("天津")).toBe("Tianjin");
    expect(getPortEnglish("青岛港")).toBe("Qingdao");
    expect(getPortEnglish("连云港")).toBe("Lianyungang");
  });

  it("publish page default and internal API fallback agree with the options", () => {
    expect(readSource(PUBLISH_PAGE)).toMatch(/tradePort:\s*"天津港"/);
    expect(readSource("src/app/api/internal/products/route.ts")).toContain(
      "matchPortByLocation(location) : '天津港'"
    );
  });
});
