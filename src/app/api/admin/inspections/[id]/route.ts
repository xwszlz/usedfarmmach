/**
 * 运营后台：送检单人工回填（F-07）
 * PATCH /api/admin/inspections/:id
 *
 * 🔴 仅 admin/super_admin；回填 5 字段（reportNo/reportImg/reportGrade/reportDate/reportOrg）。
 * 🔴 状态迁移必须过状态机：终态不可逆、仅 PENDING_SUBMIT/SUBMITTED 可取消。
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireRawListingAdmin } from "@/lib/raw-listing/admin-auth";
import {
  assertInspectionTransition,
  InspectionStateError,
  isInspectionStatus,
} from "@/lib/inspection/status-machine";

export const dynamic = "force-dynamic";

const BACKFILL_FIELDS = [
  "reportNo",
  "reportImg",
  "reportGrade",
  "reportDate",
  "reportOrg",
] as const;

const PATCH_SCHEMA = z
  .object({
    reportNo: z.string().trim().min(1).max(128).optional(),
    reportImg: z.string().trim().min(1).max(2048).optional(),
    reportGrade: z.string().trim().min(1).max(32).optional(),
    reportDate: z.coerce.date().optional(),
    reportOrg: z.string().trim().min(1).max(200).optional(),
    status: z.string().refine(isInspectionStatus, "非法送检状态").optional(),
  })
  .strict();

function noStore(res: NextResponse): NextResponse {
  res.headers.set("Cache-Control", "no-store");
  return res;
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const guard = await requireRawListingAdmin(request);
  if (!guard.ok) {
    return noStore(NextResponse.json(guard.body, { status: guard.status }));
  }

  const { id } = await params;

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return noStore(
      NextResponse.json({ success: false, error: "请求体不是合法 JSON", code: "VALIDATION_ERROR" }, { status: 400 })
    );
  }

  const parsed = PATCH_SCHEMA.safeParse(input);
  if (!parsed.success) {
    return noStore(
      NextResponse.json(
        { success: false, error: "回填字段不合法", code: "VALIDATION_ERROR" },
        { status: 400 }
      )
    );
  }

  const patch = parsed.data;
  const hasBackfill = BACKFILL_FIELDS.some((field) => patch[field] !== undefined);
  if (!hasBackfill && !patch.status) {
    return noStore(
      NextResponse.json({ success: false, error: "未提供任何可更新字段", code: "VALIDATION_ERROR" }, { status: 400 })
    );
  }

  try {
    const current = await prisma.inspectionSubmission.findUnique({ where: { id } });
    if (!current) {
      return noStore(NextResponse.json({ success: false, error: "送检单不存在", code: "NOT_FOUND" }, { status: 404 }));
    }

    // 有回填字段但未显式给状态 → 自动推进到 REPORT_READY；显式 status 则原样走状态机。
    const target = patch.status ?? (hasBackfill ? "REPORT_READY" : current.status);
    if (target !== current.status) {
      assertInspectionTransition(current.status, target);
    }

    const merged: Record<(typeof BACKFILL_FIELDS)[number], unknown> = {
      reportNo: current.reportNo,
      reportImg: current.reportImg,
      reportGrade: current.reportGrade,
      reportDate: current.reportDate,
      reportOrg: current.reportOrg,
    };
    for (const field of BACKFILL_FIELDS) {
      if (patch[field] !== undefined) merged[field] = patch[field];
    }

    if (target === "REPORT_READY" || target === "PUBLISHED") {
      const missing = BACKFILL_FIELDS.filter((field) => merged[field] === null || merged[field] === undefined || merged[field] === "");
      if (missing.length > 0) {
        return noStore(
          NextResponse.json(
            { success: false, error: `回填不完整：缺少 ${missing.join(", ")}`, code: "VALIDATION_ERROR" },
            { status: 400 }
          )
        );
      }
    }

    const updated = await prisma.inspectionSubmission.update({
      where: { id },
      data: {
        ...(patch.reportNo !== undefined ? { reportNo: patch.reportNo } : {}),
        ...(patch.reportImg !== undefined ? { reportImg: patch.reportImg } : {}),
        ...(patch.reportGrade !== undefined ? { reportGrade: patch.reportGrade } : {}),
        ...(patch.reportDate !== undefined ? { reportDate: patch.reportDate } : {}),
        ...(patch.reportOrg !== undefined ? { reportOrg: patch.reportOrg } : {}),
        status: target,
      },
    });

    return noStore(NextResponse.json({ success: true, data: updated }));
  } catch (e) {
    if (e instanceof InspectionStateError) {
      return noStore(NextResponse.json({ success: false, error: e.message, code: e.code }, { status: 409 }));
    }
    console.error("Failed to patch inspection submission:", e);
    return noStore(NextResponse.json({ success: false, error: "服务器内部错误", code: "INTERNAL_ERROR" }, { status: 500 }));
  }
}
