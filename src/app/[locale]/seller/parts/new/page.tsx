"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useLocale } from "next-intl";
import { AlertCircle, ArrowLeft, CheckCircle, Loader2, Plus, Wrench, X } from "lucide-react";

interface CatalogGroup {
  id: string;
  code: string;
  nameZh: string;
  nameEn: string;
  partCount: number;
}

interface CatalogSubSystem {
  id: string;
  code: string;
  nameZh: string;
  nameEn: string;
  componentGroups: CatalogGroup[];
}

interface CatalogMachine {
  id: string;
  code: string;
  nameZh: string;
  nameEn: string;
  subSystems: CatalogSubSystem[];
}

type PartForm = {
  sku: string;
  nameZh: string;
  nameEn: string;
  brand: string;
  oemNumber: string;
  price: string;
  description: string;
};

const EMPTY_FORM: PartForm = {
  sku: "",
  nameZh: "",
  nameEn: "",
  brand: "",
  oemNumber: "",
  price: "",
  description: "",
};

const MAX_IMAGES = 12;

function collectAllGroups(nodes: CatalogMachine[]): CatalogGroup[] {
  return nodes.flatMap((machine) =>
    machine.subSystems.flatMap((subSystem) => subSystem.componentGroups)
  );
}

function isOtherGroup(group: CatalogGroup): boolean {
  const label = `${group.nameZh} ${group.nameEn}`.toLowerCase();
  return label.includes("其他") || label.includes("其它") || label.includes("other");
}

export default function NewSellerPartPage() {
  const locale = useLocale();
  const [catalog, setCatalog] = useState<CatalogMachine[]>([]);
  const [machineTypeId, setMachineTypeId] = useState("");
  const [subSystemId, setSubSystemId] = useState("");
  const [componentGroupId, setComponentGroupId] = useState("");
  const [form, setForm] = useState<PartForm>(EMPTY_FORM);
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ success: boolean; message: string } | null>(null);

  useEffect(() => {
    fetch("/api/parts/catalog")
      .then((r) => r.json())
      .then((d) => {
        if (d?.success && Array.isArray(d.data)) setCatalog(d.data);
      })
      .catch(() => {
        setResult({ success: false, message: "零部件分类加载失败，请刷新页面重试" });
      });
  }, []);

  const subSystems = useMemo(
    () => catalog.find((m) => m.id === machineTypeId)?.subSystems || [],
    [catalog, machineTypeId]
  );
  const rawGroups = useMemo(
    () => subSystems.find((s) => s.id === subSystemId)?.componentGroups || [],
    [subSystems, subSystemId]
  );
  const otherGroups = useMemo(() => collectAllGroups(catalog).filter(isOtherGroup), [catalog]);
  const groups = useMemo(() => {
    const list = [...rawGroups];
    const fallback = otherGroups[0];
    if (fallback && !list.some((g) => g.id === fallback.id)) {
      list.push({
        ...fallback,
        nameZh: `${fallback.nameZh || "其他"}（通用兜底）`,
      });
    }
    return list;
  }, [rawGroups, otherGroups]);

  const updateForm = (key: keyof PartForm, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).filter((f) => f.type.startsWith("image/"));
    setImageFiles((prev) => [...prev, ...files].slice(0, MAX_IMAGES));
    e.target.value = "";
  };

  const uploadToOss = async (file: File, folder: string, token: string): Promise<string> => {
    const signRes = await fetch("/api/oss/sign", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        folder,
        filename: file.name,
        contentType: file.type || "application/octet-stream",
      }),
    });
    if (!signRes.ok) {
      const errData = await signRes.json().catch(() => ({}));
      throw new Error(errData.error || `签名请求失败（HTTP ${signRes.status}）`);
    }
    const { uploadUrl, publicUrl } = await signRes.json();
    const putRes = await fetch(uploadUrl, {
      method: "PUT",
      body: file,
      headers: { "Content-Type": file.type || "application/octet-stream" },
    });
    if (!putRes.ok) throw new Error(`OSS 上传失败（HTTP ${putRes.status}）`);
    return publicUrl as string;
  };

  const handleSubmit = async () => {
    const missing: string[] = [];
    if (!form.sku.trim()) missing.push("SKU");
    if (!form.nameZh.trim()) missing.push("中文名称");
    if (!form.nameEn.trim()) missing.push("英文名称");
    if (!form.brand.trim()) missing.push("品牌");
    if (!componentGroupId) {
      missing.push(
        otherGroups.length > 0
          ? "零部件分类（可选“其他”）"
          : "零部件分类（目录暂无“其他”，请联系平台补充分类）"
      );
    }
    const price = Number(form.price);
    if (!Number.isFinite(price) || price <= 0) missing.push("价格");

    if (missing.length > 0) {
      setResult({
        success: false,
        message: `还差 ${missing.length} 项：${missing.join("、")}`,
      });
      return;
    }

    const token = localStorage.getItem("token");
    if (!token) {
      setResult({ success: false, message: "请先登录并完成卖家认证后再发布" });
      return;
    }

    setSubmitting(true);
    setResult(null);
    try {
      const folder = `uploads/parts/${Date.now()}`;
      const imageUrls: string[] = [];
      for (let i = 0; i < imageFiles.length; i++) {
        setResult({ success: false, message: `正在上传图片 ${i + 1}/${imageFiles.length}...` });
        imageUrls.push(await uploadToOss(imageFiles[i], folder, token));
      }

      setResult({ success: false, message: "正在提交零部件信息..." });
      const res = await fetch("/api/seller/parts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          sku: form.sku.trim(),
          nameZh: form.nameZh.trim(),
          nameEn: form.nameEn.trim(),
          brand: form.brand.trim(),
          oemNumber: form.oemNumber.trim(),
          componentGroupId,
          price,
          images: imageUrls,
          description: form.description.trim(),
        }),
      });
      const data = await res.json().catch(() => ({
        success: false,
        error: `服务器返回异常（HTTP ${res.status}）`,
      }));
      if (!res.ok || !data?.success) {
        setResult({ success: false, message: data?.error || `发布失败（HTTP ${res.status}）` });
        return;
      }

      setResult({
        success: true,
        message: `发布成功，SKU ${form.sku.trim()} 已直接上架，买家可在零部件列表查看。`,
      });
      setForm(EMPTY_FORM);
      setImageFiles([]);
      setMachineTypeId("");
      setSubSystemId("");
      setComponentGroupId("");
    } catch (err) {
      setResult({
        success: false,
        message: `发布失败：${err instanceof Error ? err.message : "未知错误"}`,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const inputCls =
    "w-full rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-900 outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-100";
  const labelCls = "mb-1.5 block text-sm font-medium text-gray-700";

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-900">
            <Wrench className="h-6 w-6 text-primary-600" /> 发布零部件
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            平台提供信息撮合与担保交易技术服务；发布后直接上架，无需平台审核。
          </p>
        </div>
        <Link
          href={`/${locale}/seller/products`}
          className="flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700"
        >
          <ArrowLeft className="h-4 w-4" /> 返回卖家中心
        </Link>
      </div>

      {result && (
        <div
          className={`mb-6 flex items-start gap-2 rounded-lg border px-4 py-3 text-sm ${
            result.success
              ? "border-green-200 bg-green-50 text-green-700"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          {result.success ? (
            <CheckCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
          )}
          <span>{result.message}</span>
        </div>
      )}

      <div className="space-y-6 rounded-xl border bg-white p-6 shadow-sm">
        <section>
          <h2 className="mb-4 text-base font-semibold text-gray-900">基本信息</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className={labelCls}>SKU *</label>
              <input className={inputCls} value={form.sku} onChange={(e) => updateForm("sku", e.target.value)} placeholder="如：JOHN-DEERE-AF-1234" />
            </div>
            <div>
              <label className={labelCls}>品牌 *</label>
              <input className={inputCls} value={form.brand} onChange={(e) => updateForm("brand", e.target.value)} placeholder="如：Donaldson" />
            </div>
            <div>
              <label className={labelCls}>中文名称 *</label>
              <input className={inputCls} value={form.nameZh} onChange={(e) => updateForm("nameZh", e.target.value)} placeholder="如：液压油滤芯" />
            </div>
            <div>
              <label className={labelCls}>英文名称 *</label>
              <input className={inputCls} value={form.nameEn} onChange={(e) => updateForm("nameEn", e.target.value)} placeholder="e.g. Hydraulic Filter" />
            </div>
            <div>
              <label className={labelCls}>OEM 号</label>
              <input className={inputCls} value={form.oemNumber} onChange={(e) => updateForm("oemNumber", e.target.value)} placeholder="选填" />
            </div>
            <div>
              <label className={labelCls}>价格（CNY）*</label>
              <input className={inputCls} type="number" min="0" step="0.01" value={form.price} onChange={(e) => updateForm("price", e.target.value)} placeholder="0.00" />
            </div>
          </div>
        </section>

        <section className="border-t pt-6">
          <h2 className="mb-4 text-base font-semibold text-gray-900">零部件分类</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className={labelCls}>机型 *</label>
              <select
                className={inputCls}
                value={machineTypeId}
                onChange={(e) => {
                  setMachineTypeId(e.target.value);
                  setSubSystemId("");
                  setComponentGroupId("");
                }}
              >
                <option value="">请选择机型</option>
                {catalog.map((m) => (
                  <option key={m.id} value={m.id}>{m.nameZh || m.nameEn}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>子系统 *</label>
              <select
                className={inputCls}
                value={subSystemId}
                disabled={!machineTypeId}
                onChange={(e) => {
                  setSubSystemId(e.target.value);
                  setComponentGroupId("");
                }}
              >
                <option value="">请选择子系统</option>
                {subSystems.map((s) => (
                  <option key={s.id} value={s.id}>{s.nameZh || s.nameEn}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>部件组 *</label>
              <select
                className={inputCls}
                value={componentGroupId}
                disabled={!subSystemId}
                onChange={(e) => setComponentGroupId(e.target.value)}
              >
                <option value="">请选择部件组</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>{g.nameZh || g.nameEn}</option>
                ))}
              </select>
            </div>
          </div>
          {otherGroups.length === 0 && (
            <p className="mt-2 text-xs text-amber-600">
              分类目录暂无“其他”兜底分类；若找不到合适部件组，请联系平台补充后再发布。
            </p>
          )}
        </section>

        <section className="border-t pt-6">
          <h2 className="mb-4 text-base font-semibold text-gray-900">图片与描述</h2>
          <label className="mb-2 flex w-fit cursor-pointer items-center gap-2 rounded-lg border border-dashed border-gray-300 px-4 py-3 text-sm text-gray-600 hover:border-primary-400 hover:text-primary-600">
            <Plus className="h-4 w-4" /> 选择图片（最多 {MAX_IMAGES} 张）
            <input type="file" accept="image/*" multiple className="hidden" onChange={handleImageSelect} />
          </label>
          {imageFiles.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {imageFiles.map((file, index) => (
                <span key={`${file.name}-${index}`} className="flex items-center gap-1 rounded-full bg-gray-100 px-3 py-1 text-xs text-gray-600">
                  {file.name}
                  <button
                    type="button"
                    onClick={() => setImageFiles((prev) => prev.filter((_, i) => i !== index))}
                    className="text-gray-400 hover:text-red-500"
                    aria-label="移除图片"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
          <div className="mt-4">
            <label className={labelCls}>描述</label>
            <textarea
              className={inputCls}
              rows={4}
              value={form.description}
              onChange={(e) => updateForm("description", e.target.value)}
              placeholder="选填：规格、适配机型、成色等"
            />
          </div>
        </section>

        <div className="flex items-center justify-end gap-3 border-t pt-6">
          <Link
            href={`/${locale}/seller/products`}
            className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50"
          >
            取消
          </Link>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={submitting}
            className="flex items-center gap-2 rounded-lg bg-primary-600 px-5 py-2 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            发布零部件
          </button>
        </div>
      </div>
    </div>
  );
}
