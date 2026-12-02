"use client";

import { useState, useEffect } from "react";
import { useLocale } from "next-intl";
import { formatCny } from "@/lib/rtl/format";

interface Rental {
  id: string;
  ownerId?: string;
  rentalType: string;
  pricePerDay: number | null;
  pricePerMonth: number | null;
  pricePerYear: number | null;
  deposit: number | null;
  minRentalPeriod: number | null;
  maxRentalPeriod: number | null;
  deliveryAvailable: boolean;
  deliveryFee: number | null;
  status: string;
  createdAt: string;
  product: {
    id: string;
    modelName: string;
    year: number;
    workingHours: number | null;
    condition: string;
    location: string;
    enginePower: number | null;
    brand: { nameZh: string; nameEn: string };
    images: { url: string }[];
    /** F-08 线下成交联系方式：服务端仅在登录时返回。 */
    contactName?: string | null;
    contactPhone?: string | null;
    contactWechat?: string | null;
    contactEmail?: string | null;
    contactEmailPublic?: boolean;
  };
}

const STATUS_LABEL: Record<string, { zh: string; en: string }> = {
  available: { zh: "可租", en: "Available" },
  rented: { zh: "已租出 · 线下成交中", en: "Rented · Offline deal" },
  completed: { zh: "已完成", en: "Completed" },
};

/** 客户端登录态：服务端也凭同一 token 决定是否下发联系方式（PII 边界）。 */
function getClientToken(): string | null {
  if (typeof window === "undefined") return null;
  const local = window.localStorage.getItem("token");
  if (local) return local;
  const m = document.cookie.match(/token=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

function authHeaders(): Record<string, string> {
  const token = getClientToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export default function RentalsClient({ site }: { site: "com" | "cn" }) {
  const locale = useLocale();
  const isZh = locale === "zh";
  const [rentals, setRentals] = useState<Rental[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState("");
  const [statusFilter, setStatusFilter] = useState("available");
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [publishForm, setPublishForm] = useState({
    productId: "",
    rentalType: "daily",
    price: "",
    deposit: "",
    minRentalPeriod: "",
    deliveryAvailable: false,
  });

  const rentalTypes = [
    { value: "daily", label: isZh ? "日租" : "Daily" },
    { value: "monthly", label: isZh ? "月租" : "Monthly" },
    { value: "yearly", label: isZh ? "年租" : "Yearly" },
  ];

  const fetchRentals = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ status: statusFilter });
      if (filterType) params.set("type", filterType);
      const res = await fetch(`/api/rentals?${params.toString()}`, { headers: authHeaders() });
      if (res.ok) {
        const data = await res.json();
        setRentals(data.rentals || []);
      } else if (res.status === 403) {
        setRentals([]);
      }
    } catch (e) {
      console.error("Failed to fetch rentals:", e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setIsLoggedIn(!!getClientToken());
    if (site === "cn") void fetchRentals();
    else setLoading(false);
    // 筛选条件与站点变化时重新拉取（SITE 边界：.com 不读境内租赁数据）。
  }, [filterType, statusFilter, site]);

  const getTypeLabel = (type: string) => {
    const found = rentalTypes.find((t) => t.value === type);
    return found ? found.label : type;
  };

  /** 金额：Intl.NumberFormat(locale) + bidi isolate，RTL 下不串位。 */
  const getPriceDisplay = (rental: Rental) => {
    if (rental.rentalType === "daily" && rental.pricePerDay) {
      return { price: formatCny(rental.pricePerDay, locale), unit: isZh ? "/天" : "/day" };
    }
    if (rental.rentalType === "monthly" && rental.pricePerMonth) {
      return { price: formatCny(rental.pricePerMonth, locale), unit: isZh ? "/月" : "/month" };
    }
    if (rental.rentalType === "yearly" && rental.pricePerYear) {
      return { price: formatCny(rental.pricePerYear, locale), unit: isZh ? "/年" : "/year" };
    }
    return { price: isZh ? "面议" : "Negotiable", unit: "" };
  };

  /** 发布租赁：调现有 POST /api/rentals；无支付字段，不关联任何支付单。 */
  const publish = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    if (!getClientToken()) {
      setNotice(isZh ? "请先登录后再发布租赁信息" : "Please sign in to publish a rental listing");
      return;
    }
    const price = Number(publishForm.price) || null;
    const payload = {
      productId: publishForm.productId.trim(),
      rentalType: publishForm.rentalType,
      pricePerDay: publishForm.rentalType === "daily" ? price : null,
      pricePerMonth: publishForm.rentalType === "monthly" ? price : null,
      pricePerYear: publishForm.rentalType === "yearly" ? price : null,
      deposit: publishForm.deposit ? Number(publishForm.deposit) : null,
      minRentalPeriod: publishForm.minRentalPeriod ? Number(publishForm.minRentalPeriod) : null,
      deliveryAvailable: publishForm.deliveryAvailable,
    };
    try {
      const res = await fetch("/api/rentals", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok) {
        setNotice(isZh ? "发布成功，租赁为线下成交，平台不代收款项" : "Published. Deals are settled offline; the platform does not collect payments.");
        setPublishForm({ productId: "", rentalType: "daily", price: "", deposit: "", minRentalPeriod: "", deliveryAvailable: false });
        void fetchRentals();
      } else {
        setNotice(data.error || (isZh ? "发布失败" : "Publish failed"));
      }
    } catch {
      setNotice(isZh ? "网络错误" : "Network error");
    }
  };

  /** 线下成交回填：状态机由服务端强制校验（available → rented → completed）。 */
  const updateStatus = async (rental: Rental, next: string) => {
    setNotice(null);
    try {
      const res = await fetch(`/api/rentals/${rental.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ status: next }),
      });
      const data = await res.json();
      if (res.ok) {
        setNotice(isZh ? "线下成交状态已更新" : "Offline deal status updated");
        void fetchRentals();
      } else {
        setNotice(data.error || (isZh ? "状态更新失败" : "Status update failed"));
      }
    } catch {
      setNotice(isZh ? "网络错误" : "Network error");
    }
  };

  if (site !== "cn") {
    return (
      <div className="min-h-screen bg-gray-50 py-8">
        <div className="mx-auto max-w-6xl px-4">
          <h1 className="mb-2 text-3xl font-bold text-gray-900">{isZh ? "农机租赁" : "Machinery Rental"}</h1>
          <p className="text-gray-600">
            {isZh ? "租赁服务仅在中国站提供（线下成交，平台不代收款项）" : "Rental listings are only available on the CN site (offline settlement only)."}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 py-8">
      <div className="mx-auto max-w-6xl px-4">
        <h1 className="mb-2 text-3xl font-bold text-gray-900">
          {isZh ? "农机租赁" : "Machinery Rental"}
        </h1>
        <p className="mb-8 text-gray-600">
          {isZh
            ? "灵活租赁方案 · 日租/月租/年租 · 含配送 · 线下成交（平台不代收款项）"
            : "Flexible rental options · Daily / Monthly / Yearly · Delivery available · Offline settlement only"}
        </p>

        {notice && <p className="mb-4 rounded-lg bg-blue-50 px-4 py-2 text-sm text-blue-800">{notice}</p>}

        {/* F-08 发布入口：登录后用自有产品发布；押金仅信息字段，不接支付 */}
        <form
          onSubmit={publish}
          className="mb-6 grid grid-cols-1 gap-3 rounded-lg border bg-white p-4 md:grid-cols-5"
        >
          <input
            className="rounded border px-3 py-2 text-sm md:col-span-2"
            placeholder={isZh ? "产品 ID（须为自己发布的产品）" : "Product ID (must be your own)"}
            value={publishForm.productId}
            onChange={(e) => setPublishForm((f) => ({ ...f, productId: e.target.value }))}
            required
          />
          <select
            className="rounded border px-3 py-2 text-sm"
            value={publishForm.rentalType}
            onChange={(e) => setPublishForm((f) => ({ ...f, rentalType: e.target.value }))}
          >
            {rentalTypes.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
          <input
            className="rounded border px-3 py-2 text-sm"
            type="number"
            min="0"
            placeholder={isZh ? "租金" : "Price"}
            value={publishForm.price}
            onChange={(e) => setPublishForm((f) => ({ ...f, price: e.target.value }))}
          />
          <input
            className="rounded border px-3 py-2 text-sm"
            type="number"
            min="0"
            placeholder={isZh ? "押金（仅信息）" : "Deposit (info only)"}
            value={publishForm.deposit}
            onChange={(e) => setPublishForm((f) => ({ ...f, deposit: e.target.value }))}
          />
          <button
            type="submit"
            className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            {isZh ? "发布租赁" : "Publish rental"}
          </button>
        </form>

        {/* Type / status filter */}
        <div className="mb-6 flex flex-wrap gap-2">
          {rentalTypes.map((t) => (
            <button
              key={t.value}
              onClick={() => setFilterType(filterType === t.value ? "" : t.value)}
              className={`rounded-lg px-4 py-2 font-medium transition ${
                filterType === t.value ? "bg-blue-600 text-white" : "bg-white text-gray-700 hover:bg-gray-100"
              }`}
            >
              {t.label}
            </button>
          ))}
          <span className="mx-2 w-px bg-gray-200" />
          {["available", "rented", "completed"].map((s) => (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className={`rounded-lg px-4 py-2 font-medium transition ${
                statusFilter === s ? "bg-emerald-600 text-white" : "bg-white text-gray-700 hover:bg-gray-100"
              }`}
            >
              {STATUS_LABEL[s]?.[locale === "zh" ? "zh" : "en"] ?? s}
            </button>
          ))}
        </div>

        {/* Rentals grid */}
        {loading ? (
          <p className="text-gray-500">{isZh ? "加载中..." : "Loading..."}</p>
        ) : rentals.length === 0 ? (
          <div className="rounded-lg bg-white p-8 text-center text-gray-500">
            {isZh ? "暂无符合条件的租赁设备" : "No rental equipment matches the filter"}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {rentals.map((rental) => {
              const priceInfo = getPriceDisplay(rental);
              const imgUrl = rental.product.images[0]?.url || "/placeholder.png";
              const statusLabel = STATUS_LABEL[rental.status]?.[locale === "zh" ? "zh" : "en"] ?? rental.status;
              const product = rental.product;

              return (
                <div key={rental.id} className="overflow-hidden rounded-lg bg-white shadow transition hover:shadow-lg">
                  {/* Image */}
                  <div className="relative h-48 bg-gray-200">
                    <img src={imgUrl} alt={product.modelName} className="h-full w-full object-cover" />
                    <div className="absolute end-2 top-2 rounded-full bg-blue-600 px-2 py-1 text-xs font-medium text-white">
                      {getTypeLabel(rental.rentalType)}
                    </div>
                  </div>

                  {/* Content */}
                  <div className="p-4">
                    <div className="mb-1 flex items-center gap-2">
                      <span className="text-sm text-gray-500">
                        {isZh ? product.brand.nameZh : product.brand.nameEn}
                      </span>
                    </div>
                    <h3 className="mb-2 font-semibold text-gray-900">{product.modelName}</h3>

                    <div className="mb-3 flex flex-wrap gap-3 text-sm text-gray-500">
                      <span>{product.year}{isZh ? "年" : ""}</span>
                      {product.workingHours && <span>{product.workingHours}h</span>}
                      {product.enginePower && <span>{product.enginePower}HP</span>}
                      <span>📍 {product.location}</span>
                    </div>

                    {/* Price */}
                    <div className="mb-3 flex items-baseline gap-1">
                      <span className="text-2xl font-bold text-blue-600">{priceInfo.price}</span>
                      <span className="text-sm text-gray-500">{priceInfo.unit}</span>
                    </div>

                    {/* Additional info */}
                    <div className="flex flex-wrap gap-2 text-xs">
                      {rental.deposit && (
                        <span className="rounded bg-orange-50 px-2 py-1 text-orange-600">
                          {isZh ? "押金（线下）" : "Deposit (offline)"}: {formatCny(rental.deposit, locale)}
                        </span>
                      )}
                      {rental.minRentalPeriod && (
                        <span className="rounded bg-gray-100 px-2 py-1 text-gray-600">
                          {isZh ? "最短" : "Min"}: {rental.minRentalPeriod}{rental.rentalType === "daily" ? (isZh ? "天" : "d") : rental.rentalType === "monthly" ? (isZh ? "月" : "m") : (isZh ? "年" : "y")}
                        </span>
                      )}
                      {rental.deliveryAvailable && (
                        <span className="rounded bg-green-50 px-2 py-1 text-green-600">
                          {isZh ? "✓ 可配送" : "✓ Delivery"}
                        </span>
                      )}
                    </div>

                    {/* F-08 线下成交信息区块：状态 + 登录后可见的卖家联系方式 + 状态回填 */}
                    <div className="mt-3 rounded-lg bg-gray-50 p-3 text-xs text-gray-700">
                      <p className="font-medium">
                        {isZh ? "线下成交" : "Offline deal"}: {statusLabel}
                      </p>
                      <p className="mt-1 text-gray-500">
                        {isZh
                          ? "租金 / 押金由双方线下结算，平台不代收、不接支付。"
                          : "Rent and deposit are settled offline; the platform does not collect payments."}
                      </p>
                      {isLoggedIn && (
                        <div className="mt-2 space-y-1">
                          {(product.contactName || product.contactPhone || product.contactWechat) && (
                            <p>
                              {isZh ? "卖家" : "Seller"}: {[product.contactName, product.contactPhone, product.contactWechat].filter(Boolean).join(" · ")}
                            </p>
                          )}
                          {product.contactEmailPublic && product.contactEmail && (
                            <p>{isZh ? "邮箱" : "Email"}: {product.contactEmail}</p>
                          )}
                          <div className="flex flex-wrap gap-2 pt-1">
                            {rental.status === "available" && (
                              <button
                                onClick={() => updateStatus(rental, "rented")}
                                className="rounded border border-blue-200 px-2 py-1 text-blue-700 hover:bg-blue-50"
                              >
                                {isZh ? "标记已租出" : "Mark rented"}
                              </button>
                            )}
                            {rental.status === "rented" && (
                              <>
                                <button
                                  onClick={() => updateStatus(rental, "completed")}
                                  className="rounded border border-green-200 px-2 py-1 text-green-700 hover:bg-green-50"
                                >
                                  {isZh ? "标记已完成" : "Mark completed"}
                                </button>
                                <button
                                  onClick={() => updateStatus(rental, "available")}
                                  className="rounded border border-gray-200 px-2 py-1 text-gray-600 hover:bg-gray-100"
                                >
                                  {isZh ? "取消并重新出租" : "Cancel & relist"}
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* CTA */}
                    <a
                      href={`/${locale}/products/${product.id}`}
                      className="mt-4 block w-full rounded-lg bg-blue-600 py-2 text-center font-medium text-white transition hover:bg-blue-700"
                    >
                      {isZh ? "查看详情" : "View Details"}
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
