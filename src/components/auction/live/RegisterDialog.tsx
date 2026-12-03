"use client";

/** U4 · 报名参拍（POST /api/auctions/live/register） */
import { useState } from "react";
import { useTranslations } from "next-intl";
import { getClientToken, postLiveAction } from "./live-api";

export interface RegisterDialogProps {
  auctionId: string;
  registered: boolean;
  onChanged: () => void | Promise<void>;
}

export function RegisterDialog({ auctionId, registered, onChanged }: RegisterDialogProps) {
  const t = useTranslations("auctionLive");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const submit = async () => {
    if (!getClientToken()) {
      setMessage(t("needLogin"));
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const result = await postLiveAction("register", { auctionId });
      if (result.alreadyRegistered === true) {
        // 幂等命中：刷新服务端报名态，避免竞态下按钮仍可重复点击；不误报新增成功。
        await onChanged();
        setMessage(t("duplicateRegistration"));
        return;
      }
      if (!result.success) {
        setMessage(result.status === 409 ? t("duplicateRegistration") : result.error ?? t("bidFailed"));
        return;
      }
      setOpen(false);
      await onChanged();
    } catch {
      setMessage(t("bidFailed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">{t("register")}</h2>
          <p className="mt-1 text-xs text-gray-500">
            {registered ? t("registered") : t("rules")}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          disabled={registered}
          className="rounded-lg bg-[#1E40AF] px-5 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:bg-gray-300"
        >
          {registered ? t("registered") : t("register")}
        </button>
      </div>

      {message && <p className="mt-3 text-sm text-amber-700">{message}</p>}

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-gray-900">{t("register")}</h3>
            <p className="mt-3 text-sm leading-relaxed text-gray-600">{t("rules")}</p>
            <p className="mt-2 text-sm leading-relaxed text-gray-600">{t("offlineFunds")}</p>
            {message && <p className="mt-3 text-sm text-amber-700">{message}</p>}
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600"
              >
                {t("cancel")}
              </button>
              <button
                type="button"
                onClick={() => void submit()}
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

export default RegisterDialog;
