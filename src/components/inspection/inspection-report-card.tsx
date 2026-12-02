"use client";

import { translate } from "@/lib/i18n-runtime";
import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ShieldCheck, ClipboardCheck, AlertCircle } from "lucide-react";

interface InspectionItem {
  category: string;
  categoryLabel: string;
  items: { name: string; result: string; score: number; note?: string }[];
}

interface Report {
  id: string;
  inspectorName: string;
  inspectionOrg: string | null;
  inspectionDate: string;
  overallGrade: string;
  overallScore: number;
  inspectionItems: InspectionItem[];
  summary: string | null;
  recommendations: string | null;
  photos: string[];
  validUntil: string | null;
  /** 存量数据为 "published"；新链路状态见 Submission.status */
  status?: string;
}

interface Submission {
  id: string;
  status: string;
  reportNo: string | null;
  reportGrade: string | null;
  reportOrg: string | null;
  reportDate: string | null;
  createdAt: string;
}

/** 兼容存量 published + V1.0 的 5 态 + VOID；不新增字典键（字典禁区）。 */
const STATUS_LABELS: Record<string, { zh: string; en: string }> = {
  published: { zh: "已发布", en: "Published" },
  PENDING_SUBMIT: { zh: "待提交", en: "Pending submission" },
  SUBMITTED: { zh: "已提交", en: "Submitted" },
  INSPECTING: { zh: "检验中", en: "Inspecting" },
  REPORT_READY: { zh: "报告已出", en: "Report ready" },
  PUBLISHED: { zh: "已发布", en: "Published" },
  VOID: { zh: "已取消", en: "Cancelled" },
};

const STATUS_BADGE: Record<string, string> = {
  VOID: "bg-gray-100 text-gray-600",
  PUBLISHED: "bg-green-100 text-green-700",
  REPORT_READY: "bg-blue-100 text-blue-700",
};

function statusLabel(status: string | undefined, isZh: boolean): string | null {
  const entry = status ? STATUS_LABELS[status] : null;
  return entry ? (isZh ? entry.zh : entry.en) : null;
}

const GRADE_CONFIG: Record<string, { color: string; bg: string; label: string; labelEn: string }> = {
  A: { color: "text-green-700", bg: "bg-green-100", label: "优秀", labelEn: "Excellent" },
  B: { color: "text-blue-700", bg: "bg-blue-100", label: "良好", labelEn: "Good" },
  C: { color: "text-amber-700", bg: "bg-amber-100", label: "一般", labelEn: "Fair" },
  D: { color: "text-red-700", bg: "bg-red-100", label: "需维修", labelEn: "Needs Repair" },
};

export function InspectionReportCard({ productId, locale }: { productId: string; locale: string }) {
  const [reports, setReports] = useState<Report[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(false);

  const isZh = locale === "zh";

  useEffect(() => {
    async function fetchData() {
      try {
        const encodedId = encodeURIComponent(productId);
        const [reportsResult, submissionsResult] = await Promise.allSettled([
          fetch(`/api/inspection-reports?productId=${encodedId}`),
          // 鉴权接口：匿名访问（如买家详情页）会 403，直接忽略，不影响存量报告展示。
          fetch(`/api/inspections?productId=${encodedId}`, { cache: "no-store" }),
        ]);

        if (reportsResult.status === "fulfilled" && reportsResult.value.ok) {
          const data = await reportsResult.value.json();
          setReports((data.reports || []).filter((r: Report) => r.status !== "VOID"));
        }
        if (submissionsResult.status === "fulfilled" && submissionsResult.value.ok) {
          const data = await submissionsResult.value.json();
          setSubmissions(data.data || []);
        }
      } catch (e) {
        console.error("Failed to fetch inspection data:", e);
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, [productId]);

  if (loading) {
    return (
      <Card>
        <CardContent className="py-6 text-center text-sm text-gray-400">
          {translate("加载检验报告...", locale)}
        </CardContent>
      </Card>
    );
  }

  const latestSubmission = submissions[0];

  // VOID 不展示报告：只显示已取消状态（不回显任何报告字段）。
  if (latestSubmission?.status === "VOID") {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-gray-400" />
            {translate("设备检验报告", locale)}
            <Badge className={`${STATUS_BADGE.VOID} ml-2`}>{statusLabel("VOID", isZh)}</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-gray-500">
          {isZh ? "该送检已取消，报告不可用。" : "This inspection request was cancelled; no report is available."}
        </CardContent>
      </Card>
    );
  }

  // 尚无报告但有送检单：展示实时状态，避免详情页空白。
  if (reports.length === 0) {
    const label = statusLabel(latestSubmission?.status, isZh);
    if (!label) return null;
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ClipboardCheck className="h-5 w-5 text-primary-600" />
            {translate("设备检验报告", locale)}
            <Badge className={`${STATUS_BADGE[latestSubmission?.status || ""] || "bg-amber-100 text-amber-700"} ml-2`}>
              {label}
            </Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-gray-500">
          {isZh
            ? `送检单号：${latestSubmission.reportNo || latestSubmission.id}`
            : `Submission: ${latestSubmission.reportNo || latestSubmission.id}`}
        </CardContent>
      </Card>
    );
  }

  const latestReport = reports[0];
  const gradeConfig = GRADE_CONFIG[latestReport.overallGrade] || GRADE_CONFIG.C;
  const submissionLabel = statusLabel(latestSubmission?.status, isZh);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ClipboardCheck className="h-5 w-5 text-primary-600" />
          {translate("设备检验报告", locale)}
          <Badge className={`${gradeConfig.bg} ${gradeConfig.color} ml-2`}>
            {latestReport.overallGrade} - {isZh ? gradeConfig.label : gradeConfig.labelEn}
          </Badge>
          {submissionLabel && (
            <Badge className={`${STATUS_BADGE[latestSubmission?.status || ""] || "bg-gray-100 text-gray-700"}`}>
              {submissionLabel}
            </Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Score summary */}
        <div className="flex items-center gap-6">
          <div className="text-center">
            <div className={`text-3xl font-bold ${gradeConfig.color}`}>{latestReport.overallScore}</div>
            <div className="text-xs text-gray-500">{translate("综合评分", locale)}</div>
          </div>
          <div className="flex-1 space-y-1 text-sm">
            <div className="flex justify-between text-gray-600">
              <span>{translate("检验员", locale)}</span>
              <span className="font-medium">{latestReport.inspectorName}</span>
            </div>
            {latestReport.inspectionOrg && (
              <div className="flex justify-between text-gray-600">
                <span>{translate("检验机构", locale)}</span>
                <span className="font-medium">{latestReport.inspectionOrg}</span>
              </div>
            )}
            <div className="flex justify-between text-gray-600">
              <span>{translate("检验日期", locale)}</span>
              <span className="font-medium">
                {new Date(latestReport.inspectionDate).toLocaleDateString(isZh ? "zh-CN" : "en-US")}
              </span>
            </div>
            {latestReport.validUntil && (
              <div className="flex justify-between text-gray-600">
                <span>{translate("有效期至", locale)}</span>
                <span className="font-medium">
                  {new Date(latestReport.validUntil).toLocaleDateString(isZh ? "zh-CN" : "en-US")}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Summary */}
        {latestReport.summary && (
          <div className="rounded-lg bg-gray-50 p-3 text-sm text-gray-700">
            {latestReport.summary}
          </div>
        )}

        {/* Toggle detailed items */}
        <button
          onClick={() => setExpanded(!expanded)}
          className="text-sm font-medium text-primary-600 hover:text-primary-700"
        >
          {expanded
            ? translate("收起检测详情 ▲", locale)
            : translate("查看检测详情 ▼", locale)}
        </button>

        {/* Detailed inspection items */}
        {expanded && (
          <div className="space-y-4">
            {latestReport.inspectionItems.map((cat, idx) => (
              <div key={idx} className="rounded-lg border border-gray-200 p-3">
                <h4 className="mb-2 text-sm font-semibold text-gray-800">
                  {isZh ? cat.categoryLabel : cat.category}
                </h4>
                <div className="grid grid-cols-2 gap-2">
                  {cat.items.map((item, i) => (
                    <div key={i} className="flex items-center justify-between text-xs">
                      <span className="text-gray-600">{item.name}</span>
                      <div className="flex items-center gap-1">
                        <span className={`font-medium ${item.score >= 80 ? "text-green-600" : item.score >= 60 ? "text-amber-600" : "text-red-600"}`}>
                          {item.result}
                        </span>
                        <span className="text-gray-400">({item.score})</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}

            {/* Recommendations */}
            {latestReport.recommendations && (
              <div className="flex items-start gap-2 rounded-lg bg-amber-50 p-3">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <div className="text-sm text-amber-800">
                  <span className="font-medium">{translate("维修建议：", locale)}</span>
                  {latestReport.recommendations}
                </div>
              </div>
            )}

            {/* Multiple reports */}
            {reports.length > 1 && (
              <div className="border-t pt-3">
                <p className="mb-2 text-xs font-medium text-gray-500">
                  {isZh ? `共 ${reports.length} 份检验报告` : `${reports.length} reports total`}
                </p>
                {reports.slice(1).map((r, i) => (
                  <div key={r.id} className="flex items-center justify-between py-1 text-xs text-gray-600">
                    <span>{new Date(r.inspectionDate).toLocaleDateString(isZh ? "zh-CN" : "en-US")}</span>
                    <Badge className={`${GRADE_CONFIG[r.overallGrade]?.bg || "bg-gray-100"} ${GRADE_CONFIG[r.overallGrade]?.color || "text-gray-700"}`}>
                      {r.overallGrade} ({r.overallScore})
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
