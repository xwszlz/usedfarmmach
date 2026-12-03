"use client";

/**
 * U9 · Web 管理台（五个动作）
 *
 * 1) 发布 / 开竞价    → POST live/publish
 * 2) 保证金确认       → POST live/deposit action=confirm
 * 3) 落槌             → POST live/hammer（409/403 只显示"结果待确认"）
 * 4) 结算登记         → POST live/settle（STUB，仅落库）
 * 5) 总闸状态         → 只读展示，不提供置 true 按钮
 *
 * 每个确认按钮均有二次弹窗："平台不接触资金，请与持牌机构线下核对"。
 */
import { useState } from "react";
import { useTranslations } from "next-intl";
import { getClientToken, postLiveAction } from "./live-api";

export interface AdminLiveConsoleProps {
  auctionId: string;
  gateOpen: boolean;
  status: string;
  onChanged: () => void | Promise<void>;
}

type LiveAction = "publish" | "openBidding" | "confirmDeposit" | "hammer" | "settle";

export function AdminLiveConsole({
  auctionId,
  gateOpen,
  status,
  onChanged,
}: AdminLiveConsoleProps) {
  const t = useTranslations("auctionLive");
  const [registrationId, setRegistrationId] = useState("");
  const [pendingAction, setPendingAction] = useState<LiveAction | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const confirm = async () => {
    const action = pendingAction;
    if (!action) return;
    if (!getClientToken()) {
      setMessage(t("needLogin"));
      setPendingAction(null);
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const result =
        action === "publish"
          ? await postLiveAction("publish", { auctionId, openBidding: false })
          : action === "openBidding"
            ? await postLiveAction("publish", { auctionId, openBidding: true })
            : action === "confirmDeposit"
              ? await postLiveAction("deposit", {
                  action: "confirm",
                  registrationId: registrationId.trim(),
                })
              : await postLiveAction(action, { auctionId });

      if (!result.success) {
        // 落槌被守卫拦截（含无拍卖师 409 / 资质闸 403）绝不转化为成交。
        setMessage(
          action === "hammer" && (result.status === 409 || result.status === 403)
            ? t("resultPending")
            : result.error ?? t("resultPending")
        );
        return;
      }
      setMessage(t("actionDone"));
      setPendingAction(null);
      await onChanged();
    } catch {
      setMessage(t("resultPending"));
    } finally {
      setBusy(false);
    }
  };

  const actionButton = (action: LiveAction, label: string, disabled = false) => (
    <button
      type="button"
      onClick={() => {
        setMessage(null);
        setPendingAction(action);
      }}
      disabled={disabled || busy}
      className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:border-[#1E40AF] hover:text-[#1E40AF] disabled:cursor-not-allowed disabled:bg-gray-100"
    >
      {label}
    </button>
  );

  return (
    <section className="rounded-2xl border border-amber-200 bg-white p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-gray-900">{t("adminConsole")}</h2>
        <p className="text-sm text-gray-600">
          {t("gateStatus")}：
          <span className={gateOpen ? "text-emerald-700" : "text-amber-700"}>
            {gateOpen ? t("gateOpen") : t("gateClosedShort")}
          </span>
          <span className="ms-2 text-xs text-gray-400">（{t("status")}：{status}）</span>
        </p>
      </div>

      <div className="mt-5 flex flex-wrap gap-3">
        {actionButton("publish", t("publish"))}
        {actionButton("openBidding", t("openBidding"))}
        {actionButton(
          "confirmDeposit",
          t("confirmDeposit"),
          registrationId.trim().length === 0
        )}
        {actionButton("hammer", t("hammer"))}
        {actionButton("settle", t("recordSettlement"))}
      </div>

      <label className="mt-5 block text-sm text-gray-600">
        {t("registrationIdInput")}
        <input
          type="text"
          value={registrationId}
          onChange={(event) => setRegistrationId(event.target.value)}
          className="mt-1 block w-full max-w-md rounded-lg border border-gray-300 px-3 py-2 font-mono text-sm"
        />
      </label>

      <p className="mt-4 text-xs leading-relaxed text-gray-500">{t("adminConfirmBody")}</p>
      {message && <p className="mt-3 text-sm text-amber-700">{message}</p>}

      {pendingAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-gray-900">{t("adminConfirmTitle")}</h3>
            <p className="mt-3 text-sm leading-relaxed text-gray-600">{t("adminConfirmBody")}</p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setPendingAction(null)}
                className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600"
              >
                {t("cancel")}
              </button>
              <button
                type="button"
                onClick={() => void confirm()}
                disabled={busy}
                className="rounded-lg bg-[#1E40AF] px-4 py-2 text-sm text-white disabled:bg-gray-300"
              >
                {busy ? t("processing") : t("confirm")}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export default AdminLiveConsole;
