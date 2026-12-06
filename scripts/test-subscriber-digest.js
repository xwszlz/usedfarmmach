/* 订阅周报纯函数断言（无需 DB / 网络）
 * 运行：cd _wt-subscriber-digest && bash D:/神雕农机/scripts/node.sh scripts/test-subscriber-digest.js
 */
const fs = require("fs");
const path = require("path");
const Module = require("module");
const assert = require("assert");
const ts = require("typescript");

process.env.SUBSCRIBER_UNSUBSCRIBE_SECRET = "test-secret-hex-0123456789abcdef";

// mock 掉 DB 与汇率服务（纯函数测试不连库）
const origRequire = Module.prototype.require;
Module.prototype.require = function (id) {
  if (id === "@/lib/db") return { prisma: {} };
  if (id === "@/lib/services/exchange-rate-service")
    return { exchangeRateService: { getAllRates: async () => ({ rates: {}, dataAt: "" }) } };
  return origRequire.apply(this, arguments);
};

const src = fs.readFileSync(path.resolve("src/lib/subscriber-digest.ts"), "utf8");
const js = ts.transpileModule(src, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const m = new Module("subscriber-digest");
m.filename = path.resolve("src/lib/subscriber-digest.ts");
m.paths = Module._nodeModulePaths(path.dirname(m.filename));
m._compile(js, m.filename);
const {
  computeWeekKey,
  resolveFxPlaceholders,
  signUnsubscribeToken,
  verifyUnsubscribeToken,
  buildDigestEmail,
} = m.exports;

let pass = 0;
function t(name, fn) { fn(); pass++; console.log("  ok -", name); }

console.log("== 周 key（UTC 周一为起点）==");
t("周日归属上一周一的 weekKey", () => {
  assert.strictEqual(computeWeekKey(new Date("2026-12-06T12:00:00Z")), "2026-11-30");
});
t("周一当天 weekKey = 自身", () => {
  assert.strictEqual(computeWeekKey(new Date("2026-12-07T00:00:00Z")), "2026-12-07");
});
t("周三归属本周一", () => {
  assert.strictEqual(computeWeekKey(new Date("2026-12-09T09:00:00Z")), "2026-12-07");
});

console.log("== 汇率占位符替换（零写死牌价铁律）==");
t("EUR/CNY 用实时汇率倒数", () => {
  assert.strictEqual(resolveFxPlaceholders("价 {{EUR/CNY}}", { EUR: 0.13 }, "2026-12-01"), "价 7.69");
});
t("EUR/RUB 用交叉汇率 rub/eur", () => {
  assert.strictEqual(resolveFxPlaceholders("{{EUR/RUB}}", { EUR: 0.13, RUB: 0.012 }, "2026-12-01"), "0.09");
});
t("RATE_DATE 用数据日期", () => {
  assert.strictEqual(resolveFxPlaceholders("{{RATE_DATE}}", {}, "2026-12-01T08:00:00Z"), "2026-12-01");
});
t("缺汇率时原样保留占位符（绝不写死兜底）", () => {
  assert.strictEqual(resolveFxPlaceholders("{{USD/CNY}}", {}, "2026-12-01"), "{{USD/CNY}}");
});
t("非法汇率（0/负）保留占位符", () => {
  assert.strictEqual(resolveFxPlaceholders("{{GBP/CNY}}", { GBP: 0 }, "2026-12-01"), "{{GBP/CNY}}");
});

console.log("== 退订 token（HMAC + 防篡改）==");
t("签发后自校验通过", () => {
  const token = signUnsubscribeToken("Buyer@Example.com ");
  assert.ok(token && token.length === 64);
  assert.ok(verifyUnsubscribeToken("buyer@example.com", token));
});
t("篡改 token 校验失败", () => {
  const token = signUnsubscribeToken("buyer@example.com");
  const tampered = (token[0] === "a" ? "b" : "a") + token.slice(1);
  assert.ok(!verifyUnsubscribeToken("buyer@example.com", tampered));
});
t("换邮箱校验失败（token 与邮箱绑定）", () => {
  const token = signUnsubscribeToken("buyer@example.com");
  assert.ok(!verifyUnsubscribeToken("other@example.com", token));
});

console.log("== 邮件正文生成 ==");
t("周报含主题、情报行、退订链接", () => {
  const digest = {
    weekKey: "2026-12-07", weekStart: "2026-11-30", weekEnd: "2026-12-07",
    items: [{ icon: "🚜", regionEn: "Europe", textEn: "CLAAS 970 (2021) listed", date: "2026-12-01" }],
    rateDate: "2026-12-06",
  };
  const mail = buildDigestEmail(digest, "https://www.usedfarmmach.com/api/unsubscribe?email=x&token=y");
  assert.ok(mail.subject.includes("2026-11-30"));
  assert.ok(mail.html.includes("CLAAS 970"));
  assert.ok(mail.html.includes("/api/unsubscribe"));
  assert.ok(mail.html.includes("Unsubscribe"));
  assert.ok(mail.text.includes("Europe"));
});

console.log(`\n全部通过：${pass} 条断言`);
