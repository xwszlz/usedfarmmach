import { describe, it, expect, vi, afterEach } from "vitest";
import { createHmac } from "crypto";
import { sendSms, formatTimestamp } from "@/lib/sms";

/**
 * 阿里云短信签名的「真实请求体」防回归测试。
 *
 * 背景（2026-12-01 线上事故）：sendSms 的公共参数里漏了 SignatureVersion，
 * 阿里云直接返回 Code=MissingSignatureVersion，导致 .cn 注册/找回/免密登录
 * 全链路「短信发送失败」。而此前的核验方式是手工写脚本调 API（脚本里带了该参数），
 * 于是「脚本能发」被误当成「应用能发」，故障一路带到用户点按钮才暴露。
 *
 * 所以这里不再测「函数返回什么」，而是拦截实际发出的 form-urlencoded body，
 * 断言它具备阿里云要求的最低参数集合，并独立复算签名 —— 少一个参数就红。
 */

const AK = "test-access-key-id";
const SK = "test-access-key-secret";

/** 与源码一致的百分号编码（阿里云口径） */
function pct(v: string): string {
  return encodeURIComponent(v)
    .replace(/\+/g, "%20")
    .replace(/\*/g, "%2A")
    .replace(/%7E/g, "~");
}

/** 装好凭据并劫持 fetch，返回捕获到的请求体 */
function captureRequest() {
  process.env.ALIYUN_SMS_ACCESS_KEY_ID = AK;
  process.env.ALIYUN_SMS_ACCESS_KEY_SECRET = SK;
  process.env.ALIYUN_SMS_SIGN_NAME = "石家庄神雕农机科技";
  process.env.ALIYUN_SMS_TEMPLATE_CODE = "SMS_TEST_CODE";

  const captured: { url: string; body: string } = { url: "", body: "" };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: unknown, init: unknown) => {
      captured.url = String(url);
      captured.body = String((init as { body?: unknown })?.body ?? "");
      return { json: async () => ({ Code: "OK", RequestId: "req-test" }) };
    })
  );
  return captured;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("formatTimestamp：阿里云只接受精确到秒的 UTC 时间", () => {
  it("去掉毫秒并保留 Z 后缀", () => {
    expect(formatTimestamp(new Date("2026-12-01T10:17:45.123Z"))).toBe(
      "2026-12-01T10:17:45Z"
    );
  });

  it("毫秒为 0 时不残留小数点", () => {
    expect(formatTimestamp(new Date("2026-12-01T00:00:00.000Z"))).toBe(
      "2026-12-01T00:00:00Z"
    );
  });

  it("结果符合 yyyy-MM-ddTHH:mm:ssZ 正则", () => {
    expect(formatTimestamp(new Date())).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/
    );
  });
});

describe("sendSms：真实请求体必须带齐阿里云必填公共参数", () => {
  it("包含 SignatureVersion=1.0（本次事故根因）", async () => {
    const captured = captureRequest();
    const result = await sendSms({
      phone: "13800138000",
      templateParams: { code: "123456" },
    });
    expect(result.success).toBe(true);
    expect(captured.body).toContain("SignatureVersion=1.0");
  });

  it("Timestamp 不带毫秒", async () => {
    const captured = captureRequest();
    await sendSms({ phone: "13800138000", templateParams: { code: "123456" } });
    const params = new URLSearchParams(captured.body);
    expect(params.get("Timestamp")).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/
    );
  });

  it("业务参数完整：号码 / 签名 / 模板 / 模板变量", async () => {
    const captured = captureRequest();
    await sendSms({ phone: "13800138000", templateParams: { code: "123456" } });
    const params = new URLSearchParams(captured.body);
    expect(params.get("Action")).toBe("SendSms");
    expect(params.get("Version")).toBe("2017-05-25");
    expect(params.get("AccessKeyId")).toBe(AK);
    expect(params.get("SignatureMethod")).toBe("HMAC-SHA1");
    expect(params.get("PhoneNumbers")).toBe("13800138000");
    expect(params.get("SignName")).toBe("石家庄神雕农机科技");
    expect(params.get("TemplateCode")).toBe("SMS_TEST_CODE");
    expect(params.get("TemplateParam")).toBe('{"code":"123456"}');
    expect(captured.url).toContain("dysmsapi.aliyuncs.com");
  });

  it("签名可被独立复算验证（证明签名算法本身没错）", async () => {
    const captured = captureRequest();
    await sendSms({ phone: "13800138000", templateParams: { code: "123456" } });

    const params = Object.fromEntries(new URLSearchParams(captured.body));
    const signature = params.Signature;
    expect(signature).toBeTruthy();
    delete params.Signature;

    const canonical = Object.keys(params)
      .sort()
      .map((k) => `${pct(k)}=${pct(params[k])}`)
      .join("&");
    const stringToSign = `POST&${pct("/")}&${pct(canonical)}`;
    const expected = createHmac("sha1", `${SK}&`)
      .update(stringToSign, "utf8")
      .digest("base64");

    expect(signature).toBe(expected);
  });

  it("阿里云返回非 OK 时降级为 success=false 并带上错误码", async () => {
    process.env.ALIYUN_SMS_ACCESS_KEY_ID = AK;
    process.env.ALIYUN_SMS_ACCESS_KEY_SECRET = SK;
    process.env.ALIYUN_SMS_SIGN_NAME = "石家庄神雕农机科技";
    process.env.ALIYUN_SMS_TEMPLATE_CODE = "SMS_TEST_CODE";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        json: async () => ({
          Code: "isv.AMOUNT_NOT_ENOUGH",
          Message: "account balance insufficient",
          RequestId: "req-x",
        }),
      }))
    );
    const result = await sendSms({
      phone: "13800138000",
      templateParams: { code: "123456" },
    });
    expect(result.success).toBe(false);
    expect(result.error).toContain("isv.AMOUNT_NOT_ENOUGH");
  });
});
