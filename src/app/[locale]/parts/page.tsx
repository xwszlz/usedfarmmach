import type { Metadata } from "next";
import Link from "next/link";
import { generatePageMetadata } from "@/lib/seo-metadata";
import { BreadcrumbStructuredData } from "@/components/seo/structured-data";
import PartsClient from "./PartsClient";
import { getCatalogTree } from "@/lib/parts-catalog";
import { prisma } from "@/lib/db";

// 整机索引按实时库渲染，禁止构建期静态固化（与整机详情页同口径）
export const dynamic = "force-dynamic";

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL || "https://usedfarmmach.com";

/**
 * 栏目内的「按整机浏览」索引：把 97 台已配对的整机全部列进零部件栏目，
 * 每台直链到该机的全量零部件页（mt=__all__），避免栏目只有扁平配件目录、
 * 找不到「这台机器有哪些件」。
 */
async function getMachineIndex() {
  const grouped = await prisma.machinePart.groupBy({
    by: ["machineId"],
    _count: { _all: true },
  });
  if (grouped.length === 0) return [];

  const products = await prisma.product.findMany({
    where: { id: { in: grouped.map((g) => g.machineId) } },
    select: {
      id: true,
      modelName: true,
      brand: { select: { nameZh: true, nameEn: true } },
    },
  });
  const byId = new Map(products.map((p) => [p.id, p]));

  return grouped
    .map((g) => {
      const p = byId.get(g.machineId);
      const brand = p?.brand?.nameZh || p?.brand?.nameEn || "";
      return {
        id: g.machineId,
        label: `${brand} ${p?.modelName || ""}`.trim() || g.machineId,
        count: g._count._all,
      };
    })
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return generatePageMetadata("parts", locale, "/parts");
}

export default async function PartsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  // Server-side fetch initial catalog tree for SSR
  let initialCatalogTree: any[] = [];
  try {
    initialCatalogTree = await getCatalogTree();
  } catch (e) {
    console.error("Failed to fetch catalog tree on server:", e);
  }

  let machineIndex: Awaited<ReturnType<typeof getMachineIndex>> = [];
  try {
    machineIndex = await getMachineIndex();
  } catch (e) {
    console.error("Failed to fetch machine parts index on server:", e);
  }

  return (
    <>
      <BreadcrumbStructuredData
        locale={locale}
        items={[
          { name: locale === "zh" ? "首页" : "Home", url: `${BASE_URL}/${locale}` },
          { name: locale === "zh" ? "零配件专区" : "Parts", url: `${BASE_URL}/${locale}/parts` },
        ]}
      />
      {machineIndex.length > 0 && (
        <details className="mb-6 rounded-xl border border-gray-200 bg-white p-4">
          <summary className="cursor-pointer text-sm font-medium text-gray-800">
            {locale === "zh"
              ? `按整机浏览全部零部件（${machineIndex.length} 台）`
              : `Browse parts by machine (${machineIndex.length})`}
          </summary>
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {machineIndex.map((m) => (
              <Link
                key={m.id}
                href={`/${locale}/products/${m.id}/parts?mt=__all__`}
                className="flex items-center justify-between gap-2 rounded-lg border border-gray-200 px-3 py-2 text-xs text-gray-700 hover:border-primary-600 hover:text-primary-700 transition-colors"
              >
                <span className="truncate">{m.label}</span>
                <span className="shrink-0 text-gray-500">
                  {m.count} {locale === "zh" ? "件" : "parts"}
                </span>
              </Link>
            ))}
          </div>
        </details>
      )}
      <PartsClient locale={locale} initialCatalogTree={initialCatalogTree} />
    </>
  );
}
