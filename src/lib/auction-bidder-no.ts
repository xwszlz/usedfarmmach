/**
 * LIVE 拍卖逐笔出价记录的竞买号脱敏工具（服务端专用）。
 *
 * 铁律：
 * - 只用服务端环境变量 AUCTION_BIDDER_NO_HMAC_SECRET 派生密钥，绝不硬编码、绝不下发前端；
 * - 输出固定 8 位 hex，不含 bidderId 原值、不可枚举；
 * - 同一场次内做碰撞检测；无法消解或无密钥时返回 null，由调用方 fail-closed 留空出价记录。
 *
 * 🔴 部署必配（见 .env.example 同名条目）：
 *   .cn 写入 ECS /opt/cn/.env.cn；.com 写入 Vercel Environment Variables。
 *   漏配时本函数静默返回 null ⇒ 详情页 bidHistory 永久为空（不报错，仅表现为「没有出价记录」）。
 *   这里刻意不提供任何内置默认密钥：fail-closed 优先于功能可用性。
 */
import { createHmac } from "node:crypto";

export const BIDDER_NO_HEX_LENGTH = 8;
const SECRET_ENV = "AUCTION_BIDDER_NO_HMAC_SECRET";
const MAX_RETRY = 16;

export interface BidderNoSource {
  id: string;
  bidderId: string;
}

function hmacNo(secret: string, value: string): string {
  return createHmac("sha256", secret)
    .update(value)
    .digest("hex")
    .slice(0, BIDDER_NO_HEX_LENGTH);
}

/**
 * 为一场拍卖的若干出价行生成 bidId → 场次级 8 位 hex 映射。
 * 碰撞时用递增的内部 domain separator 重算（这个序号只进 HMAC 输入，绝不作为展示序号）；
 * 若重试仍碰撞则整场留空，绝不降级为明文或可枚举序号。
 */
export function buildBidderNoMap(
  bids: readonly BidderNoSource[],
  auctionId: string
): Map<string, string> | null {
  const secret = process.env[SECRET_ENV];
  if (!secret) {
    console.error(`[auction] ${SECRET_ENV} is not configured; bid history withheld.`);
    return null;
  }

  const assigned = new Map<string, string>();
  const ownerByNo = new Map<string, string>();

  for (const bid of bids) {
    let no = hmacNo(secret, `auction-bidder-no:v1:${auctionId}:${bid.bidderId}`);
    let attempt = 1;

    while (ownerByNo.has(no) && ownerByNo.get(no) !== bid.bidderId && attempt <= MAX_RETRY) {
      attempt += 1;
      no = hmacNo(secret, `auction-bidder-no:v${attempt}:${auctionId}:${bid.bidderId}`);
    }

    if (ownerByNo.has(no) && ownerByNo.get(no) !== bid.bidderId) {
      console.error("[auction] bidder-no collision unresolved; bid history withheld.");
      return null;
    }

    assigned.set(bid.id, no);
    ownerByNo.set(no, bid.bidderId);
  }

  return assigned;
}
