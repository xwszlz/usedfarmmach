"use client";

/**
 * 持牌拍卖机构自助入驻页（A1）
 *
 * 两站共用 [locale] 路由，.com / .cn 能力一致。
 * 提交后固定 PENDING；页面明确告知「待平台核验」，不暗示平台自身持牌或已可开拍。
 */
import { useState } from "react";
import Link from "next/link";
import { useLocale } from "next-intl";
import { useTr } from "@/lib/i18n-tr";

const inputCls =
  "w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500";
const labelCls = "block text-xs font-medium text-gray-500 mb-1";

interface FormState {
  name: string;
  licenseNo: string;
  unifiedCreditCode: string;
  licenseAuthority: string;
  licenseValidTo: string;
  contactName: string;
  contactPhone: string;
  licenseFileUrl: string;
  remark: string;
}

const EMPTY_FORM: FormState = {
  name: "",
  licenseNo: "",
  unifiedCreditCode: "",
  licenseAuthority: "",
  licenseValidTo: "",
  contactName: "",
  contactPhone: "",
  licenseFileUrl: "",
  remark: "",
};

export default function AgencyApplyPage() {
  const locale = useLocale();
  const tr = useTr();
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const update = (key: keyof FormState, value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/auction-agencies/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        if (json?.code === "LOGIN_REQUIRED" || json?.code === "INVALID_TOKEN") {
          setError(tr("请先登录后再提交入驻申请"));
        } else {
          setError(json?.error || tr("入驻申请提交失败，请稍后再试"));
        }
        return;
      }
      setSuccess(`${tr("申请已提交，待平台核验")}（${json.data.name} / ${json.data.licenseNo}）`);
      setForm(EMPTY_FORM);
    } catch {
      setError(tr("入驻申请提交失败，请稍后再试"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-gray-50 px-4 py-10">
      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{tr("持牌拍卖机构自助入驻")}</h1>
          <p className="mt-2 text-sm leading-relaxed text-gray-500">
            {tr("真实拍卖业务由合作持牌机构依法开展，佣金归机构；平台仅提供流量、技术与撮合服务。")}
          </p>
          <p className="mt-1 text-sm leading-relaxed text-gray-500">
            {tr("提交资料后由平台人工核验；核验通过且机构状态为合作中，并满足全站总闸条件后，方可参与真实拍卖。")}
          </p>
        </div>

        <div className="rounded-xl border-l-4 border-blue-500 bg-blue-50 px-4 py-3 text-sm text-blue-900">
          <p className="font-semibold">{tr("提交后状态：待平台核验")}</p>
          <p className="mt-1">
            {tr("提交申请不代表已获准开拍；资质经平台人工核验且机构状态为合作中，并通过全站总闸后，方可参与真实拍卖。")}
          </p>
        </div>

        <form onSubmit={submit} className="space-y-5 rounded-xl border bg-white p-6 shadow-sm">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="md:col-span-2">
              <label className={labelCls}>{tr("机构法定全称")} *</label>
              <input className={inputCls} value={form.name} onChange={(e) => update("name", e.target.value)} required />
            </div>
            <div>
              <label className={labelCls}>{tr("《拍卖经营批准证书》编号")} *</label>
              <input
                className={inputCls}
                value={form.licenseNo}
                onChange={(e) => update("licenseNo", e.target.value)}
                required
              />
            </div>
            <div>
              <label className={labelCls}>{tr("统一社会信用代码")} *</label>
              <input
                className={inputCls}
                value={form.unifiedCreditCode}
                onChange={(e) => update("unifiedCreditCode", e.target.value)}
                maxLength={18}
                required
              />
            </div>
            <div>
              <label className={labelCls}>{tr("发证机关")} *</label>
              <input
                className={inputCls}
                value={form.licenseAuthority}
                onChange={(e) => update("licenseAuthority", e.target.value)}
                required
              />
            </div>
            <div>
              <label className={labelCls}>{tr("证书有效期至")} *</label>
              <input
                type="date"
                className={inputCls}
                value={form.licenseValidTo}
                onChange={(e) => update("licenseValidTo", e.target.value)}
                required
              />
            </div>
            <div>
              <label className={labelCls}>{tr("对接联系人")} *</label>
              <input
                className={inputCls}
                value={form.contactName}
                onChange={(e) => update("contactName", e.target.value)}
                required
              />
            </div>
            <div>
              <label className={labelCls}>{tr("联系电话")} *</label>
              <input
                type="tel"
                className={inputCls}
                value={form.contactPhone}
                onChange={(e) => update("contactPhone", e.target.value)}
                required
              />
            </div>
            <div className="md:col-span-2">
              <label className={labelCls}>{tr("证书扫描件（自有 OSS 地址或站内相对路径）")} *</label>
              <input
                className={inputCls}
                value={form.licenseFileUrl}
                onChange={(e) => update("licenseFileUrl", e.target.value)}
                placeholder="/uploads/auction-agency/license.pdf"
                required
              />
            </div>
            <div className="md:col-span-2">
              <label className={labelCls}>{tr("申请理由（选填）")}</label>
              <textarea
                className={inputCls}
                rows={3}
                value={form.remark}
                onChange={(e) => update("remark", e.target.value)}
              />
            </div>
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}
          {success && <p className="text-sm text-green-700">{success}</p>}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-[#1E40AF] px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-800 disabled:opacity-50"
            >
              {submitting ? tr("提交中…") : tr("提交申请")}
            </button>
            <Link
              href={`/${locale}/auctions`}
              className="text-sm text-gray-500 underline-offset-2 hover:text-gray-700 hover:underline"
            >
              {tr("返回拍卖频道")}
            </Link>
          </div>
        </form>
      </div>
    </main>
  );
}
