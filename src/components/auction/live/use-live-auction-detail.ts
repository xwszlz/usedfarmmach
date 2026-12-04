"use client";

/**
 * LIVE 详情客户端状态共用 hook。
 * 独立拍卖页与 FR500 融合页共用同一套「带 token 重取 / 卖家归属判定 / 闸判断」口径，
 * 避免在融合页复制粘贴业务逻辑导致行为漂移。
 */
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type { LiveDetail } from "@/lib/auction-live-types";
import type { LicensedAgencyCreditData } from "@/components/auction/licensed-agency-credit";
import { fetchLiveDetailWithToken, getClientToken } from "./live-api";

export function formatAuctionDate(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(undefined, {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      }).format(date);
}

export function useLiveAuctionDetailClient(detail: LiveDetail, isAdminProp: boolean) {
  const t = useTranslations("auctionLive");
  const router = useRouter();
  const [current, setCurrent] = useState<LiveDetail>(detail);

  // localStorage 登录态无法被 RSC 读取：挂载后带 token 重取一次详情以补齐我的报名态。
  useEffect(() => {
    let active = true;
    void fetchLiveDetailWithToken(detail.id).then((fresh) => {
      if (active && fresh) setCurrent(fresh);
    });
    return () => {
      active = false;
    };
  }, [detail.id]);

  /**
   * 卖家销售策略卡权限：复用 /api/seller/products/[id] GET 既有归属判定。
   * 任何异常按非卖家处理；该状态只用于卡片可见性，不改变参拍闸。
   */
  const [isProductOwner, setIsProductOwner] = useState(false);
  useEffect(() => {
    let active = true;
    const productId = detail.productId;
    const token = getClientToken();
    if (!productId || !token) {
      setIsProductOwner(false);
      return;
    }
    void fetch(`/api/seller/products/${encodeURIComponent(productId)}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      cache: "no-store",
    })
      .then((res) => {
        if (active) setIsProductOwner(res.status === 200);
      })
      .catch(() => {
        if (active) setIsProductOwner(false);
      });
    return () => {
      active = false;
    };
  }, [detail.productId]);

  const handleChanged = useCallback(async () => {
    const fresh = await fetchLiveDetailWithToken(detail.id);
    if (fresh) setCurrent(fresh);
    router.refresh();
  }, [detail.id, router]);

  const statusLabels: Record<string, string> = {
    LIVE_DRAFT: t("statusLIVE_DRAFT"),
    LIVE_OPEN: t("statusLIVE_OPEN"),
    LIVE_BIDDING: t("statusLIVE_BIDDING"),
    LIVE_HAMMERED: t("statusLIVE_HAMMERED"),
    LIVE_SETTLED: t("statusLIVE_SETTLED"),
    LIVE_PASSED: t("statusLIVE_PASSED"),
  };

  const agencyCredit: LicensedAgencyCreditData | null = current.agency
    ? {
        id: current.agency.licenseNo,
        name: current.agency.name,
        licenseNo: current.agency.licenseNo,
        licenseValidTo: current.agency.licenseValidTo,
        licenseVerifiedAt: null,
        licenseFileUrl: current.agency.licenseFileUrl,
      }
    : null;

  const showActions = current.gateOpen || isAdminProp;
  const showResult =
    current.status === "LIVE_HAMMERED" ||
    current.status === "LIVE_SETTLED" ||
    current.status === "LIVE_PASSED";

  return {
    t,
    current,
    isProductOwner,
    handleChanged,
    statusLabels,
    agencyCredit,
    showActions,
    showResult,
  };
}
