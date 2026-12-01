import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * 发布页校验提示锁：只报「当前真正缺的项」，不再一次性罗列全部必填字段。
 *
 * 背景（2026-12-01 老板实测反馈）：
 *   原提示是一句固定文案 ——
 *     「请填写完整信息（品牌、品类、型号、年份、工况/小时数、价格、地区为必填）」
 *   不管用户实际缺几项，都把 8 项全列出来，用户得自己逐项比对表单才知道差什么。
 *   老板原话：「这个红的字，应该是缺什么提示什么就行了，不应该全都列出来。」
 *
 *   改为收集式：动态 push 真正缺失的字段，提示变成「还差 N 项：价格、产地省份」；
 *   只缺一项时是「还差 1 项，请填写价格」。校验条件一条未减，只改提示呈现。
 */

const PAGE = join(
  process.cwd(),
  "src",
  "app",
  "[locale]",
  "seller",
  "products",
  "new",
  "page.tsx"
);

const raw = readFileSync(PAGE, "utf8");

/** 提交校验函数所在片段（从 handleSubmit 起，到 setSubmitting(true) 止） */
const submitCheckBlock = (() => {
  const start = raw.indexOf("const handleSubmit");
  const end = raw.indexOf("setSubmitting(true)", start);
  return start >= 0 && end > start ? raw.slice(start, end) : "";
})();

describe("发布页校验 —— 缺什么提示什么", () => {
  it("不再出现「一次性罗列全部必填项」的固定文案", () => {
    expect(raw).not.toContain("请填写完整信息（品牌");
  });

  it("校验改为收集缺失字段（missing.push）", () => {
    expect(submitCheckBlock).toContain("const missing: string[] = []");
    const pushes = (submitCheckBlock.match(/missing\.push\(/g) || []).length;
    // 图片 / 品牌 / 品类 / 型号 / 年份 / 工况 / 价格 / 产地省份 / 产地国家 = 9 条
    expect(pushes).toBeGreaterThanOrEqual(9);
  });

  it("提示只拼真正缺失的项，且区分单项与多项", () => {
    expect(submitCheckBlock).toContain('missing.join("、")');
    expect(submitCheckBlock).toContain("还差 1 项");
    expect(submitCheckBlock).toContain("missing.length");
  });

  it("原有 9 项必填校验条件一条未减", () => {
    const checks = [
      "imageFiles.length === 0", // 产品图片
      "form.brandId", // 品牌（下拉）
      "form.brandName", // 品牌（自定义）
      "form.categoryId", // 品类（下拉）
      "form.categoryName", // 品类（自定义）
      "form.modelName", // 型号
      "form.year", // 出厂年份
      "form.workingHours", // 工况/小时数
      "form.priceCny", // 价格
      "form.province", // 产地省份
      "form.country", // 产地国家
    ];
    for (const c of checks) {
      expect(submitCheckBlock, `校验条件缺失：${c}`).toContain(c);
    }
  });

  /**
   * 品类曾是「UI 标了 * 但从不校验」的空承诺：
   * 用户不选品类也能提交，落库时 categoryName 被兜底成「其他」，
   * 这类产品在 /products 筛选和 SEO 里等于不存在。2026-12-01 补齐。
   */
  it("品类按 select/custom 双分支校验，与品牌对称", () => {
    const brands = submitCheckBlock.match(
      /brandMode === "select"\s*\?\s*!form\.brandId\s*:\s*!form\.brandName/
    );
    const cats = submitCheckBlock.match(
      /catMode === "select"\s*\?\s*!form\.categoryId\s*:\s*!form\.categoryName/
    );
    expect(brands, "品牌双分支校验丢失").toBeTruthy();
    expect(cats, "品类双分支校验丢失").toBeTruthy();
    expect(submitCheckBlock).toContain('missing.push("品类")');
  });
});

describe("发布指引 —— 第 3 步改为「先传照片，AI 自动识别」", () => {
  const GUIDE = join(
    process.cwd(),
    "src",
    "app",
    "[locale]",
    "seller",
    "guide",
    "page.tsx"
  );
  const guide = readFileSync(GUIDE, "utf8");

  it("第 3 步标题体现「先传照片 + AI 自动识别」", () => {
    expect(guide).toMatch(/title:\s*"先传照片，AI 自动识别"/);
  });

  it("第 3 步描述体现识别后「确认 + 补充」的动作", () => {
    const m = guide.match(/title:\s*"先传照片，AI 自动识别",\s*desc:\s*"([^"]+)"/);
    expect(m, "未找到第 3 步描述").toBeTruthy();
    const desc = m ? m[1] : "";
    expect(desc).toContain("识别");
    expect(desc).toContain("确认");
    expect(desc).toContain("补充");
  });
});
