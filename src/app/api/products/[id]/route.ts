import { NextRequest, NextResponse } from "next/server";
import { cnyToUsd, getUsdPerCny } from "@/lib/exchange-rate";
import { prisma } from "@/lib/db";
import { verifyToken, getTokenFromHeaders } from "@/lib/auth";
import { ArbitrageCalculator } from "@/lib/services/arbitrage-calculator";
import { cache, cacheKey } from "@/lib/cache";
import { stripContactFields } from "@/lib/pii";
import { checkProductEditPermission, describeEditDenial, canDeleteAnyProduct } from "@/lib/product-edit-auth";
import { contactEmailChanged } from "@/lib/products/contact-visibility";

/**
 * 缓存 key 前缀（v2）：v1 时期详情响应曾把卖家联系方式一起缓存/下发，
 * bump 前缀可让已存在的脏缓存一次性作废（旧键最多再活 300s 后自然过期）。
 */
const PRODUCT_CACHE_PREFIX = "product-v2";

// 联系方式必须经 GET /api/products/[id]/contact（需登录）读取。
// 详情接口是公开且可缓存的，P0-4 上线后 contact* 会有真实值，故写入缓存前与命中缓存后
// 都做一次剥离（stripContactFields 已抽到 @/lib/pii，与列表接口共用同一份清单）。

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    
    // 解析查询参数
    const includeArbitrage = searchParams.get("includeArbitrage") !== "false"; // 默认true
    const arbitrageQuantity = parseInt(searchParams.get("quantity") || "1", 10);

    // 缓存 key：按产品ID + 是否含套利，TTL 300 秒
    const cacheKeyString = cacheKey(
      PRODUCT_CACHE_PREFIX,
      `${id}${includeArbitrage ? ":arbitrage" : ""}`
    );
    const cached = await cache.get(cacheKeyString);
    if (cached) {
      // 命中缓存同样剥离一次：确保 v1 时期可能写入的脏数据（含联系方式）不会流出
      stripContactFields((cached as { data?: unknown } | null)?.data);
      return NextResponse.json(cached);
    }

    const product = await prisma.product.findUnique({
      where: { id },
      include: {
        brand: true,
        category: true,
        // 二级键 id 必填：(productId, sortOrder) 全库 116 组并列，缺稳定键时 ISR 重生成会换图。
        images: { orderBy: [{ sortOrder: "asc" as const }, { id: "asc" as const }] },
        videos: true,
        seller: { select: { id: true, companyName: true, country: true } },
        internationalPrices: {
          orderBy: { sourceDate: "desc" },
          take: 1,
        },
      },
    });

    if (!product || product.status !== "active") {
      const notFoundResponse = {
        success: false,
        error: "Product not found",
      };
      await cache.set(cacheKeyString, notFoundResponse, 60);
      return NextResponse.json(notFoundResponse, { status: 404 });
    }

    // 构建基本响应数据
    const responseData: any = { ...product };

    // 如果需要包含套利数据
    if (includeArbitrage) {
      try {
        const calculator = new ArbitrageCalculator();
        
        // 如果存在国际价格，使用最新的一条
        const latestInternationalPrice = product.internationalPrices?.[0];
        
        const arbitrageParams = {
          productId: id,
          quantity: arbitrageQuantity,
          // 可以传递国际价格和货币（如果存在）
          ...(latestInternationalPrice && latestInternationalPrice.priceForeignRaw !== null ? {
            foreignPrice: latestInternationalPrice.priceForeignRaw,
            foreignCurrency: latestInternationalPrice.currency as any,
          } : {})
        };

        const arbitrageResult = await calculator.calculateArbitrage(arbitrageParams);
        
        // 添加套利数据到响应
        responseData.arbitrage = arbitrageResult;
      } catch (arbitrageError) {
        console.warn("套利计算失败:", arbitrageError);
        // 套利计算失败时仍返回产品数据，但不包含套利信息
        responseData.arbitrage = {
          error: "套利计算失败",
          message: arbitrageError instanceof Error ? arbitrageError.message : "未知错误"
        };
      }
    }

    // 写入缓存之前剥离联系方式：缓存里存的必须是干净数据（登录态/匿名态不会串味）
    stripContactFields(responseData);

    const detailResponse = { 
      success: true, 
      data: responseData 
    };
    await cache.set(cacheKeyString, detailResponse, 300);
    return NextResponse.json(detailResponse);
  } catch (error) {
    console.error("Product detail error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}

/**
 * DELETE: 删除产品
 * 权限（2026-10-29 调整）：产品 owner（自己发错了可以删）或 admin / super_admin / editor
 * 同时清理关联的图片和视频记录；若存在关联业务记录（询盘/合同/托管单等）返回 409 并提示改为归档
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const token = getTokenFromHeaders(request.headers);
  if (!token) {
    return NextResponse.json({ success: false, error: "未登录" }, { status: 401 });
  }
  const payload = verifyToken(token);
  if (!payload) {
    return NextResponse.json({ success: false, error: "Token 无效" }, { status: 401 });
  }

  try {
    const { id } = await params;

    const existing = await prisma.product.findUnique({
      where: { id },
      select: { id: true, modelName: true, sellerId: true },
    });
    if (!existing) {
      return NextResponse.json({ success: false, error: "产品不存在" }, { status: 404 });
    }

    // owner 直接放行；非 owner 才需要查角色（editor / admin / super_admin）
    const isOwner = existing.sellerId === payload.userId;
    if (!isOwner) {
      const actor = await prisma.user.findUnique({
        where: { id: payload.userId },
        select: { role: true },
      });
      if (!canDeleteAnyProduct(actor?.role)) {
        return NextResponse.json(
          { success: false, error: "无权限删除产品（如需下架请把状态改为归档）" },
          { status: 403 }
        );
      }
    }

    // 关联业务记录预检（纯只读，绝不删除任何业务数据）。
    // 仅“必填关系”（productId String，Prisma 对必填关系默认 onDelete: Restrict）会阻塞删除，共 6 类：
    //   Inquiry / Auction / ElectronicContract / EscrowOrder / Warranty / MaintenanceRecord
    // 已知的非阻塞项，请勿再加回预检：
    //   - LoanApplication(schema L1125)、GovMachineryData(L1248) 的 productId 是可选(String?)，
    //     Prisma 对可选关系默认 onDelete: SetNull（DDL: ON DELETE SET NULL），删除产品时会置空而非阻塞。
    //   - ProductImage / ProductVideo / InternationalPrice 等为 Cascade，不阻塞（且前 3 者已在下方事务手动清理）。
    // 预检属“尽力而为”的友好提示：若预检自身出错，直接跳过预检、照常执行原有删除事务，
    // 以保证“预检不可用 == 改动前行为”（不引入新的失败路径）。
    try {
      const [
        inquiryCount,
        auctionCount,
        contractCount,
        escrowOrderCount,
        warrantyCount,
        maintenanceCount,
      ] = await Promise.all([
        prisma.inquiry.count({ where: { productId: id } }),
        prisma.auction.count({ where: { productId: id } }),
        prisma.electronicContract.count({ where: { productId: id } }),
        prisma.escrowOrder.count({ where: { productId: id } }),
        prisma.warranty.count({ where: { productId: id } }),
        prisma.maintenanceRecord.count({ where: { productId: id } }),
      ]);

      const relatedLabels: Array<{ model: string; label: string; count: number }> = [
        { model: "Inquiry", label: "询价", count: inquiryCount },
        { model: "Auction", label: "拍卖", count: auctionCount },
        { model: "ElectronicContract", label: "电子合同", count: contractCount },
        { model: "EscrowOrder", label: "托管订单", count: escrowOrderCount },
        { model: "Warranty", label: "质保", count: warrantyCount },
        { model: "MaintenanceRecord", label: "维保记录", count: maintenanceCount },
      ];
      const blockers = relatedLabels.filter((item) => item.count > 0);

      if (blockers.length > 0) {
        const detail = blockers.map((item) => `${item.label} ${item.count} 条`).join("、");
        return NextResponse.json(
          {
            success: false,
            code: "HAS_RELATED_RECORDS",
            error: `该产品存在关联业务记录，无法删除：${detail}。请先处理这些记录；若只是想让它不在站上显示，请把「状态」改为「归档」后保存。`,
            blockers,
          },
          { status: 409 }
        );
      }
    } catch (precheckError) {
      // 预检失败不应阻塞删除：降级为改动前行为（跳过预检，直接尝试删除）
      console.warn("Product delete related-records precheck failed, skip precheck:", precheckError);
    }

    // 删除关联数据（级联或手动）
    await prisma.$transaction([
      prisma.productImage.deleteMany({ where: { productId: id } }),
      prisma.productVideo.deleteMany({ where: { productId: id } }),
      prisma.internationalPrice.deleteMany({ where: { productId: id } }),
      prisma.product.delete({ where: { id } }),
    ]);

    // 清除缓存（必须用与 GET 相同的 key 前缀，否则失效逻辑会打空）
    await cache.del(cacheKey(PRODUCT_CACHE_PREFIX, id));
    await cache.del(cacheKey(PRODUCT_CACHE_PREFIX, `${id}:arbitrage`));

    return NextResponse.json({
      success: true,
      message: `产品「${existing.modelName}」已删除`,
    });
  } catch (error) {
    console.error("Product delete error:", error);
    const errCode = (error as any)?.code;
    // P2003：数据库外键约束失败 —— 说明仍有未预检到的关联记录引用该产品
    if (errCode === "P2003") {
      return NextResponse.json(
        {
          success: false,
          code: "FK_CONSTRAINT",
          error: "该产品仍被关联记录引用，数据库外键约束拒绝了删除。请先处理相关业务记录后再试。",
        },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { success: false, code: errCode ?? "UNKNOWN", error: "删除失败" },
      { status: 500 }
    );
  }
}

/**
 * PATCH: 编辑产品（admin / super_admin / editor 可操作）
 * 支持修改：modelName, year, workingHours, baleCount, condition, priceCny, location, descriptionZh, brandId, categoryId, status
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const token = getTokenFromHeaders(request.headers);
  if (!token) {
    return NextResponse.json({ success: false, error: "未登录" }, { status: 401 });
  }
  const payload = verifyToken(token);
  if (!payload) {
    return NextResponse.json({ success: false, error: "Token 无效" }, { status: 401 });
  }

  const { id } = await params;

  // 2026-10-29：编辑权限由「只认 admin/editor」放宽为「owner 或 editor/admin」
  const permission = await checkProductEditPermission(payload.userId, id);
  if (permission.outcome === "not_found") {
    return NextResponse.json({ success: false, error: describeEditDenial(permission) }, { status: 404 });
  }
  if (!permission.allowed) {
    return NextResponse.json({ success: false, error: describeEditDenial(permission) }, { status: 403 });
  }

  try {
    const body = await request.json();

    const updateData: Record<string, unknown> = {};

    if (body.modelName !== undefined) updateData.modelName = String(body.modelName);
    if (body.year !== undefined) updateData.year = Number(body.year);
    if (body.workingHours !== undefined) updateData.workingHours = body.workingHours === null ? null : Number(body.workingHours);
    if (body.baleCount !== undefined) updateData.baleCount = body.baleCount === null ? null : Number(body.baleCount);
    if (body.condition !== undefined) updateData.condition = String(body.condition);
    if (body.priceCny !== undefined) {
      const priceCny = Number(body.priceCny);
      updateData.priceCny = priceCny;
      updateData.priceUsd = cnyToUsd(priceCny, await getUsdPerCny());
    }
    if (body.location !== undefined) updateData.location = String(body.location);
    if (body.descriptionZh !== undefined) updateData.descriptionZh = body.descriptionZh === null ? null : String(body.descriptionZh);
    if (body.brandId !== undefined) updateData.brandId = String(body.brandId);
    if (body.categoryId !== undefined) updateData.categoryId = String(body.categoryId);
    if (body.status !== undefined) updateData.status = String(body.status);
    // 规范化新字段
    if (body.enginePower !== undefined) updateData.enginePower = body.enginePower === null ? null : Number(body.enginePower);
    if (body.engineType !== undefined) updateData.engineType = body.engineType === null ? null : String(body.engineType);
    if (body.driveSystem !== undefined) updateData.driveSystem = body.driveSystem === null ? null : String(body.driveSystem);
    if (body.overallLength !== undefined) updateData.overallLength = body.overallLength === null ? null : Number(body.overallLength);
    if (body.overallWidth !== undefined) updateData.overallWidth = body.overallWidth === null ? null : Number(body.overallWidth);
    if (body.overallHeight !== undefined) updateData.overallHeight = body.overallHeight === null ? null : Number(body.overallHeight);
    if (body.netWeight !== undefined) updateData.netWeight = body.netWeight === null ? null : Number(body.netWeight);
    if (body.mainConfig !== undefined) updateData.mainConfig = body.mainConfig === null ? null : String(body.mainConfig);
    if (body.priceMode !== undefined) updateData.priceMode = String(body.priceMode);
    if (body.tradeTerm !== undefined) updateData.tradeTerm = String(body.tradeTerm);
    if (body.tradePort !== undefined) updateData.tradePort = body.tradePort === null ? null : String(body.tradePort);
    if (body.standardDescriptionEn !== undefined) updateData.standardDescriptionEn = body.standardDescriptionEn === null ? null : String(body.standardDescriptionEn);
    // 员工分包留资：编辑页可写入负责人联系方式
    if (body.contactName !== undefined) updateData.contactName = body.contactName === null ? null : String(body.contactName);
    if (body.contactPhone !== undefined) updateData.contactPhone = body.contactPhone === null ? null : String(body.contactPhone);
    if (body.contactWechat !== undefined) updateData.contactWechat = body.contactWechat === null ? null : String(body.contactWechat);
    if (body.contactEmail !== undefined) {
      const nextEmail = body.contactEmail === null ? null : String(body.contactEmail);
      updateData.contactEmail = nextEmail;
      // 改邮箱必须作废旧验证，否则可通过「验证 A → 改成 B」绕过验证公开展示 B
      const before = await prisma.product.findUnique({
        where: { id },
        select: { contactEmail: true },
      });
      if (contactEmailChanged(before?.contactEmail, nextEmail)) {
        updateData.contactEmailVerifiedAt = null;
        updateData.contactEmailVerifySentAt = null;
      }
    }

    if (Object.keys(updateData).length === 0) {
      return NextResponse.json({ success: false, error: "没有需要更新的字段" }, { status: 400 });
    }

    const updated = await prisma.product.update({
      where: { id },
      data: updateData,
    });

    await cache.del(cacheKey(PRODUCT_CACHE_PREFIX, id));
    await cache.del(cacheKey(PRODUCT_CACHE_PREFIX, `${id}:arbitrage`));

    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    console.error("Product update error:", error);
    return NextResponse.json(
      { success: false, error: "更新失败" },
      { status: 500 }
    );
  }
}