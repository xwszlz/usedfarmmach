/**
 * POST /api/auth/sms/verify
 *
 * 校验短信验证码，成功后签发 10 分钟票据并返回该手机关联的候选账号（脱敏）。
 *
 * 入参：{ phone, code, scene: "reset" | "login" }
 * 出参：{ success: true, data: { ticket, accounts: [{ userId, masked, role, since }] } }
 *
 * 🔴 反枚举的分界线就在这里：
 * 「发码」阶段不管号码有没有注册都回成功（否则变成手机号归属查询接口）；
 * 「验码」阶段必须回真实结果——因为用户已经证明了持有该手机，
 * 此时告诉他"这个号没有账号"是必要的，否则他会一直卡在输入验证码。
 */
import { NextRequest, NextResponse } from "next/server";
import { ensureJwtSecret } from "@/lib/auth";
import { isComSite } from "@/config/site";
import { isValidScene, normalizePhone, verifyCode, findUsersByPhone, toMaskedAccounts } from "@/lib/sms-code";
import { signSmsTicket } from "@/lib/sms-ticket";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (isComSite()) {
    return NextResponse.json(
      { success: false, error: "短信验证仅在中文站提供", code: "NOT_SUPPORTED" },
      { status: 403 }
    );
  }

  ensureJwtSecret();

  let body: { phone?: unknown; code?: unknown; scene?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "请求格式错误" }, { status: 400 });
  }

  if (!isValidScene(body.scene)) {
    return NextResponse.json({ success: false, error: "场景参数无效" }, { status: 400 });
  }
  if (body.scene === "register") {
    // register 场景不走这里：注册在 /api/auth/register 内部一次性验完，不需要票据
    return NextResponse.json({ success: false, error: "场景参数无效" }, { status: 400 });
  }
  const scene: "reset" | "login" = body.scene === "reset" ? "reset" : "login";

  const phone = normalizePhone(body.phone);
  if (!phone) {
    return NextResponse.json(
      { success: false, error: "请输入正确的 11 位手机号", code: "INVALID_PHONE" },
      { status: 400 }
    );
  }

  const verified = await verifyCode({ phone, scene, code: body.code });
  if (!verified.ok) {
    const map: Record<string, string> = {
      invalid_phone: "请输入正确的 11 位手机号",
      no_code: "请先获取短信验证码",
      expired: "验证码已过期，请重新获取",
      used: "验证码已使用，请重新获取",
      too_many_attempts: "验证码错误次数过多，请重新获取",
      mismatch: "验证码不正确",
    };
    return NextResponse.json(
      {
        success: false,
        error: map[verified.reason] || "验证码不正确",
        code: verified.reason.toUpperCase(),
      },
      { status: 400 }
    );
  }

  const users = await findUsersByPhone(phone);
  if (users.length === 0) {
    return NextResponse.json(
      {
        success: false,
        error: "该手机号尚未关联任何账号，请检查号码或改用其他方式",
        code: "NO_ACCOUNT",
      },
      { status: 404 }
    );
  }

  return NextResponse.json({
    success: true,
    data: {
      ticket: signSmsTicket(phone, scene),
      accounts: toMaskedAccounts(users),
    },
  });
}
