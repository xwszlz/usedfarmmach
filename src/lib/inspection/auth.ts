/**
 * V1.0 送检链鉴权共用逻辑（F-04/F-07）
 *
 * GET /api/inspections：卖家本人 / admin / super_admin / 小程序 key；
 * 管理员后台回填走 requireRawListingAdmin（admin/super_admin），不在此文件。
 * 小程序 key 必须显式配置且匹配，不做「未配置自动放行」。
 */
import type { NextRequest } from "next/server";
import { getTokenFromHeaders, getUserFromToken } from "@/lib/auth";
import { prisma } from "@/lib/db";

export type InspectionActor =
  | { kind: "user"; id: string; role: string }
  | { kind: "mini" };

export async function getInspectionActor(req: NextRequest): Promise<InspectionActor | null> {
  const token = getTokenFromHeaders(req.headers);
  if (token) {
    const user = await getUserFromToken(token);
    if (user) {
      return { kind: "user", id: user.id, role: user.role };
    }
  }

  const envKey = process.env.MINIAPP_API_KEY;
  const key = req.headers.get("x-miniapp-key");
  if (envKey && key && key === envKey) {
    return { kind: "mini" };
  }
  return null;
}

export function isInspectionAdmin(actor: InspectionActor): boolean {
  return actor.kind === "user" && (actor.role === "admin" || actor.role === "super_admin");
}

/** 卖家仅能访问自己产品的送检单；admin/super_admin/小程序 key 不限产品。 */
export async function canAccessInspectionProduct(
  actor: InspectionActor,
  productId: string
): Promise<boolean> {
  if (actor.kind === "mini" || isInspectionAdmin(actor)) {
    return true;
  }
  const product = await prisma.product.findUnique({
    where: { id: productId },
    select: { sellerId: true },
  });
  return !!product && product.sellerId === actor.id;
}
