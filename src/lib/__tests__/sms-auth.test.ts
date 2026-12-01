import { describe, it, expect } from "vitest";
import { normalizePhone, maskPhone } from "@/lib/phone";
import {
  CN_PROVINCES,
  COUNTRIES,
  isValidProvince,
  isValidCountry,
  findCountry,
  getProvinceOptions,
  getCountryOptions,
} from "@/config/regions";
import { signSmsTicket, verifySmsTicket } from "@/lib/sms-ticket";

// sms-ticket 在函数内读 process.env.JWT_SECRET，import 提升不影响这里的赋值
process.env.JWT_SECRET = "unit-test-secret";

describe("normalizePhone：前端各种写法都能归一", () => {
  it("裸 11 位", () => {
    expect(normalizePhone("13800138000")).toBe("13800138000");
  });

  it("带 +86 与空格", () => {
    expect(normalizePhone("+86 138 0013 8000")).toBe("13800138000");
  });

  it("带 0086 前缀", () => {
    expect(normalizePhone("008613800138000")).toBe("13800138000");
  });

  it("带 86- 前缀", () => {
    expect(normalizePhone("86-13800138000")).toBe("13800138000");
  });

  it("拒绝对空值 / 非字符串", () => {
    expect(normalizePhone(null)).toBeNull();
    expect(normalizePhone(undefined)).toBeNull();
    expect(normalizePhone(13800138000)).toBeNull();
    expect(normalizePhone("")).toBeNull();
  });

  it("拒绝位数不对 / 号段不对", () => {
    expect(normalizePhone("1380013800")).toBeNull(); // 10 位
    expect(normalizePhone("138001380000")).toBeNull(); // 12 位
    expect(normalizePhone("12800138000")).toBeNull(); // 第二位 2 不合法
    expect(normalizePhone("23800138000")).toBeNull(); // 不以 1 开头
    expect(normalizePhone("11111111111")).toBeNull(); // 第二位 1 不合法
  });
});

describe("maskPhone：脱敏不漏位", () => {
  it("11 位号码保留前 3 后 4", () => {
    expect(maskPhone("13800138000")).toBe("138****8000");
  });

  it("长度异常时原样返回（不抛错）", () => {
    expect(maskPhone("abc")).toBe("abc");
  });
});

describe("地区配置：省份与国家两套清单", () => {
  it("省份恰好 34 个（23省+5自治区+4直辖市+2特别行政区）", () => {
    expect(CN_PROVINCES).toHaveLength(34);
  });

  it("省份代码唯一", () => {
    const codes = CN_PROVINCES.map((p) => p.value);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("山西 SX 与陕西 SN 必须是两个不同代码（补贴口径不同）", () => {
    expect(isValidProvince("SX")).toBe(true);
    expect(isValidProvince("SN")).toBe(true);
    expect(CN_PROVINCES.find((p) => p.value === "SX")?.labelZh).toBe("山西");
    expect(CN_PROVINCES.find((p) => p.value === "SN")?.labelZh).toBe("陕西");
  });

  it("台湾/香港/澳门作为中国省级行政区在册", () => {
    expect(CN_PROVINCES.find((p) => p.value === "TW")?.labelZh).toBe("台湾");
    expect(CN_PROVINCES.find((p) => p.value === "HK")?.labelZh).toBe("香港");
    expect(CN_PROVINCES.find((p) => p.value === "MO")?.labelZh).toBe("澳门");
  });

  it("国家代码唯一", () => {
    const codes = COUNTRIES.map((c) => c.value);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("六大区域代表国家齐全", () => {
    const required = [
      "RU", "KZ", // 俄语区及中亚
      "PL", "RO", // 中东欧与巴尔干
      "BR", "AR", // 南美
      "SA", "AE", "TR", // 中东
      "ZA", "NG", "EG", // 非洲
      "VN", "TH", "ID", // 东南亚
    ];
    for (const code of required) {
      expect(isValidCountry(code), `${code} 应存在`).toBe(true);
    }
  });

  it("除 Other 外每个国家都有国际区号", () => {
    for (const c of COUNTRIES) {
      if (c.value === "OTHER") continue;
      expect(c.dialCode, `${c.value} 缺区号`).toBeTruthy();
    }
  });

  it("中国的区号是 86", () => {
    expect(findCountry("CN")?.dialCode).toBe("86");
  });

  it("城市/国家展示名按 locale 切换，非 zh 回落英文", () => {
    const zhList = getProvinceOptions("zh");
    const enList = getProvinceOptions("en");
    expect(zhList.find((o) => o.value === "HE")?.label).toBe("河北");
    expect(enList.find((o) => o.value === "HE")?.label).toBe("Hebei");

    // .com 站的 ru 用户看到英文国家名（语言策略见 regions.ts 文件头）
    const ruList = getCountryOptions("ru");
    expect(ruList.find((o) => o.value === "RU")?.label).toBe("Russia");
  });

  it("非法代码一律拒绝（防客户端伪造落库）", () => {
    expect(isValidProvince("XX")).toBe(false);
    expect(isValidProvince("")).toBe(false);
    expect(isValidCountry("ZZ")).toBe(false);
  });
});

describe("短信票据：短时凭证不可越权复用", () => {
  it("签发后能验回同一手机号与场景", () => {
    const tk = signSmsTicket("13800138000", "reset");
    const payload = verifySmsTicket(tk, "reset");
    expect(payload?.phone).toBe("13800138000");
    expect(payload?.scene).toBe("reset");
    expect(payload?.purpose).toBe("sms_ticket");
  });

  it("场景不匹配拒绝（找回密码的票不能拿去登录）", () => {
    const tk = signSmsTicket("13800138000", "reset");
    expect(verifySmsTicket(tk, "login")).toBeNull();
  });

  it("篡改的票据拒绝", () => {
    const tk = signSmsTicket("13800138000", "login");
    expect(verifySmsTicket(`${tk}x`, "login")).toBeNull();
    expect(verifySmsTicket("not-a-jwt", "login")).toBeNull();
  });

  it("非字符串输入拒绝", () => {
    expect(verifySmsTicket(null, "login")).toBeNull();
    expect(verifySmsTicket(undefined, "login")).toBeNull();
    expect(verifySmsTicket("", "login")).toBeNull();
  });
});
