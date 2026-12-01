import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { hashPassword, signToken, ensureJwtSecret, setTokenCookie } from "@/lib/auth";
import { registerSchema } from "@/lib/validators";
import { grantRegisterGiftIfNeeded } from "@/lib/credits/grant";
import { sendVerificationEmail } from "@/lib/email-actions";
import { isComSite } from "@/config/site";
import { SITE_ORIGIN } from "@/lib/site-url";
import { normalizePhone, verifyCode } from "@/lib/sms-code";
import { isValidProvince } from "@/config/regions";

/** 验证码失败原因 → 给用户看的中文提示 */
function smsCodeErrorMessage(reason: string): string {
  switch (reason) {
    case "invalid_phone":
      return "请输入正确的 11 位手机号";
    case "no_code":
      return "请先获取短信验证码";
    case "expired":
      return "验证码已过期，请重新获取";
    case "used":
      return "验证码已使用，请重新获取";
    case "too_many_attempts":
      return "验证码错误次数过多，请重新获取";
    default:
      return "验证码不正确，请重新输入";
  }
}

export async function POST(request: NextRequest) {
  ensureJwtSecret();
  try {
    const body = await request.json();
    const parsed = registerSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.errors[0].message },
        { status: 400 }
      );
    }

    const { username, email, password, confirmPassword, phone, smsCode, province, companyName, country, role, dataCrossBorderConsent } = parsed.data;

    /**
     * 手机号归一化（`.cn` 必填、`+86`/空格/横线都吃）。
     * 归一化放在最前面，后续查重、验码、落库全部用同一个值，避免同号不同写法落成两条记录。
     */
    const normalizedPhone = normalizePhone(phone);

    // 注册层境内排除（仅 .com 国际站生效）：境内用户不允许注册 .com
    // 判据加了「号码能被归一化成中国大陆手机」这一条——
    // 原来只认 `+86` 前缀，用户填裸 `13800138000` 就能绕过，属于漏判。
    if (
      isComSite() &&
      (phone?.startsWith("+86") || country === "CN" || normalizedPhone !== null)
    ) {
      return NextResponse.json(
        {
          success: false,
          error: "境内用户暂不支持 .com 国际站，请前往 usedfarmmach.cn",
          code: "DOMESTIC_USER_NOT_ALLOWED",
        },
        { status: 403 }
      );
    }

    // 检查用户名是否已存在
    const existingUsername = await prisma.user.findUnique({ where: { username } });
    if (existingUsername) {
      return NextResponse.json(
        { success: false, error: "Username already taken" },
        { status: 409 }
      );
    }

    // 检查邮箱是否已存在（如果提供了邮箱）
    if (email) {
      const existingEmail = await prisma.user.findUnique({ where: { email } });
      if (existingEmail) {
        return NextResponse.json(
          { success: false, error: "Email already registered" },
          { status: 409 }
        );
      }
    }

    /**
     * `.cn` 站：校验短信验证码。
     *
     * 🔴 顺序刻意放在「查重之后、落库之前」：
     * 用户名/邮箱冲突这类可预期错误要在消耗验证码之前报出来，
     * 否则用户改个用户名又得等 60 秒冷却重新发码。
     */
    if (!isComSite()) {
      if (!normalizedPhone) {
        return NextResponse.json(
          { success: false, error: "请输入正确的 11 位手机号" },
          { status: 400 }
        );
      }
      const verified = await verifyCode({
        phone: normalizedPhone,
        scene: "register",
        code: smsCode,
      });
      if (!verified.ok) {
        return NextResponse.json(
          { success: false, error: smsCodeErrorMessage(verified.reason), code: verified.reason.toUpperCase() },
          { status: 400 }
        );
      }
    }

    const passwordHash = await hashPassword(password);

    const user = await prisma.user.create({
      data: {
        username,
        ...(email ? { email } : {}),
        passwordHash,
        phone: normalizedPhone || phone,
        /**
         * `.cn` 站：手机号已通过验证码校验 → 置验证标记（合规留痕带时间戳）。
         * `.com` 站：手机号仅作联系用途，从未验证过 → 保持 false。
         * 🔴 这个标记是「手机号能作为身份凭据」的唯一依据，不能因为"填了就算"而置真。
         */
        ...(!isComSite() && normalizedPhone
          ? { phoneVerified: true, phoneVerifiedAt: new Date() }
          : {}),
        /**
         * `.cn` 站固定 country = "CN"（用省份表达精确归属，见 src/config/regions.ts），
         * 客户端传什么国家都不采信；`.com` 站才用客户端传的 ISO2。
         */
        country: isComSite() ? country : "CN",
        // 省份只在 .cn 采集，且必须是合法代码（防客户端塞任意字符串进库）
        ...(!isComSite() && province && isValidProvince(province) ? { province } : {}),
        companyName,
        role: role || "buyer",
        // 邮箱待补全标记：有邮箱则 false，无邮箱（小程序等）则 true
        emailPending: email ? false : true,
        // 阶段0：注册即视为未验证，补全资料后置 true（自证）
        emailVerified: false,
        // 数据出境单独同意留痕：仅 .com 站且真实勾选时才写入时间戳；.cn 无条件为 null（即使客户端伪造传 true 也不写）
        consentCrossBorderAt: isComSite() && dataCrossBorderConsent ? new Date() : null,
        // R-05 前置：记录注册来源 IP（合规留痕；计费国以 country 为准，currency 由 country 派生）
        registerIp:
          (request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
            request.headers.get("x-real-ip") ||
            null),
        credits: 0,
        freeValuationsUsed: 0,
      },
      select: {
        id: true,
        username: true,
        email: true,
        role: true,
        companyName: true,
        country: true,
        preferredLanguage: true,
        credits: true,
        freeValuationsUsed: true,
        freeValuationsResetAt: true,
      },
    });

    // 统一幂等发放注册礼包（替代旧 credits:10 直写，口径统一为 registerGift）
    const gift = await grantRegisterGiftIfNeeded(user.id);
    const finalCredits = (user.credits ?? 0) + (gift.granted ? gift.amount : 0);

    // 阶段 1（T05）：注册成功且提供了邮箱 → 自动发验证邮件
    // 注：原先额外要求 dataCrossBorderConsent；.cn 站不再收取该同意，故解耦，仅看 email。
    // 邮件发送失败不影响注册成功（catch 兜底）。
    if (user.email) {
      try {
        await sendVerificationEmail({
          userId: user.id,
          email: user.email,
          locale: user.preferredLanguage || "zh",
          origin: SITE_ORIGIN,
        });
      } catch (emailErr: unknown) {
        console.error("Auto send verify email failed:", emailErr);
      }
    }

    const token = signToken({
      userId: user.id,
      role: user.role,
    });

    const response = NextResponse.json({
      success: true,
      data: {
        token,
        user: {
          ...user,
          credits: finalCredits,
          freeValuationsUsed: user.freeValuationsUsed,
        },
      },
    });

    setTokenCookie(response, token, request);

    return response;
  } catch (error: any) {
    console.error("Register error:", error);
    const message = error?.code === "P2002"
      ? "Username or email already exists"
      : "Internal server error";
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
}
