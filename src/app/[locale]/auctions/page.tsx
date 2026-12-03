import type { Metadata } from "next";
import { headers } from "next/headers";
import { generatePageMetadata } from "@/lib/seo-metadata";
import { siteConfig } from "@/config/site";
import { verifyToken } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getLiveGateOpen } from "@/lib/auction-live-data";
import BargainsClient from "./AuctionsClient";
import type { LicensedAgencyCreditData } from "@/components/auction/licensed-agency-credit";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return generatePageMetadata("auctions", locale, "/auctions");
}

/** 从请求头读取 Bearer / cookie 中的 token（与 admin/layout 同款） */
function getTokenFromHeaders(headersList: Headers) {
  const auth = headersList.get("authorization");
  if (auth?.startsWith("Bearer ")) return auth.slice(7);
  const cookie = headersList.get("cookie");
  const m = cookie?.match(/token=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

export default async function BargainsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  // F-09 资质公示：优先读 DB 中已人工核验、未过期的 ACTIVE 合作机构；
  // 环境变量仅作兜底（存量配置），绝不写成平台自有资质。
  // v2 两站全开放：.com / .cn 查询逻辑完全一致，无站点闸。
  const auctionLicenseNo = siteConfig.compliance.auctionLicenseNo;
  let agencyLicense: LicensedAgencyCreditData | null = null;
  try {
    const agency = await prisma.licensedAuctionAgency.findFirst({
      where: {
        status: "ACTIVE",
        licenseVerifiedAt: { not: null },
        licenseValidTo: { gt: new Date() },
      },
      orderBy: { licenseVerifiedAt: "desc" },
      select: {
        id: true,
        name: true,
        licenseNo: true,
        licenseValidTo: true,
        licenseVerifiedAt: true,
        licenseFileUrl: true,
      },
    });
    agencyLicense = agency
      ? {
          id: agency.id,
          name: agency.name,
          licenseNo: agency.licenseNo,
          licenseValidTo: agency.licenseValidTo?.toISOString() ?? null,
          licenseVerifiedAt: agency.licenseVerifiedAt?.toISOString() ?? null,
          licenseFileUrl: agency.licenseFileUrl,
        }
      : null;
  } catch (err) {
    console.error("Auction license credit lookup error:", err);
  }

  // 计算当前用户是否为管理员（用于渲染内部测试横幅，普通访客不可见）
  let isAdmin = false;
  try {
    const token = getTokenFromHeaders(headers());
    const payload = token ? verifyToken(token) : null;
    if (payload && (payload.role === "admin" || payload.role === "super_admin")) {
      isAdmin = true;
    }
  } catch {
    isAdmin = false;
  }

  // U11 展示闸：Server 直读总闸注入前端，读取失败一律 false（fail-closed）。
  // 写 API 的 assertAuctionFeatureEnabled() 403 仍是最终兜底。
  const liveGateOpen = await getLiveGateOpen();

  return (
    <BargainsClient
      auctionLicenseNo={auctionLicenseNo}
      agencyLicense={agencyLicense}
      site={siteConfig.site}
      isAdmin={isAdmin}
      liveGateOpen={liveGateOpen}
    />
  );
}
