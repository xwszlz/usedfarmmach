import { prisma } from "@/lib/db";
import { notFound } from "next/navigation";
import { ProductEditForm } from "./edit-form";

export const dynamic = "force-dynamic";

export default async function ProductEditPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const [product, brands, categories] = await Promise.all([
    prisma.product.findUnique({
      where: { id },
      include: {
        brand: true,
        category: true,
        // 二级键 id 必填：(productId, sortOrder) 全库 116 组并列，缺稳定键时 ISR 重生成会换图。
        images: { orderBy: [{ sortOrder: "asc" as const }, { id: "asc" as const }] },
        videos: true,
        seller: { select: { id: true, email: true, companyName: true } },
      },
    }),
    prisma.brand.findMany({ orderBy: { nameZh: "asc" } }),
    prisma.category.findMany({ orderBy: { nameZh: "asc" } }),
  ]);

  if (!product) {
    notFound();
  }

  return (
    <div>
      <h1 className="mb-6 text-2xl font-bold text-gray-900">编辑产品</h1>

      <div className="mb-4 flex items-center gap-4 text-sm text-gray-500">
        <span>ID: {product.id}</span>
        <span>卖家: {product.seller.companyName || product.seller.email}</span>
        <span>创建: {new Date(product.createdAt).toLocaleDateString("zh-CN")}</span>
      </div>

      <ProductEditForm
        product={{
          id: product.id,
          modelName: product.modelName,
          year: product.year,
          workingHours: product.workingHours,
          baleCount: product.baleCount,
          condition: product.condition,
          priceCny: product.priceCny,
          priceUsd: product.priceUsd,
          location: product.location,
          descriptionZh: product.descriptionZh,
          brandId: product.brandId,
          categoryId: product.categoryId,
          status: product.status,
          brand: product.brand,
          category: product.category,
          images: product.images.map((img) => ({ id: img.id, url: img.url, isPrimary: img.isPrimary })),
          videos: product.videos.map((v) => ({ id: v.id, url: v.url, sortOrder: v.sortOrder })),
          enginePower: product.enginePower,
          engineType: product.engineType,
          driveSystem: product.driveSystem,
          overallLength: product.overallLength,
          overallWidth: product.overallWidth,
          overallHeight: product.overallHeight,
          netWeight: product.netWeight,
          mainConfig: product.mainConfig,
          priceMode: product.priceMode,
          tradeTerm: product.tradeTerm,
          tradePort: product.tradePort,
          // 员工分包留资：把联系方式透传给编辑表单
          contactName: product.contactName,
          contactPhone: product.contactPhone,
          contactWechat: product.contactWechat,
          contactEmail: product.contactEmail,
        }}
        brands={brands.map((b) => ({ id: b.id, nameZh: b.nameZh, nameEn: b.nameEn }))}
        categories={categories.map((c) => ({ id: c.id, nameZh: c.nameZh, nameEn: c.nameEn }))}
      />
    </div>
  );
}
