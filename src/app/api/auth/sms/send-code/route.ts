/**
 * POST /api/auth/sms/send-code
 *
 * 发送短信验证码。`.cn` 站专用（`.com` 返回 403 NOT_SUPPORTED）。
 *
 * 入参：{ phone: string, scene: "register" | "reset" | "login" }
 * 出参：{ success: true, data: { cooldownSeconds } }
 *      或 { success: false, error, code, retryAfterSeconds? }
 *
 * 🔴 反枚举：无论该手机号是否已注册，**都返回同样的成功响应**。
 * 「register」场景确实无需判断（本来就该允许新号），但「reset」/「login」场景
 * 若对未注册号码报"手机号未注册"，等于对外提供一个手机号归属查询接口。
 * 是否注册这件事，要等到验证码校验通过之后才揭示（见 reset / login 接口）。
 */
import { NextRequest, NextResponse } from "next/server";
import { issueCode, isValidScene, normalizePhone, maskPhone } from "@/lib/sms-code";
import { isComSite } from "@/config/site";

// `.cn` 走 standalone 构建：POST 本身不静态化，但显式声明避免被误判
export const dynamic = "force-dynamic";

/** 提取真实客户端 IP（ECS 前有 nginx，取 x-forwarded-for 首段） */
function clientIp(request: NextRequest): string | null {
  const xff = request.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0]?.trim() || null;
  return request.headers.get("x-real-ip") || null;
}

export async function POST(request: NextRequest) {
  if (isComSite()) {
    return NextResponse.json(
      { success: false, error: "短信验证仅在中文站提供，请前往 usedfarmmach.cn", code: "NOT_SUPPORTED" },
      { status: 403 }
    );
  }

  let body: { phone?: unknown; scene?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "请求格式错误" }, { status: 400 });
  }

  if (!isValidScene(body.scene)) {
    return NextResponse.json({ success: false, error: "场景参数无效" }, { status: 400 });
  }

  const phone = normalizePhone(body.phone);
  if (!phone) {
    return NextResponse.json(
      { success: false, error: "请输入正确的 11 位手机号", code: "INVALID_PHONE" },
      { status: 400 }
    );
  }

  const result = await issueCode({ phone, scene: body.scene, ip: clientIp(request) });

  if (result.ok) {
    return NextResponse.json({
      success: true,
      data: { cooldownSeconds: result.cooldownSeconds, phoneMasked: maskPhone(phone) },
    });
  }

  const map: Record<string, { status: number; error: string }> = {
    not_supported: { status: 403, error: "当前站点不支持短信验证" },
    invalid_phone: { status: 400, error: "请输入正确的 11 位手机号" },
    too_soon: { status: 429, error: "发送过于频繁，请稍后再试" },
    phone_hourly_limit: { status: 429, error: "该号码今日发送次数已达上限，请稍后或改用其他方式" },
    ip_hourly_limit: { status: 429, error: "当前网络请求过于频繁，请稍后再试" },
    send_failed: { status: 502, error: "短信发送失败，请稍后重试" },
  };
  const mapped = map[result.reason] ?? { status: 500, error: "发送失败" };

  return NextResponse.json(
    {
      success: false,
      error: mapped.error,
      code: result.reason.toUpperCase(),
      retryAfterSeconds: result.retryAfterSeconds,
    },
    { status: mapped.status }
  );
}
