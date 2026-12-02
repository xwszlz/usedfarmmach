/**
 * 租赁详情/更新 API
 *
 * GET    /api/rentals/:id — 获取租赁详情
 * PATCH  /api/rentals/:id — 更新租赁信息
 * DELETE /api/rentals/:id — 删除租赁信息
 */

import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getTokenFromHeaders, getUserFromToken } from "@/lib/auth";
import { assertRentalSite } from "@/lib/rental-guards";
import { isRentalStatus, canTransitionRentalStatus } from "@/lib/rental-status";

export const dynamic = "force-dynamic";

const BASE_PRODUCT_SELECT = {
  id: true,
  modelName: true,
  year: true,
  workingHours: true,
  condition: true,
  location: true,
  enginePower: true,
  brand: { select: { nameZh: true, nameEn: true } },
  images: {
    select: { url: true, isPrimary: true },
    // 二级键 id 必填：(productId, sortOrder) 全库 116 组并列，缺稳定键时 ISR 重生成会换图。
    orderBy: [{ sortOrder: "asc" as const }, { id: "asc" as const }],
  },
} satisfies Prisma.ProductSelect;

/** F-08 线下成交联系方式：登录用户可见；押金仅信息字段，不接支付。 */
const CONTACT_PRODUCT_SELECT = {
  contactName: true,
  contactPhone: true,
  contactWechat: true,
  contactEmail: true,
  contactEmailPublic: true,
} satisfies Prisma.ProductSelect;

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const siteDenied = assertRentalSite();
  if (siteDenied) return siteDenied;
  try {
    const { id } = await params;
    const token = getTokenFromHeaders(request.headers);
    const viewer = token ? await getUserFromToken(token) : null;
    const productSelect = viewer ? { ...BASE_PRODUCT_SELECT, ...CONTACT_PRODUCT_SELECT } : BASE_PRODUCT_SELECT;

    const rental = await prisma.rentalListing.findUnique({
      where: { id },
      include: {
        product: { select: productSelect },
      },
    });

    if (!rental) {
      return NextResponse.json({ error: "Rental listing not found" }, { status: 404 });
    }

    return NextResponse.json({ rental });
  } catch (error) {
    console.error("Rental detail GET error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const siteDenied = assertRentalSite();
  if (siteDenied) return siteDenied;
  try {
    const token = getTokenFromHeaders(request.headers);
    if (!token) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const user = await getUserFromToken(token);
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const { id } = await params;
    const rental = await prisma.rentalListing.findFirst({
      where: { id, ownerId: user.id },
    });
    if (!rental) {
      return NextResponse.json({ error: "Rental listing not found" }, { status: 404 });
    }

    const body = await request.json();
    const {
      rentalType,
      pricePerDay,
      pricePerMonth,
      pricePerYear,
      deposit,
      minRentalPeriod,
      maxRentalPeriod,
      deliveryAvailable,
      deliveryFee,
      status,
    } = body;

    // F-08 线下成交状态机：禁止任意跳状态（如 available -> completed 直接抹掉线下成交过程）。
    let nextStatus: string | undefined;
    if (status !== undefined) {
      if (!isRentalStatus(status)) {
        return NextResponse.json({ error: "Invalid rental status" }, { status: 400 });
      }
      if (!canTransitionRentalStatus(rental.status, status)) {
        return NextResponse.json(
          { error: `Illegal status transition: ${rental.status} -> ${status}` },
          { status: 409 }
        );
      }
      nextStatus = status === rental.status ? undefined : status;
    }

    const updated = await prisma.rentalListing.update({
      where: { id },
      data: {
        rentalType: rentalType || undefined,
        pricePerDay: pricePerDay !== undefined ? pricePerDay : undefined,
        pricePerMonth: pricePerMonth !== undefined ? pricePerMonth : undefined,
        pricePerYear: pricePerYear !== undefined ? pricePerYear : undefined,
        deposit: deposit !== undefined ? deposit : undefined,
        minRentalPeriod: minRentalPeriod !== undefined ? minRentalPeriod : undefined,
        maxRentalPeriod: maxRentalPeriod !== undefined ? maxRentalPeriod : undefined,
        deliveryAvailable: deliveryAvailable !== undefined ? deliveryAvailable : undefined,
        deliveryFee: deliveryFee !== undefined ? deliveryFee : undefined,
        status: nextStatus,
      },
    });

    return NextResponse.json({ rental: updated, message: "Rental listing updated" });
  } catch (error) {
    console.error("Rental PATCH error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const siteDenied = assertRentalSite();
  if (siteDenied) return siteDenied;
  try {
    const token = getTokenFromHeaders(request.headers);
    if (!token) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const user = await getUserFromToken(token);
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const { id } = await params;
    const rental = await prisma.rentalListing.findFirst({
      where: { id, ownerId: user.id },
    });
    if (!rental) {
      return NextResponse.json({ error: "Rental listing not found" }, { status: 404 });
    }

    await prisma.rentalListing.delete({ where: { id } });

    return NextResponse.json({ message: "Rental listing deleted" });
  } catch (error) {
    console.error("Rental DELETE error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
