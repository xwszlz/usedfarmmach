import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * 字段顺序锁：手机号 + 短信验证码必须留在表单最后（提交按钮正上方）。
 *
 * 背景（2026-12-01 老板实测反馈）：
 *   原先手机号与验证码夹在「密码」后面，用户点「获取验证码」后只有 60 秒倒计时，
 *   却被要求回头填邮箱、公司名、省份、角色……填完再回来输码，码早过期了，
 *   只能再点一次「重新获取」。老板原话：「弄完了这个再点那个，一共是 60 秒，
 *   这时间不够，太紧张了。」
 *
 *   挪到最后的语义是：填完其它 → 拿码 → 输码 → 立刻提交，中间不再有别的填写动作。
 *
 * 这条顺序是**纯视觉约定**，没有类型或运行时能约束，一旦被后续改动挪回去
 * 功能照跑、测试照绿，只有用户会再次踩坑。所以这里对源码做顺序断言。
 */

const FORM = join(
  process.cwd(),
  "src",
  "components",
  "auth",
  "register-form.tsx"
);

/** 去掉注释行后的代码 —— 注释里提到字段名属正常说明，不应影响位置判定 */
const code = readFileSync(FORM, "utf8")
  .split(/\r?\n/)
  .filter((text) => {
    const t = text.trim();
    return !(t.startsWith("//") || t.startsWith("*") || t.startsWith("/*"));
  })
  .join("\n");

/** 拿某个 name 属性在源码中的位置，找不到直接失败并给出清晰信息 */
function posOf(needle: string): number {
  const i = code.indexOf(needle);
  expect(i, `源码里找不到 ${needle}`).toBeGreaterThan(-1);
  return i;
}

describe("注册表单 —— 手机号与验证码必须排在最末", () => {
  it("手机号排在「角色」之后（不再夹在密码后面）", () => {
    expect(posOf('name="phone"')).toBeGreaterThan(posOf('name="role"'));
  });

  it("验证码排在手机号之后、提交按钮之前", () => {
    const phone = posOf('name="phone"');
    const sms = posOf('name="smsCode"');
    const submit = posOf('type="submit"');
    expect(sms).toBeGreaterThan(phone);
    expect(sms).toBeLessThan(submit);
  });

  it("手机号之后除了 .com 的合规勾选，只剩验证码一项 —— 输完即可提交", () => {
    const submit = posOf('type="submit"');
    const names = [...code.slice(0, submit).matchAll(/name="([a-zA-Z]+)"/g)].map(
      (m) => m[1]
    );
    expect(names).toContain("phone");
    const afterPhone = names.slice(names.indexOf("phone") + 1);
    // consent 只在 .com 渲染（.cn 无数据出境问题），对 .cn 用户不可见
    expect(afterPhone.filter((n) => n !== "consent")).toEqual(["smsCode"]);
  });

  it("提交前三个字段依次是 角色 → 手机号 → 验证码", () => {
    const submit = posOf('type="submit"');
    const names = [...code.slice(0, submit).matchAll(/name="([a-zA-Z]+)"/g)]
      .map((m) => m[1])
      .filter((n) => n !== "consent");
    expect(names.slice(-3)).toEqual(["role", "phone", "smsCode"]);
  });
});
