/**
 * POST /api/auth/sms/login
 *
 * 手机号 + 短信验证码免密登录（`.cn` 站）。
 *
 * 入参：{ ticket, userId }
 * 出参：{ success: true, data: { token, user } }（与密码登录返回结构一致，前端可复用同一套收尾）
 *
 * 🔴 为什么要两步：一个手机号可能关联多个账号（生产库实测单号最多 17 个），
 * 无法凭号码判断该登哪一个。所以先 /sms/verify 验码拿票据 + 候选列表，
 * 用户选定后再来这里换 token。票据里带 phone，这里必须校验账号归属。
 */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { ensureJwtSecret, signToken, setTokenCookie } from "@/lib/auth";
import { isComSite } from "@/config/site";
import { normalizePhone } from "@/lib/sms-code";
import { verifySmsTicket } from "@/lib/sms-ticket";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (isComSite()) {
    return NextResponse.json(
      { success: false, error: "短信登录仅在中文站提供", code: "NOT_SUPPORTED" },
      { status: 403 }
    );
  }

  ensureJwtSecret();

  let body: { ticket?: unknown; userId?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "请求格式错误" }, { status: 400 });
  }

  const ticket = verifySmsTicket(body.ticket, "login");
  if (!ticket) {
    return NextResponse.json(
      { success: false, error: "验证已失效，请重新获取验证码", code: "TICKET_INVALID" },
      { status: 401 }
    );
  }

  const userId = typeof body.userId === "string" ? body.userId : "";
  if (!userId) {
    return NextResponse.json({ success: false, error: "请选择要登录的账号" }, { status: 400 });
  }

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || normalizePhone(user.phone) !== ticket.phone) {
    return NextResponse.json(
      { success: false, error: "账号校验失败，请重新获取验证码", code: "ACCOUNT_MISMATCH" },
      { status: 403 }
    );
  }

  if (!user.isActive) {
    return NextResponse.json({ success: false, error: "账号已停用，请联系客服" }, { status: 403 });
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });

  const token = signToken({ userId: user.id, role: user.role });

  const response = NextResponse.json({
    success: true,
    data: {
      token,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        companyName: user.companyName,
        country: user.country,
        preferredLanguage: user.preferredLanguage,
        credits: user.credits,
        membershipExpiresAt: user.membershipExpiresAt,
        freeValuationsUsed: user.freeValuationsUsed,
      },
    },
  });

  setTokenCookie(response, token, request);

  return response;
}
