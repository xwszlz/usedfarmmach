/**
 * F-09 持牌拍卖商强校验（V1.0）
 *
 * 合规口径：平台不申请拍卖资质、自主交易全开放；只有以「持牌拍卖商 / 合作持牌机构」
 * 身份操作时，才强制校验其合作机构资质（status / licenseVerifiedAt / licenseValidTo），
 * 任一不满足即 403。零新表：只读复用 LicensedAuctionAgency + Auctioneer 现有字段。
 *
 * 与 V1.1 F-14「 DealerSeal 印章展示」无关，本文件不建任何新模型。
 */
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export interface AgencyLicenseSnapshot {
  name?: string;
  licenseNo?: string;
  status: string;
  licenseVerifiedAt: Date | null;
  licenseValidTo: Date | null;
}

export type LicenseCheck = { ok: true } | { ok: false; reason: string };

/** 纯函数：资质三项强校验；供 API 守卫与单测共用。 */
export function checkAuctionAgencyLicense(
  agency: AgencyLicenseSnapshot | null | undefined,
  now: Date = new Date()
): LicenseCheck {
  if (!agency) return { ok: false, reason: "持牌机构档案不存在" };
  if (agency.status !== "ACTIVE") {
    return { ok: false, reason: `机构状态为 ${agency.status}（须为 ACTIVE）` };
  }
  if (!agency.licenseVerifiedAt) {
    return { ok: false, reason: "资质未完成人工核验（licenseVerifiedAt 为空）" };
  }
  if (!agency.licenseValidTo) {
    return { ok: false, reason: "证书有效期缺失（licenseValidTo 为空）" };
  }
  if (agency.licenseValidTo.getTime() <= now.getTime()) {
    return { ok: false, reason: "《拍卖经营批准证书》已过期" };
  }
  return { ok: true };
}

export function auctionLicenseDenyResponse(reason: string): NextResponse {
  return NextResponse.json(
    { success: false, error: `持牌拍卖机构资质校验未通过：${reason}` },
    { status: 403 }
  );
}

type LicenseGuardResult =
  | {
      ok: true;
      auctioneer: { id: string; realName: string; licensedAgencyId: string | null };
      agency: AgencyLicenseSnapshot;
    }
  | { ok: false; error: NextResponse };

/** 按 Auctioneer.userId → licensedAgencyId 链路强校验；无档案 / 无机构 / 任一资质项不合格 → 403。 */
export async function assertAuctioneerLicense(userId: string): Promise<LicenseGuardResult> {
  const auctioneer = await prisma.auctioneer.findFirst({
    where: { userId },
    orderBy: { createdAt: "asc" },
    select: { id: true, realName: true, licensedAgencyId: true },
  });
  if (!auctioneer) {
    return { ok: false, error: auctionLicenseDenyResponse("用户未登记拍卖师执业档案") };
  }
  if (!auctioneer.licensedAgencyId) {
    return { ok: false, error: auctionLicenseDenyResponse("拍卖师未登记执业所属机构") };
  }
  const agency = await prisma.licensedAuctionAgency.findUnique({
    where: { id: auctioneer.licensedAgencyId },
  });
  const check = checkAuctionAgencyLicense(agency);
  if (!check.ok) {
    return { ok: false, error: auctionLicenseDenyResponse(check.reason) };
  }
  return {
    ok: true,
    auctioneer,
    agency: agency as AgencyLicenseSnapshot,
  };
}

/**
 * 自主交易全开放：普通用户无需资质；仅当以拍卖师身份（`auctioneer` 角色或存在
 * Auctioneer 执业档案）操作时走强校验，绕过（如 role 伪装但无档案）同样 403。
 */
export async function assertLicensedAuctionParticipant(
  userId: string,
  role: string | undefined
): Promise<LicenseGuardResult | { ok: true; auctioneer: null; agency: null }> {
  const claimsAgencyRole = role === "auctioneer";
  const hasProfile = await prisma.auctioneer.findFirst({
    where: { userId },
    select: { id: true },
  });
  if (!hasProfile && !claimsAgencyRole) {
    return { ok: true, auctioneer: null, agency: null };
  }
  return assertAuctioneerLicense(userId);
}
