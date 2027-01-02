/**
 * 平台 WhatsApp 主号 + 备用号口径测试
 *
 * 锁死以下红线，防止回退：
 *   ① 两个号码均为有效 11 位大陆手机号，主号/备用号顺序固定；
 *   ② wa.me 链接只由纯数字真源生成，不含 + 或空格；
 *   ③ 11 语标签齐全、非英文不等于英文值（防漏翻）；
 *   ④ 组件无 "use client"、无登录/会话依赖（游客可见，.cn 构建期安全）；
 *   ⑤ 产品详情平台联系卡、联系我们页、全站页脚三处均已接线。
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  WHATSAPP_CHANNELS,
  WHATSAPP_COPY,
  whatsappUrl,
} from "../../../config/whatsapp-channels";

const ROOT = process.cwd();
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");

describe("平台 WhatsApp 主号 + 备用号", () => {
  it("主号与备用号均为有效 11 位号码且顺序固定", () => {
    expect(WHATSAPP_CHANNELS.map((c) => c.role)).toEqual(["primary", "backup"]);
    for (const ch of WHATSAPP_CHANNELS) {
      const local = ch.display.replace(/^\+86\s*/, "");
      expect(local, `${ch.role} 明文号码非 11 位`).toMatch(/^1\d{10}$/);
      expect(ch.digits).toBe(`86${local}`);
      expect(ch.digits).toMatch(/^86\d{11}$/);
    }
    expect(WHATSAPP_CHANNELS[0].digits).toBe("8615511395016");
    expect(WHATSAPP_CHANNELS[1].digits).toBe("8617731139379");
  });

  it("wa.me 链接由纯数字生成，可选预填文案", () => {
    expect(whatsappUrl("8617731139379")).toBe("https://wa.me/8617731139379");
    expect(whatsappUrl("8617731139379", "Hello")).toBe(
      "https://wa.me/8617731139379?text=Hello"
    );
  });

  it("11 语标签齐全、非空、非英文不等于英文值", () => {
    const required = ["zh", "en", "ru", "ar", "de", "es", "fr", "hi", "pl", "pt", "tr"];
    required.forEach((loc) => expect(Object.keys(WHATSAPP_COPY), `缺语种 ${loc}`).toContain(loc));
    for (const loc of required) {
      const c = WHATSAPP_COPY[loc];
      expect(c.title && c.primary && c.backup && c.hint, `${loc} 有空字段`).toBeTruthy();
      if (loc !== "en") {
        expect(c.title, `${loc} title 漏翻`).not.toBe(WHATSAPP_COPY.en.title);
        expect(c.primary, `${loc} primary 漏翻`).not.toBe(WHATSAPP_COPY.en.primary);
        expect(c.backup, `${loc} backup 漏翻`).not.toBe(WHATSAPP_COPY.en.backup);
      }
    }
  });

  it("组件无登录/会话依赖，游客可见", () => {
    const src = read("src/components/ui/whatsapp-channels.tsx");
    expect(src).not.toMatch(/^["']use client["'];?/m);
    expect(src).not.toMatch(/useAuth|getToken|verifyToken|getServerSession|headers\(/);
  });

  it("网站三触点均已挂载 WhatsAppChannels", () => {
    expect(read("src/components/product/platform-contact-card.tsx")).toContain("WhatsAppChannels");
    expect(read("src/app/[locale]/contact/ContactClient.tsx")).toContain("WhatsAppChannels");
    expect(read("src/components/layout/footer.tsx")).toContain("WhatsAppChannels");
    expect(read("src/components/layout/footer.tsx")).toContain('variant="inline"');
  });

  it(".cn 构建期结构性替换：产物物理零命中 wa.me 与号码", () => {
    const nextConfig = read("next.config.js");
    expect(nextConfig).toContain("NormalModuleReplacementPlugin");
    expect(nextConfig).toContain(
      "src/components/ui/whatsapp-channels.disabled.tsx"
    );
    expect(nextConfig).toContain(
      "src/config/whatsapp-channels.disabled.ts"
    );
    const disabledComponent = read(
      "src/components/ui/whatsapp-channels.disabled.tsx"
    );
    const disabledConfig = read("src/config/whatsapp-channels.disabled.ts");
    expect(disabledComponent).toContain("export function WhatsAppChannels");
    for (const ch of WHATSAPP_CHANNELS) {
      expect(disabledComponent).not.toContain(ch.display);
      expect(disabledComponent).not.toContain(ch.digits);
      expect(disabledConfig).not.toContain(ch.display);
      expect(disabledConfig).not.toContain(ch.digits);
    }
    for (const src of [disabledComponent, disabledConfig]) {
      // 只查代码正文，注释里说明门禁来源时允许提及 wa.me
      const code = src.replace(/\/\*[\s\S]*?\*\//g, "");
      expect(code).not.toContain("wa.me");
    }
  });
});
