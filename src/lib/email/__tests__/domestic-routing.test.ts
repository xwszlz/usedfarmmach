/**
 * A2 · 域名分流发信单元测试（2026-12-09）
 *
 * 钉三条不变量：
 *   1. 国内主流邮箱域名命中境内通道；海外域名不命中（零影响）
 *   2. 凭证缺失一律 console（fail-closed），绝不悄悄回退 Resend
 *   3. provider.name 真实反映所用通道（日志可查证）
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  isDomesticEmail,
  hasDomesticSmtpCredentials,
  createDomesticProvider,
  DOMESTIC_EMAIL_DOMAINS,
} from "@/lib/email/domestic-routing";

const KEYS = ["DOMESTIC_SMTP_USER", "DOMESTIC_SMTP_PASS", "DOMESTIC_SMTP_FROM"] as const;
const saved: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const k of KEYS) saved[k] = process.env[k];
});
afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

describe("isDomesticEmail · 域名判定", () => {
  it("国内主流邮箱全部命中", () => {
    for (const d of DOMESTIC_EMAIL_DOMAINS) {
      expect(isDomesticEmail(`test@${d}`), d).toBe(true);
    }
  });

  it("本次当事人 163 邮箱命中", () => {
    expect(isDomesticEmail("18833162666@163.com")).toBe(true);
  });

  it("子域同样命中", () => {
    expect(isDomesticEmail("a@mail.163.com")).toBe(true);
  });

  it("海外邮箱不命中（Resend 保持零影响）", () => {
    for (const e of [
      "jiusei0319@gmail.com",
      "a@yahoo.com",
      "a@outlook.com",
      "a@mail.ru",
      "a@usedfarmmach.com",
    ]) {
      expect(isDomesticEmail(e), e).toBe(false);
    }
  });

  it("大小写 / 显示名格式归一化", () => {
    expect(isDomesticEmail("User@163.COM")).toBe(true);
    expect(isDomesticEmail('"张三" <a@qq.com>')).toBe(true);
  });

  it("空值 / 非法邮箱不命中", () => {
    expect(isDomesticEmail("")).toBe(false);
    expect(isDomesticEmail(null)).toBe(false);
    expect(isDomesticEmail("not-an-email")).toBe(false);
    expect(isDomesticEmail("a@localhost")).toBe(false);
  });
});

describe("hasDomesticSmtpCredentials · 凭证守卫", () => {
  it("三要素齐全才返回 true", () => {
    delete process.env.DOMESTIC_SMTP_USER;
    delete process.env.DOMESTIC_SMTP_PASS;
    delete process.env.DOMESTIC_SMTP_FROM;
    expect(hasDomesticSmtpCredentials()).toBe(false);

    process.env.DOMESTIC_SMTP_USER = "support@shendiaotech.cn";
    expect(hasDomesticSmtpCredentials()).toBe(false); // 缺 pass
    process.env.DOMESTIC_SMTP_PASS = "client-secret";
    expect(hasDomesticSmtpCredentials()).toBe(false); // 缺 from
    process.env.DOMESTIC_SMTP_FROM = "support@shendiaotech.cn";
    expect(hasDomesticSmtpCredentials()).toBe(true);
  });
});

describe("createDomesticProvider · fail-closed", () => {
  it("凭证缺失 → console provider，绝不回退 Resend", () => {
    delete process.env.DOMESTIC_SMTP_USER;
    delete process.env.DOMESTIC_SMTP_PASS;
    expect(createDomesticProvider().name).toBe("console");
  });

  it("凭证齐全 → tencent_ses provider", () => {
    process.env.DOMESTIC_SMTP_USER = "support@shendiaotech.cn";
    process.env.DOMESTIC_SMTP_PASS = "client-secret";
    process.env.DOMESTIC_SMTP_FROM = "support@shendiaotech.cn";
    expect(createDomesticProvider().name).toBe("tencent_ses");
  });
});
