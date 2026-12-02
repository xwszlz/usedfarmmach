import { describe, it, expect } from "vitest";
import { ALL_LOCALES, isRtlLocale } from "@/config/locales";

describe("isRtlLocale (V1.0 RTL 核心页)", () => {
  it("ar / fa / he 均为 RTL", () => {
    expect(isRtlLocale("ar")).toBe(true);
    expect(isRtlLocale("fa")).toBe(true);
    expect(isRtlLocale("he")).toBe(true);
  });

  it("其余受支持语种均为 LTR", () => {
    for (const locale of ALL_LOCALES) {
      if (locale === "ar" || locale === "fa" || locale === "he") continue;
      expect(isRtlLocale(locale)).toBe(false);
    }
  });

  it("大小写与未支持语种不误判", () => {
    expect(isRtlLocale("AR")).toBe(false);
    expect(isRtlLocale("")).toBe(false);
  });
});
