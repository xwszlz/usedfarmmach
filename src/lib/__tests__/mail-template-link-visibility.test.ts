/**
 * 邮件模板 · 裸链接可见性防回归
 *
 * 背景：重置密码/验证邮箱邮件曾把带 JWT 的完整 URL 以纯文本铺在正文里
 * （`word-break:break-all` 的灰色段落）。token 长度 200+，用户看到的就是
 * 一团乱码，既看不懂也复制不全。现改为：HTML 版本只保留可点击文字，
 * 链接仅存在于 href 属性中；纯文本降级版本（text）仍保留完整链接。
 *
 * 本测试锁定该契约，防止裸链接被改回去。
 */
import { describe, it, expect } from "vitest";
import { renderResetPassword, renderVerifyEmail } from "@/lib/email/templates";

const TOKEN = "SECRET_TOKEN_MARKER_9f3a1c";
const LINK = `https://usedfarmmach.cn/zh/auth/reset-password?token=${TOKEN}`;

/** 去掉所有 href="..." 属性后，正文不应再出现任何裸 URL 文本 */
function visibleText(html: string): string {
  return html.replace(/\shref="[^"]*"/g, "");
}

describe("邮件模板不暴露裸链接", () => {
  it("密码重置邮件：HTML 版 token 只出现在 href 内，正文无裸链接", () => {
    const { html, text } = renderResetPassword({
      link: LINK,
      locale: "zh",
      expiresMin: 30,
    });

    // 链接本身必须还在（否则用户无法完成重置）
    expect(html).toContain(`href="${LINK}"`);
    expect(html).toContain("点此打开页面");

    // 去掉 href 后，token 与域名都不应作为可见文本出现
    const visible = visibleText(html);
    expect(visible).not.toContain(TOKEN);
    expect(visible).not.toContain("https://");
    expect(visible).not.toContain("word-break:break-all");

    // 纯文本降级版本仍需保留完整链接，供老客户端手工复制
    expect(text).toContain(LINK);
  });

  it("邮箱验证邮件：HTML 版同样不暴露裸链接", () => {
    const { html, text } = renderVerifyEmail({
      link: LINK,
      locale: "zh",
      expiresMin: 1440,
    });

    expect(html).toContain(`href="${LINK}"`);
    const visible = visibleText(html);
    expect(visible).not.toContain(TOKEN);
    expect(visible).not.toContain("https://");
    expect(text).toContain(LINK);
  });

  it("英文版本兜底文案为英文", () => {
    const { html } = renderResetPassword({
      link: LINK,
      locale: "en",
      expiresMin: 30,
    });
    expect(html).toContain("Open the page");
    expect(visibleText(html)).not.toContain(TOKEN);
  });

  it("按钮仍是可点击的绝对链接（不受本次改动影响）", () => {
    const { html } = renderResetPassword({ link: LINK, locale: "zh", expiresMin: 30 });
    expect(html).toContain(`<a href="${LINK}"`);
  });
});
