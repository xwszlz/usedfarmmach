import { NextRequest, NextResponse } from "next/server";
import createMiddleware from "next-intl/middleware";
// W1 PR-04：locale 集合从真相源读取，与 site.ts / i18n.ts 同源。
// 注意：@/config/locales 是纯常量 + zod，可在 Edge Runtime 使用。
import { getLocales, DEFAULT_LOCALE_BY_SITE } from "@/config/locales";
// 注意：不能用 @/lib/auth.ts（jsonwebtoken 是 Node.js-only，middleware 是 Edge Runtime）
import { verifyTokenEdge } from "@/lib/auth-edge";

// W1 PR-04：locale 前缀正则从真相源构造（模块级，避免每请求重复 new RegExp）。
// 注意：这只用于函数体内剥前缀；config.matcher 必须静态字面量（见文件末尾 codegen 段）。
const LOCALE_PREFIX_RE = new RegExp(`^\\/(${getLocales("com").join("|")})(?=\\/|$)`);

// ============================================================
// SITE 判断（Edge Runtime 无法直接读 process.env 文件系统，
// 但 Vercel Edge 支持 process.env.SITE；本地 dev 也给默认值）
// ============================================================
function detectSiteFromHost(host: string): "com" | "cn" {
  if (host.includes("usedfarmmach.cn")) return "cn";
  return "com";
}

// ============================================================
// next-intl 中间件工厂（按 SITE 动态生成 locales）
// ============================================================
function createIntlMiddleware(site: "com" | "cn") {
  // W1 PR-04：locales / defaultLocale 从真相源读取（.com 24 语 / .cn 锁 2 语），
  // 不再内联 8 语数组——否则 M2 扩 24 语时 middleware 会静默挡掉新语种。
  return createMiddleware({
    locales: [...getLocales(site)],
    defaultLocale: DEFAULT_LOCALE_BY_SITE[site],
    localePrefix: "always",
    localeDetection: true,
  });
}

// ============================================================
// 鉴权相关常量
// ============================================================
const PROTECTED_PATHS = [
  "/api/seller",
  "/api/demands",
  "/api/agents/orchestrator",
  "/seller",
  "/admin",
];

/**
 * 受保护前缀里必须**免登录可访问**的例外路径。
 *
 * 典型场景：邮件里的一次性验证链接。用户是在邮件客户端里点开，
 * 浏览器没有任何登录态（无 Bearer、无 cookie），被 middleware 拦下后
 * 页面只会显示一行裸 JSON `{"success":false,"error":"Unauthorized"}`。
 * （2026-12-01 老板实测：联系邮箱验证链接两站均 401。）
 *
 * 安全性：这些路由自带一次性令牌验签（如 verifyEmailToken），
 * 不依赖登录会话，且只作用于令牌内绑定的那一条记录，免登录不构成越权。
 * 新增此类路径时**必须确认路由内部有独立校验**，不能因为免登录就放行裸接口。
 */
const PUBLIC_PROTECTED_EXEMPT = [
  // GET /api/seller/products/contact-email/verify?token=...
  // 卖家在邮件里点「验证邮箱」，成功后 307 跳回产品编辑页
  "/api/seller/products/contact-email/verify",
];

const ADMIN_PATHS = ["/api/admin", "/admin"];
const ADMIN_ROLES = ["admin", "super_admin", "editor"];

const SUPER_ADMIN_PATHS = [
  "/admin/system",
  "/api/admin/role",
  "/api/admin/system",
  "/api/admin/system/audit",
  "/api/admin/system/config",
  "/api/admin/system/compliance",
];

function getTokenFromRequest(request: NextRequest): string | null {
  const authHeader = request.headers.get("authorization");
  if (authHeader?.startsWith("Bearer ")) {
    return authHeader.slice(7);
  }
  const cookie = request.cookies.get("token")?.value;
  return cookie || null;
}

/**
 * 构造“已放行”下游响应，并注入用户信息头。
 *
 * ⚠️ 关键：当请求经过 next-intl 中间件（intlResponse 存在）时，
 * 必须把 intlResponse 上的 `x-middleware-*` 请求头（尤其
 * `x-middleware-request-x-next-intl-locale`）一并带到最终响应，
 * 否则页面在渲染期由 next-intl 解析 locale 失败会触发 notFound() → 404。
 * （历史缺陷：此前用 `new Headers(request.headers)` 重建响应，丢掉了该头。）
 */
function nextResponseWithUser(
  request: NextRequest,
  payload: { userId: string; role: string },
  intlResponse?: NextResponse
): NextResponse {
  const response = NextResponse.next({
    request: { headers: new Headers(request.headers) },
  });

  // 保留 next-intl 注入的内部中间件头（含 locale / rewrite / override-headers）
  if (intlResponse) {
    intlResponse.headers.forEach((value, key) => {
      if (key.toLowerCase().startsWith("x-middleware-")) {
        response.headers.set(key, value);
      }
    });
  }

  // 注入用户信息（以 Next 的 x-middleware-request-* 约定下发）
  const existingOverride = response.headers.get("x-middleware-override-headers");
  const extra = "x-user-id,x-user-role";
  response.headers.set(
    "x-middleware-override-headers",
    existingOverride ? `${existingOverride},${extra}` : extra
  );
  response.headers.set("x-middleware-request-x-user-id", payload.userId);
  response.headers.set("x-middleware-request-x-user-role", payload.role);

  return response;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const host = request.headers.get("host") || "";
  const site = detectSiteFromHost(host);

  // ============================================================
  // 静态资源路径跳过（直接由 Next.js static serving 处理）
  // ============================================================
  const STATIC_PATHS = [
    "/daily-reports/",
    "/_next/",
    "/images/",
    "/logo",
    "/videos/",
    "/favicon.ico",
    "/robots.txt",
    "/sitemap.xml",
  ];
  if (STATIC_PATHS.some((p) => pathname.startsWith(p))) {
    return NextResponse.next();
  }

  // ============================================================
  // API 路由处理（先于 next-intl，避免国际化干扰 API 路径）
  // ============================================================
  if (pathname.startsWith("/api/")) {
    // 豁免必须**精确匹配**路径，不能沿用 startsWith：
    // startsWith("/api/seller/products/contact-email/verify") 会连
    // `/verify-other`、`/verify/xxx` 一起放行，等于把一片区域敞开。
    // （本仓其余判定用前缀是因为它们本来就是"整个模块受保护"，
    //  而豁免是"只放开这一个动作"，语义相反，必须收紧。）
    const isExempt = PUBLIC_PROTECTED_EXEMPT.some(
      (p) => pathname === p || pathname === `${p}/`
    );
    const isProtected = PROTECTED_PATHS.some((p) => pathname.startsWith(p)) && !isExempt;
    if (!isProtected) {
      return NextResponse.next();
    }

    const token = getTokenFromRequest(request);
    if (!token) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const payload = await verifyTokenEdge(token);
    if (!payload) {
      return NextResponse.json(
        { success: false, error: "Invalid or expired token" },
        { status: 401 }
      );
    }

    const isAdminPath = ADMIN_PATHS.some((p) => pathname.startsWith(p));
    if (isAdminPath && !ADMIN_ROLES.includes(payload.role)) {
      return NextResponse.json(
        { success: false, error: "Forbidden: admin only" },
        { status: 403 }
      );
    }

    const isSuperAdminPath = SUPER_ADMIN_PATHS.some((p) => pathname.startsWith(p));
    if (isSuperAdminPath && payload.role !== "super_admin") {
      return NextResponse.json(
        { success: false, error: "Forbidden: super admin only" },
        { status: 403 }
      );
    }

    return nextResponseWithUser(request, payload);
  }

  // ============================================================
  // 页面路由：按 SITE 动态创建 next-intl 中间件
  // ============================================================
  const intlMiddleware = createIntlMiddleware(site);
  const intlResponse = intlMiddleware(request);

  // ============================================================
  // 【根路径返回 200】仅 .cn 站点生效
  // 背景：localePrefix: "always" 会让 / 恒为 307 -> /zh。
  // 百度站长平台的 HTML 标签验证要求验证地址返回 200，
  // 307 会导致验证失败（报「未知原因:307」/「网页存在跳转」）。
  // 依据 next-intl 官方推荐：createMiddleware 之后条件性 rewrite。
  // rewrite 对浏览器与爬虫返回 200，且地址栏 URL 保持 / 不变。
  // ⚠️ 必须注入 x-middleware-request-x-next-intl-locale，
  //    否则 getRequestConfig 拿到 undefined -> notFound() -> 404
  //    （同类教训见本文件上方 nextResponseWithUser 注释）。
  // 仅 site === "cn" 生效：.com（Vercel，8 语）行为完全不变。
  // ============================================================
  if (site === "cn" && pathname === "/") {
    // 复用 next-intl 协商结果，保住浏览器语言自动跳转体验
    const negotiated =
      intlResponse.headers.get("x-middleware-request-x-next-intl-locale") || "zh";
    // .cn 只接受真相源里的 2 语（zh/en），协商出的其它语种一律回退 zh。
    const rootLocale = (getLocales("cn") as readonly string[]).includes(negotiated)
      ? negotiated
      : "zh";
    const headers = new Headers(request.headers);
    headers.set("x-next-intl-locale", rootLocale);
    return NextResponse.rewrite(
      new URL("/" + rootLocale + request.nextUrl.search, request.url),
      { request: { headers } }
    );
  }

  // 如果 next-intl 返回了重定向，直接返回
  if (intlResponse.status === 307 || intlResponse.status === 308) {
    return intlResponse;
  }

  // 跳过非保护路径
  // 🔒 localePrefix: "always" 下 pathname 恒为 /<locale>/...，
  // 必须先剥离 locale 前缀再匹配，否则 /zh/admin 永远匹不上 /admin。
  const pathnameWithoutLocale = pathname.replace(LOCALE_PREFIX_RE, "");
  // 登录跳转语种：优先取「用户实际访问路径」里的 locale，
  // 取不到（裸路径 /、/seller、/api/... 等无 locale 前缀）时回退到按站点默认语种。
  const pathnameLocale = pathname.match(LOCALE_PREFIX_RE)?.[1];
  const loginLocale = pathnameLocale ?? (site === "cn" ? "zh" : "en");
  const isProtected = PROTECTED_PATHS.some((p) => pathnameWithoutLocale.startsWith(p));
  if (!isProtected) {
    return intlResponse;
  }

  // 提取 token
  const token = getTokenFromRequest(request);
  if (!token) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }
    const loginUrl = new URL(`/${loginLocale}/auth/login`, request.url);
    loginUrl.searchParams.set("redirect", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // 验证 token
  const payload = await verifyTokenEdge(token);
  if (!payload) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { success: false, error: "Invalid or expired token" },
        { status: 401 }
      );
    }
    const loginUrl = new URL(`/${loginLocale}/auth/login`, request.url);
    loginUrl.searchParams.set("redirect", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // 检查管理员权限
  const isAdminPath = ADMIN_PATHS.some((p) => pathnameWithoutLocale.startsWith(p));
  if (isAdminPath && !ADMIN_ROLES.includes(payload.role)) {
    return NextResponse.json(
      { success: false, error: "Forbidden: admin only" },
      { status: 403 }
    );
  }

  // super_admin 专属路径收紧
  const isSuperAdminPath = SUPER_ADMIN_PATHS.some((p) => pathnameWithoutLocale.startsWith(p));
  if (isSuperAdminPath && payload.role !== "super_admin") {
    return NextResponse.json(
      { success: false, error: "Forbidden: super admin only" },
      { status: 403 }
    );
  }

  // 在请求头中传递用户信息，并保留 next-intl 的内部头（否则页面会 404）
  return nextResponseWithUser(request, payload, intlResponse);
}

export const config = {
  // ⚠️ 本段由 scripts/gen-middleware-matcher.mjs 从真相源生成，勿手改。
  // Next 14 config.matcher 必须静态字面量（SWC 静态分析不认运行时拼接），故用 codegen。
  // <locale-matcher-generated>
  matcher: ["/", "/(zh|en|ru|es|pt|fr|ar|hi|de|pl|cs|ro|hu|bg|el|uk|tr|fa|vi|th|id|ms|he|sw)/:path*", "/api/:path*"],
  // </locale-matcher-generated>
};
