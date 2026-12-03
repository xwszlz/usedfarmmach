/**
 * POST /api/escrow/create-mini
 * 小程序配件担保交易下单（JSAPI / 微信收付通）
 *
 * Body: { partId: string, deliveryAddress?: string }
 * 需要登录认证，仅 .cn 可用。
 * 支付回调复用 /api/orders/wxpay-notify（handlePaymentSuccess 已支持 part 全额支付直接进 ESCROW）。
 */
import { NextRequest, NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import { isCnSite, siteConfig } from "@/config/site";
import { prisma, createEscrowOrder } from "@/lib/escrow";
import { resolveEscrowSeller } from "@/lib/escrow-seller";
import { buildMiniPaySign, createMiniOrder, isConfigured } from "@/lib/wechat-pay";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(request: NextRequest) {
  if (!isCnSite()) {
    return NextResponse.json({ success: false, error: "SITE_NOT_SUPPORTED" }, { status: 404 });
  }

  try {
    const user = await getUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ success: false, error: "请先登录" }, { status: 401 });
    }

    const body = await request.json();
    const { partId, deliveryAddress } = body;

    if (!partId || typeof partId !== "string") {
      return NextResponse.json({ success: false, error: "缺少配件ID" }, { status: 400 });
    }

    const buyer = await prisma.user.findUnique({
      where: { id: user.id },
      select: { id: true, miniOpenid: true },
    });
    const openid = buyer?.miniOpenid;
    if (!openid) {
      return NextResponse.json(
        {
          success: false,
          error: "当前账号未关联小程序，无法发起支付",
          code: "MINI_OPENID_MISSING",
        },
        { status: 400 }
      );
    }

    const part = await prisma.part.findUnique({ where: { id: partId } });
    if (!part) {
      return NextResponse.json({ success: false, error: "配件不存在" }, { status: 404 });
    }

    const sellerId = await resolveEscrowSeller();
    if (!sellerId) {
      return NextResponse.json(
        {
          success: false,
          error: "担保交易卖家未配置（ESCROW_PLATFORM_SELLER_ID）",
          code: "PLATFORM_SELLER_NOT_CONFIGURED",
        },
        { status: 503 }
      );
    }

    const existing = await prisma.escrowOrder.findFirst({
      where: {
        partId,
        buyerId: user.id,
        paymentStatus: { in: ["pending", "pending_deposit", "paid", "escrow"] },
      },
    });
    if (existing) {
      return NextResponse.json(
        {
          success: false,
          error: "您已有一个进行中的配件担保订单",
          data: { orderId: existing.id, orderNo: existing.orderNo },
        },
        { status: 409 }
      );
    }

    const order = await createEscrowOrder({
      partId,
      buyerId: user.id,
      sellerId,
      amount: part.price,
      paymentMethod: "wechat",
      deliveryAddress,
      itemType: "part",
    });

    const paymentRecord = await prisma.paymentRecord.create({
      data: {
        orderId: order.id,
        paymentMethod: "wechat",
        amount: order.amount,
        status: "pending",
      },
    });

    if (!isConfigured()) {
      return NextResponse.json({
        success: true,
        data: {
          orderId: order.id,
          orderNo: order.orderNo,
          payParams: null,
          paid: false,
          amount: order.amount,
          platformFee: order.platformFee,
          sellerAmount: order.sellerAmount,
          itemType: "part" as const,
          note: "微信支付未配置，仅创建订单（生产环境将返回 payParams）",
        },
      });
    }

    // 回调必须落到担保订单处理器；缺省域名按站点派生，避免两站共用回调配置。
    const base = process.env.NEXT_PUBLIC_APP_URL || `https://${siteConfig.domains.primary}`;
    const notifyUrl = `${base}/api/orders/wxpay-notify`;
    const desc = `神雕农机配件-${part.nameZh}`.slice(0, 60);
    const { prepay_id } = await createMiniOrder(
      order.orderNo,
      Math.round(order.amount * 100),
      desc,
      openid,
      notifyUrl
    );
    const sign = buildMiniPaySign(prepay_id);
    const payParams = {
      timeStamp: sign.timeStamp,
      nonceStr: sign.nonceStr,
      package: sign.package,
      signType: sign.signType,
      paySign: sign.paySign,
    };

    await prisma.paymentRecord.update({
      where: { id: paymentRecord.id },
      data: { prepayId: prepay_id },
    });

    return NextResponse.json({
      success: true,
      data: {
        orderId: order.id,
        orderNo: order.orderNo,
        payParams,
        amount: order.amount,
        platformFee: order.platformFee,
        sellerAmount: order.sellerAmount,
        itemType: "part" as const,
      },
    });
  } catch (error: any) {
    console.error("[Escrow/CreateMini] 创建订单失败:", error);
    return NextResponse.json(
      { success: false, error: error?.message || "创建订单失败" },
      { status: 500 }
    );
  }
}
