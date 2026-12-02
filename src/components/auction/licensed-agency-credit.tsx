/**
 * 合作持牌拍卖机构资质公示（只读，V1.0 F-09）
 *
 * 数据来源：LicensedAuctionAgency 现有只读字段（零新表）。
 * 语义铁律：公示的是**合作机构**资质，不是平台自有资质；
 * 平台仅为网络竞价技术服务与信息服务提供者，不得写成「本公司已取得」。
 */
import Link from "next/link";

export interface LicensedAgencyCreditData {
  id: string;
  name: string;
  licenseNo: string;
  licenseValidTo: string | null;
  licenseVerifiedAt: string | null;
  licenseFileUrl: string | null;
}

function formatDate(value: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "—" : d.toISOString().slice(0, 10);
}

export function LicensedAgencyCredit({ agency }: { agency: LicensedAgencyCreditData | null }) {
  if (!agency) return null;

  return (
    <div className="mx-auto mt-4 max-w-7xl px-6 md:px-12">
      <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-xs leading-relaxed text-blue-900">
        <p className="font-semibold">合作机构资质台账（平台已核验，非平台自有资质）</p>
        <p className="mt-1">
          机构名称：{agency.name} · 证书编号：{agency.licenseNo}
        </p>
        <p className="mt-1">
          证书有效期至：{formatDate(agency.licenseValidTo)} · 平台核验时间：{formatDate(agency.licenseVerifiedAt)}
        </p>
        {agency.licenseFileUrl && (
          <p className="mt-1">
            <Link
              href={agency.licenseFileUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-blue-700"
            >
              查看证书扫描件
            </Link>
          </p>
        )}
      </div>
    </div>
  );
}

export default LicensedAgencyCredit;
