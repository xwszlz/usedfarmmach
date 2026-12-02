/**
 * V1.0 送检单取消（F-07）
 * POST /api/inspections/:id/cancel
 *
 * 🔴 只有 PENDING_SUBMIT / SUBMITTED 可取消；终态不可逆，VOID 不计入转化率分母。
 */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { canAccessInspectionProduct, getInspectionActor } from "@/lib/inspection/auth";
import {
  InspectionStateError,
  nextStatusForCancel,
} from "@/lib/inspection/status-machine";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await getInspectionActor(request);
    if (!actor) {
      return NextResponse.json({ success: false, error: "请先登录或提供小程序 key" }, { status: 401 });
    }

    const { id } = await params;
    const current = await prisma.inspectionSubmission.findUnique({
      where: { id },
      select: { productId: true, status: true },
    });
    if (!current) {
      return NextResponse.json({ success: false, error: "送检单不存在" }, { status: 404 });
    }
    if (!(await canAccessInspectionProduct(actor, current.productId))) {
      return NextResponse.json({ success: false, error: "无权操作该送检单" }, { status: 403 });
    }

    let target: string;
    try {
      target = nextStatusForCancel(current.status);
    } catch (e) {
      if (e instanceof InspectionStateError) {
        return NextResponse.json({ success: false, error: e.message, code: e.code }, { status: 409 });
      }
      throw e;
    }

    // 带原状态的 CAS 更新，防止并发重复取消 / 状态已推进后覆盖。
    const result = await prisma.inspectionSubmission.updateMany({
      where: { id, status: current.status },
      data: { status: target },
    });
    if (result.count !== 1) {
      return NextResponse.json({ success: false, error: "状态已变更，请刷新后重试" }, { status: 409 });
    }

    const updated = await prisma.inspectionSubmission.findUnique({ where: { id } });
    return NextResponse.json({ success: true, data: updated });
  } catch (e) {
    console.error("Failed to cancel inspection submission:", e);
    return NextResponse.json({ success: false, error: "服务器内部错误" }, { status: 500 });
  }
}
