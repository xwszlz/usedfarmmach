/**
 * V1.0 国际检验送检单 API（F-03/F-04/F-05）
 *
 * GET  /api/inspections?productId=xxx[&status=xxx] — 卖家本人/admin/super_admin/小程序 key，DB 直读实时
 * POST /api/inspections                            — zod strict 白名单校验后创建送检单
 *
 * 🔴 不实现 /api/inspections/public（那是 V1.1 F-12）。
 * 🔴 请求体只接受 productId/model/year/hours/country；多一个字段即 400 + PII 审计告警。
 */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { canAccessInspectionProduct, getInspectionActor, isInspectionAdmin } from "@/lib/inspection/auth";
import { parseInspectionPii } from "@/lib/inspection/pii-whitelist";
import { INSPECTION_STATUSES, isInspectionStatus } from "@/lib/inspection/status-machine";

export const dynamic = "force-dynamic";

function noStore(res: NextResponse): NextResponse {
  res.headers.set("Cache-Control", "no-store");
  return res;
}

export async function GET(request: NextRequest) {
  try {
    const actor = await getInspectionActor(request);
    if (!actor) {
      return noStore(NextResponse.json({ success: false, error: "请先登录或提供小程序 key" }, { status: 401 }));
    }

    const url = new URL(request.url);
    const productId = url.searchParams.get("productId")?.trim() || null;
    const statusParam = url.searchParams.get("status")?.trim();
    const status = statusParam && isInspectionStatus(statusParam) ? statusParam : null;

    if (productId) {
      if (!(await canAccessInspectionProduct(actor, productId))) {
        return noStore(NextResponse.json({ success: false, error: "无权查看该产品的送检单" }, { status: 403 }));
      }
    } else if (!isInspectionAdmin(actor) && actor.kind !== "mini") {
      return noStore(NextResponse.json({ success: false, error: "缺少 productId 参数" }, { status: 400 }));
    }

    const page = Math.max(1, parseInt(url.searchParams.get("page") ?? "1", 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(url.searchParams.get("pageSize") ?? "50", 10) || 50));
    const where = {
      ...(productId ? { productId } : {}),
      ...(status ? { status } : {}),
    };

    const [data, total] = await Promise.all([
      prisma.inspectionSubmission.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.inspectionSubmission.count({ where }),
    ]);

    return noStore(
      NextResponse.json({
        success: true,
        data,
        total,
        page,
        pageSize,
        statuses: INSPECTION_STATUSES,
      })
    );
  } catch (e) {
    console.error("Failed to list inspection submissions:", e);
    return noStore(NextResponse.json({ success: false, error: "服务器内部错误" }, { status: 500 }));
  }
}

export async function POST(request: NextRequest) {
  try {
    const actor = await getInspectionActor(request);
    if (!actor) {
      return NextResponse.json({ success: false, error: "请先登录或提供小程序 key" }, { status: 401 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ success: false, error: "请求体不是合法 JSON" }, { status: 400 });
    }

    const parsed = await parseInspectionPii(body, actor.kind === "user" ? actor.id : "miniapp");
    if (!parsed.ok) {
      return NextResponse.json(
        { success: false, error: parsed.error, code: "PII_WHITELIST_VIOLATION", rejectedKeys: parsed.rejectedKeys },
        { status: 400 }
      );
    }

    const product = await prisma.product.findUnique({
      where: { id: parsed.data.productId },
      select: { id: true, sellerId: true },
    });
    if (!product) {
      return NextResponse.json({ success: false, error: "产品不存在" }, { status: 404 });
    }
    if (!(await canAccessInspectionProduct(actor, product.id))) {
      return NextResponse.json({ success: false, error: "无权为该产品提交送检" }, { status: 403 });
    }

    const submission = await prisma.inspectionSubmission.create({
      data: {
        productId: parsed.data.productId,
        // 小程序 key 是无用户态调用，提交人落固定哨兵值（不落任何 PII）。
        inspectorId: actor.kind === "user" ? actor.id : "miniapp",
        status: "PENDING_SUBMIT",
        model: parsed.data.model,
        year: parsed.data.year,
        hours: parsed.data.hours ?? null,
        country: parsed.data.country,
      },
    });

    return NextResponse.json({ success: true, data: submission }, { status: 201 });
  } catch (e) {
    console.error("Failed to create inspection submission:", e);
    return NextResponse.json({ success: false, error: "服务器内部错误" }, { status: 500 });
  }
}
