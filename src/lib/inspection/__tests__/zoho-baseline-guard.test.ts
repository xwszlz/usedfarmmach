import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Zoho 域名进入 .cn 产物域名基线的「配套约束」防回归（2026-12-02）。
 *
 * 背景：#461 引入 F-06 国际检验后，.cn 部署在 build-verify 的
 * 「外部域名清点」步骤被阻断（基线外新增 forms.zohopublic.eu）。
 * 解锁方式是把它加入 scripts/domain-baseline.txt —— 但基线是「已复核现状」
 * 而非豁免名单，所以必须同时锁定「该域名在 .cn 运行时不可用」这个前提。
 * 一旦将来有人删掉站点守卫，本测试必须红，提示基线不再成立。
 */
const ROOT = process.cwd();
const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");

describe("Zoho 域名进 .cn 基线的配套前提", () => {
  it("域名确已在基线内，否则 .cn 部署仍会被 build-verify 阻断", () => {
    const baseline = read("scripts/domain-baseline.txt");
    const lines = baseline.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
    expect(lines).toContain("forms.zohopublic.eu");
  });

  it("Zoho URL 生成器仍有 .cn / 非 .com 双守卫，基线才成立", () => {
    const src = read("src/lib/inspection/zoho-url.ts");
    expect(src).toContain('if (isCnSite() || !isComSite())');
    expect(src).toContain("throw new ZohoPrefillNotAllowedError()");
  });

  it("产品详情页调用点仍按 isComSite() 守卫，.cn 不渲染送检入口", () => {
    const page = read("src/app/[locale]/products/[id]/page.tsx");
    expect(page).toContain("isComSite()");
    expect(page).toContain("buildZohoInspectionUrl(");
    // 守卫必须包住调用：从 isComSite() 到调用点的距离应远小于整文件
    const guardPos = page.indexOf("{isComSite()");
    const callPos = page.indexOf("buildZohoInspectionUrl({", guardPos);
    expect(guardPos).toBeGreaterThan(-1);
    expect(callPos).toBeGreaterThan(guardPos);
    expect(callPos - guardPos).toBeLessThan(800);
  });

  it("域名只允许出现在基线这一处合规声明，不得进禁用域名清单", () => {
    const verify = read("scripts/build-verify.sh");
    // 禁用域名是「出网红线」，Zoho 只是 .com 表单，不能混进禁用清单被误伤
    const forbiddenBlock = verify.slice(
      verify.indexOf("FORBIDDEN_DOMAINS"),
      verify.indexOf("RESIDUAL_ALLOW")
    );
    expect(forbiddenBlock).not.toContain("zohopublic");
  });
});
