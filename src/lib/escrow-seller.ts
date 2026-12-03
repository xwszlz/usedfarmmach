/**
 * 担保交易卖家解析（网站端 .cn 专属）
 *
 * 优先读 env ESCROW_PLATFORM_SELLER_ID；未配置时回退查询
 * companyName='神雕农机' 且 role 为 seller/super_admin 的账户。
 * 该查询仅用于数据定位，不代表主体口径文案。
 */
import { prisma } from "@/lib/db";

export async function resolveEscrowSeller(): Promise<string | null> {
  const envId = process.env.ESCROW_PLATFORM_SELLER_ID;
  if (envId) return envId;

  const seller = await prisma.user.findFirst({
    where: {
      companyName: "神雕农机",
      role: { in: ["seller", "super_admin"] },
    },
    select: { id: true },
    orderBy: { role: "asc" },
  });

  return seller?.id ?? null;
}
