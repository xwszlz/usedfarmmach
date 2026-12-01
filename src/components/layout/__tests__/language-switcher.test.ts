import { describe, it, expect } from "vitest";
import { getSwitcherLanguages } from "../language-switcher";

describe("LanguageSwitcher —— 下拉语种必须按站点收敛", () => {
  it(".cn 只显示 zh/en 两语，绝不外露其他 6 语", () => {
    const codes = getSwitcherLanguages("cn").map((l) => l.code);
    expect(codes).toEqual(["zh", "en"]);
    for (const forbidden of ["ru", "es", "pt", "ar", "fr", "hi"]) {
      expect(codes).not.toContain(forbidden);
    }
  });

  it(".com 显示 8 个有真实字典的语种", () => {
    const codes = getSwitcherLanguages("com").map((l) => l.code);
    expect(codes).toEqual(["zh", "en", "ru", "es", "pt", "fr", "ar", "hi"]);
  });

  it("每个可点语种都有 display label 与国旗", () => {
    for (const site of ["cn", "com"] as const) {
      for (const lang of getSwitcherLanguages(site)) {
        expect(lang.label).toBeTruthy();
        expect(lang.flag).toBeTruthy();
      }
    }
  });
});
