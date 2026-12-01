/**
 * POST /api/auth/sms/reset-password
 *
 * 凭「短信验证票」重置密码（`.cn` 站主通道）。
 *
 * 入参：{ ticket, userId, newPassword, confirmPassword }
 * 出参：{ success: true }
 *
 * 🔴 越权防线：票据里只有 phone，userId 由客户端指定，
 * 所以必须断言「该 userId 的 phone 与票据中的 phone 一致」才能改。
 * 少了这一步，任何人拿到自己的 ticket 就能改别人的密码。
 */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { ensureJwtSecret, hashPassword } from "@/lib/auth";
import { isComSite } from "@/config/site";
import { normalizePhone } from "@/lib/sms-code";
import { verifySmsTicket } from "@/lib/sms-ticket";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (isComSite()) {
    return NextResponse.json(
      { success: false, error: "短信验证仅在中文站提供", code: "NOT_SUPPORTED" },
      { status: 403 }
    );
  }

  ensureJwtSecret();

  let body: { ticket?: unknown; userId?: unknown; newPassword?: unknown; confirmPassword?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "请求格式错误" }, { status: 400 });
  }

  const ticket = verifySmsTicket(body.ticket, "reset");
  if (!ticket) {
    return NextResponse.json(
      { success: false, error: "验证已失效，请重新获取验证码", code: "TICKET_INVALID" },
      { status: 401 }
    );
  }

  const userId = typeof body.userId === "string" ? body.userId : "";
  if (!userId) {
    return NextResponse.json({ success: false, error: "请选择要重置的账号" }, { status: 400 });
  }

  const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";
  const confirmPassword = typeof body.confirmPassword === "string" ? body.confirmPassword : "";

  if (newPassword.length < 6) {
    return NextResponse.json({ success: false, error: "密码至少 6 位" }, { status: 400 });
  }
  if (newPassword !== confirmPassword) {
    return NextResponse.json({ success: false, error: "两次输入的密码不一致" }, { status: 400 });
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, phone: true, isActive: true },
  });

  // 统一话术：不区分「账号不存在」与「手机号不匹配」，避免被用来探测账号归属
  if (!user || !user.isActive || normalizePhone(user.phone) !== ticket.phone) {
    return NextResponse.json(
      { success: false, error: "账号校验失败，请重新获取验证码", code: "ACCOUNT_MISMATCH" },
      { status: 403 }
    );
  }

  const passwordHash = await hashPassword(newPassword);

  await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordHash,
      // 通过短信验证码改密，等于当场证明了手机号有效性 → 补标记
      phoneVerified: true,
      phoneVerifiedAt: new Date(),
      // 旧的邮件重置令牌一并作废，避免"改完密码还能用旧链接再改一次"
      resetToken: null,
      resetTokenExpires: null,
    },
  });

  return NextResponse.json({ success: true });
}
