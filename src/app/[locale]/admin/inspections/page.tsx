"use client";

import { useCallback, useEffect, useState } from "react";
import { useLocale } from "next-intl";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface Submission {
  id: string;
  productId: string;
  inspectorId: string;
  status: string;
  model: string;
  year: number;
  hours: number | null;
  country: string;
  reportNo: string | null;
  reportImg: string | null;
  reportGrade: string | null;
  reportDate: string | null;
  reportOrg: string | null;
  createdAt: string;
}

const EMPTY_FORM = {
  reportNo: "",
  reportImg: "",
  reportGrade: "",
  reportDate: "",
  reportOrg: "",
  status: "REPORT_READY",
};

export default function AdminInspectionsPage() {
  const locale = useLocale();
  const isZh = (locale || "en") === "zh";
  const [rows, setRows] = useState<Submission[]>([]);
  const [statuses, setStatuses] = useState<string[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const authHeaders = useCallback((): Record<string, string> => {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (typeof window !== "undefined") {
      try {
        const user = JSON.parse(localStorage.getItem("user") || "{}");
        if (user.token) headers.Authorization = `Bearer ${user.token}`;
      } catch {
        // 无本地登录态 → 由 API 返回 401
      }
    }
    return headers;
  }, []);

  const load = useCallback(async () => {
    setError("");
    try {
      const res = await fetch("/api/inspections?pageSize=100", {
        cache: "no-store",
        headers: authHeaders(),
      });
      if (!res.ok) {
        setError(isZh ? "加载失败：请确认管理员登录态" : "Failed to load: admin login required");
        return;
      }
      const json = await res.json();
      setRows(json.data || []);
      setStatuses(json.statuses || []);
    } catch (e) {
      console.error("Failed to load inspections:", e);
      setError(isZh ? "网络错误" : "Network error");
    }
  }, [authHeaders, isZh]);

  useEffect(() => {
    void load();
  }, [load]);

  const select = (row: Submission) => {
    setSelectedId(row.id);
    setForm({
      reportNo: row.reportNo || "",
      reportImg: row.reportImg || "",
      reportGrade: row.reportGrade || "",
      reportDate: row.reportDate ? row.reportDate.slice(0, 10) : "",
      reportOrg: row.reportOrg || "",
      status: row.status === "PUBLISHED" || row.status === "VOID" ? "PUBLISHED" : "REPORT_READY",
    });
    setError("");
  };

  const submit = async () => {
    if (!selectedId) return;
    setSaving(true);
    setError("");
    try {
      const body = {
        ...form,
        reportDate: form.reportDate ? new Date(form.reportDate).toISOString() : undefined,
      };
      const res = await fetch(`/api/admin/inspections/${selectedId}`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || (isZh ? "回填失败" : "Backfill failed"));
        return;
      }
      await load();
    } finally {
      setSaving(false);
    }
  };

  const cancel = async (id: string) => {
    setError("");
    const res = await fetch(`/api/inspections/${id}/cancel`, {
      method: "POST",
      headers: authHeaders(),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json.error || (isZh ? "取消失败" : "Cancel failed"));
      return;
    }
    await load();
  };

  return (
    <div className="container mx-auto space-y-6 p-6">
      <h1 className="text-2xl font-bold">
        {isZh ? "国际检验送检单" : "International Inspection Submissions"}
      </h1>
      {error && <p className="text-sm text-red-600">{error}</p>}

      <Card>
        <CardHeader>
          <CardTitle>{isZh ? "送检单列表" : "Submissions"}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-gray-500">
                <tr>
                  <th className="p-2">{isZh ? "产品 / 型号" : "Product / model"}</th>
                  <th className="p-2">Status</th>
                  <th className="p-2">{isZh ? "报告编号" : "Report no."}</th>
                  <th className="p-2">{isZh ? "操作" : "Actions"}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="border-t">
                    <td className="p-2">
                      {row.model} · {row.year} · {row.country}
                      <div className="text-xs text-gray-400">{row.productId}</div>
                    </td>
                    <td className="p-2">{row.status}</td>
                    <td className="p-2">{row.reportNo || "—"}</td>
                    <td className="p-2">
                      <Button variant="outline" size="sm" onClick={() => select(row)}>
                        {isZh ? "回填" : "Backfill"}
                      </Button>{" "}
                      {(row.status === "PENDING_SUBMIT" || row.status === "SUBMITTED") && (
                        <Button variant="destructive" size="sm" onClick={() => void cancel(row.id)}>
                          {isZh ? "取消" : "Cancel"}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length === 0 && (
              <p className="py-6 text-center text-sm text-gray-400">
                {isZh ? "暂无送检单" : "No submissions"}
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      {selectedId && (
        <Card>
          <CardHeader>
            <CardTitle>{isZh ? "回填检验结果" : "Backfill inspection result"}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 md:grid-cols-2">
            {(["reportNo", "reportImg", "reportGrade", "reportDate", "reportOrg"] as const).map((field) => (
              <label key={field} className="text-sm">
                {field}
                <Input
                  value={form[field]}
                  type={field === "reportDate" ? "date" : "text"}
                  onChange={(e) => setForm((prev) => ({ ...prev, [field]: e.target.value }))}
                />
              </label>
            ))}
            <label className="text-sm">
              status
              <select
                className="mt-1 w-full rounded border p-2"
                value={form.status}
                onChange={(e) => setForm((prev) => ({ ...prev, status: e.target.value }))}
              >
                {(statuses.length ? statuses : ["REPORT_READY", "PUBLISHED"]).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <div className="md:col-span-2">
              <Button onClick={() => void submit()} disabled={saving}>
                {saving ? (isZh ? "保存中…" : "Saving…") : isZh ? "保存" : "Save"}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
