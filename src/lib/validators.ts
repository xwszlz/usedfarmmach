import { z } from "zod";
import { isComSite } from "@/config/site";
import { normalizePhone } from "@/lib/phone";
import {
  UNDELIVERABLE_EMAIL_MESSAGE,
  isUndeliverableEmail,
} from "@/lib/email/undeliverable";

export const registerSchema = z
  .object({
    username: z
      .string()
      .min(3, "Username must be at least 3 characters")
      .max(30, "Username too long")
      .regex(/^[a-zA-Z0-9_\-\u4e00-\u9fa5]+$/, "Username can only contain letters, numbers, underscore, hyphen and Chinese"),
    // 🔴 除语法外还要拦「域名收不到信」的地址（usedfarmmach.cn 无 MX，实测必退信）。
    //    允许这类地址注册 = 批量制造永远无法自助找回密码的僵尸账号。
    email: z
      .string()
      .email("Invalid email address")
      .refine((v) => !isUndeliverableEmail(v), {
        message: UNDELIVERABLE_EMAIL_MESSAGE,
      })
      .optional()
      .or(z.literal("")),
    password: z
      .string()
      .min(6, "Password must be at least 6 characters"),
    confirmPassword: z.string(),
    /**
     * 手机号。
     *
     * 🔴 `.cn` 站**必填**且必须是 11 位中国大陆手机号（2026-12-01 老板拍板）：
     * 中国用户不用邮箱，手机号是唯一可靠的身份凭据，也是找回密码的主通道。
     * `.com` 站保持可选（境外买家号码形态各异，阿里云国内短信也发不出去）。
     *
     * 允许带 `+86` / `86` / 空格 / 横线，由 sms-code 的 normalizePhone 归一化。
     */
    phone: isComSite()
      ? z.string().optional()
      : z
          .string({ required_error: "请填写手机号" })
          .min(1, "请填写手机号")
          // 用与发码/验码完全相同的归一化函数判定，避免「schema 让过、normalize 不认」的两套口径
          .refine((v) => normalizePhone(v) !== null, {
            message: "请输入正确的 11 位手机号",
          }),
    /** 短信验证码：仅 `.cn` 站注册必填（6 位数字），由 /api/auth/sms/send-code 下发 */
    smsCode: isComSite()
      ? z.string().optional()
      : z
          .string({ required_error: "请填写短信验证码" })
          .regex(/^\d{6}$/, "验证码为 6 位数字"),
    /**
     * 省级行政区代码（仅 `.cn`）。见 src/config/regions.ts。
     * 允许空（不强制，避免抬高注册门槛），但一旦填了必须是合法代码。
     */
    province: z.string().max(8).optional(),
    companyName: z.string().optional(),
    country: z.string().optional(),
    role: z.enum(["buyer", "seller"]).default("buyer"),
    // 数据出境单独同意：仅 .com 站强制（.cn 数据境内存储，不涉及出境）
    dataCrossBorderConsent: isComSite()
      ? z
          .boolean({ required_error: "请勾选数据出境单独同意" })
          .refine((v) => v === true, {
            message: "请勾选并同意《数据出境》单独同意条款",
          })
      : z.boolean().optional().default(false),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const loginSchema = z.object({
  identifier: z.string().min(1, "Username or email is required"),
  password: z.string().min(1, "Password is required"),
});

export const inquirySchema = z.object({
  productId: z.string().min(1, "Product ID is required"),
  name: z.string().min(1, "Name is required"),
  email: z.string().email("Invalid email address").optional().or(z.literal("")),
  phone: z.string().optional(),
  company: z.string().optional(),
  message: z.string().max(2000, "Message too long").optional(),
});

export const productQuerySchema = z.object({
  query: z.string().optional(),
  brand: z.string().optional(),
  category: z.string().optional(),
  yearMin: z.coerce.number().int().optional(),
  yearMax: z.coerce.number().int().optional(),
  priceMin: z.coerce.number().optional(),
  priceMax: z.coerce.number().optional(),
  location: z.string().optional(), // 兼容旧参数：位置文本筛选
  country: z.string().optional(), // 新参数：国家代码筛选，如 "CN" / "DE"
  province: z.string().optional(), // 新参数：省份筛选，如 "河北"
  city: z.string().optional(), // 新参数：城市筛选，如 "石家庄"
  condition: z.enum(["excellent", "good", "fair", "poor"]).optional(),
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(50).default(12),
  sort: z
    .enum(["newest", "priceLow", "priceHigh", "yearNew", "hoursLow", "rank"])
    .default("newest"),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type InquiryInput = z.infer<typeof inquirySchema>;
export type ProductQueryInput = z.infer<typeof productQuerySchema>;

/**
 * 补全资料（本人，POST /api/user/profile）
 * email/companyName/country 可选；password 可选（≥6 位）；
 * dataCrossBorderConsent 仅 .com 站强制；.cn 不涉及出境。
 */
export const completeProfileSchema = z.object({
  // 同 registerSchema：改邮箱时同样要拦不可投递域，否则老账号可以把自己改成死地址。
  email: z
    .string()
    .email("Invalid email address")
    .refine((v) => !isUndeliverableEmail(v), {
      message: UNDELIVERABLE_EMAIL_MESSAGE,
    })
    .optional()
    .or(z.literal("")),
  companyName: z.string().optional(),
  country: z.string().optional(),
  /** 省级行政区代码（仅 `.cn`）；合法性由接口用 isValidProvince 再判一次 */
  province: z.string().max(8).optional(),
  password: z.string().min(6, "Password must be at least 6 characters").optional(),
  dataCrossBorderConsent: isComSite()
    ? z
        .boolean({ required_error: "请勾选数据出境单独同意" })
        .refine((v) => v === true, {
          message: "请勾选并同意《数据出境》单独同意条款",
        })
    : z.boolean().optional().default(false),
});

/**
 * 管理员重置密码（POST /api/admin/reset-user-password）
 * userId 必填；newPassword 可选（不传则服务端生成随机密码）。
 */
export const adminResetPasswordSchema = z.object({
  userId: z.string().min(1, "userId is required"),
  newPassword: z
    .string()
    .min(6, "Password must be at least 6 characters")
    .optional(),
});

export type CompleteProfileInput = z.infer<typeof completeProfileSchema>;
export type AdminResetPasswordInput = z.infer<typeof adminResetPasswordSchema>;
