/**
 * F-08 租赁 API 站点边界（V1.0）
 *
 * 租赁是境内线下成交业务：不接支付、不关联 EscrowOrder，
 * 仅在 .cn 站点提供数据与操作；.com 一律 403（含公开 GET），避免跨站数据边界穿透。
 */
import { NextResponse } from "next/server";
import { isCnSite } from "@/config/site";

export function assertRentalSite(): NextResponse | null {
  if (isCnSite()) return null;
  return NextResponse.json(
    { error: "Rental listings are only available on the CN site" },
    { status: 403 }
  );
}
