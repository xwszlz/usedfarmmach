/**
 * 真实拍卖 LIVE 客户端 API 工具（薄封装，无状态管理库）
 *
 * 浏览器登录态存 localStorage.token；RSC 只能读 cookie / Bearer，
 * 因此交互组件统一从这里附加 Authorization 头，并在写操作后由调用方
 * router.refresh() + 重新拉取详情，保证服务端数据与本地登录态一致。
 */
import type { LiveDetail } from "@/lib/auction-live-types";

export interface LiveActionResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  note?: string;
  status: number;
  alreadyRegistered?: boolean;
  [key: string]: unknown;
}

/** 读取浏览器 token；SSR / 未登录返回 null。 */
export function getClientToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem("token");
}

function authHeaders(): Record<string, string> {
  const token = getClientToken();
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

/** 调用 6 个 LIVE 写 API 之一（register / deposit / bid / publish / hammer / settle）。 */
export async function postLiveAction<T = unknown>(
  action: "register" | "deposit" | "bid" | "publish" | "hammer" | "settle",
  body: Record<string, unknown>
): Promise<LiveActionResponse<T>> {
  const response = await fetch(`/api/auctions/live/${action}`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const json = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  return {
    ...json,
    success: json.success === true,
    error: typeof json.error === "string" ? json.error : undefined,
    note: typeof json.note === "string" ? json.note : undefined,
    status: response.status,
  } as LiveActionResponse<T>;
}

/**
 * 带浏览器 token 重取详情，以便 RSC 无法识别 localStorage 登录态时
 * 仍能拿到「我的报名态」。总闸关闭（403）时保留 RSC 数据，不覆盖。
 */
export async function fetchLiveDetailWithToken(id: string): Promise<LiveDetail | null> {
  const response = await fetch(`/api/auctions/live/${encodeURIComponent(id)}`, {
    headers: authHeaders(),
    cache: "no-store",
  });
  if (!response.ok) return null;
  const json = (await response.json().catch(() => null)) as {
    success?: boolean;
    data?: LiveDetail;
  } | null;
  return json?.success && json.data ? json.data : null;
}
