import { Wrench, Calendar, Clock, Cpu, Gauge, Cog, Settings, Ruler, Weight, CheckCircle2, MapPin, Tag, ExternalLink } from "lucide-react";

interface SpecRow {
  label: string;
  value: string | number | null | undefined;
  fallback?: string;
}

interface SpecificationTableProps {
  brandName: string;
  brandOfficialWebsite?: string | null;
  modelName: string;
  year: number;
  workingHours: number | null;
  engineType: string | null;
  enginePower: number | null;
  enginePowerMax?: number | null;
  baleCount?: number | null;
  driveSystem: string | null;
  mainConfig: string | null;
  overallLength: number | null;
  overallWidth: number | null;
  overallHeight: number | null;
  netWeight: number | null;
  conditionLabel: string;
  categoryName: string;
  brandOriginCountry?: string | null;
  locale: string;
}

const LABELS: Record<string, Record<string, string>> = {
  zh: {
    brand: "品牌",
    model: "型号",
    year: "年份",
    workingHours: "工作小时",
    baleCount: "累计打捆数(捆)",
    engineType: "发动机类型",
    ratedPower: "额定功率(HP)",
    maxPower: "最大功率(HP)",
    driveSystem: "传动方式",
    mainConfig: "主要配置",
    overallDimension: "外形尺寸(长×宽×高 mm)",
    netWeight: "整机重量(KG)",
    category: "品类",
    origin: "产地",
    condition: "设备状况",
    hoursUnit: "小时",
    notAvailable: "暂无",
  },
  en: {
    brand: "Brand",
    model: "Model",
    year: "Year",
    workingHours: "Working Hours",
    baleCount: "Total Bales Baled",
    engineType: "Engine Type",
    ratedPower: "Rated Power(HP)",
    maxPower: "Max Power(HP)",
    driveSystem: "Drive System",
    mainConfig: "Main Configuration",
    overallDimension: "Overall Dimension(L×W×H mm)",
    netWeight: "Net Weight(KG)",
    category: "Category",
    origin: "Origin",
    condition: "Condition",
    hoursUnit: "hrs",
    notAvailable: "N/A",
  },
  ru: {
    brand: "Бренд",
    model: "Модель",
    year: "Год",
    workingHours: "Моточасы",
    baleCount: "Наработано тюков",
    engineType: "Тип двигателя",
    ratedPower: "Мощность(л.с.)",
    maxPower: "Макс. мощность(л.с.)",
    driveSystem: "Привод",
    mainConfig: "Конфигурация",
    overallDimension: "Габариты(Д×Ш×В мм)",
    netWeight: "Вес(КГ)",
    category: "Категория",
    origin: "Происхождение",
    condition: "Состояние",
    hoursUnit: "моточасов",
    notAvailable: "Н/Д",
  },
  es: {
    brand: "Marca",
    model: "Modelo",
    year: "Año",
    workingHours: "Horas de trabajo",
    baleCount: "Número de pacas",
    engineType: "Tipo de motor",
    ratedPower: "Potencia nominal (HP)",
    maxPower: "Potencia máxima (HP)",
    driveSystem: "Sistema de transmisión",
    mainConfig: "Configuración principal",
    overallDimension: "Dimensiones totales (L×An×Al mm)",
    netWeight: "Peso neto (kg)",
    category: "Categoría",
    origin: "Origen",
    condition: "Estado",
    hoursUnit: "h",
    notAvailable: "N/D",
  },
  pt: {
    brand: "Marca",
    model: "Modelo",
    year: "Ano",
    workingHours: "Horas de trabalho",
    baleCount: "Número de fardos",
    engineType: "Tipo de motor",
    ratedPower: "Potência nominal (cv)",
    maxPower: "Potência máxima (cv)",
    driveSystem: "Sistema de transmissão",
    mainConfig: "Configuração principal",
    overallDimension: "Dimensões gerais (C×L×A mm)",
    netWeight: "Peso líquido (kg)",
    category: "Categoria",
    origin: "Origem",
    condition: "Condição",
    hoursUnit: "h",
    notAvailable: "N/D",
  },
  fr: {
    brand: "Marque",
    model: "Modèle",
    year: "Année",
    workingHours: "Heures de travail",
    baleCount: "Nombre de balles",
    engineType: "Type de moteur",
    ratedPower: "Puissance nominale (ch)",
    maxPower: "Puissance max. (ch)",
    driveSystem: "Transmission",
    mainConfig: "Configuration principale",
    overallDimension: "Dimensions (L×l×H mm)",
    netWeight: "Poids net (kg)",
    category: "Catégorie",
    origin: "Origine",
    condition: "État",
    hoursUnit: "h",
    notAvailable: "N/D",
  },
  ar: {
    brand: "العلامة التجارية",
    model: "الطراز",
    year: "السنة",
    workingHours: "ساعات التشغيل",
    baleCount: "عدد البالات",
    engineType: "نوع المحرك",
    ratedPower: "القدرة المقدرة (حصان)",
    maxPower: "القدرة القصوى (حصان)",
    driveSystem: "نظام الدفع",
    mainConfig: "التجهيزات الرئيسية",
    overallDimension: "الأبعاد (الطول×العرض×الارتفاع مم)",
    netWeight: "الوزن الصافي (كغ)",
    category: "الفئة",
    origin: "بلد المنشأ",
    condition: "الحالة",
    hoursUnit: "ساعة",
    notAvailable: "غير متوفر",
  },
  hi: {
    brand: "ब्रांड",
    model: "मॉडल",
    year: "वर्ष",
    workingHours: "कार्य घंटे",
    baleCount: "बेल गिनती",
    engineType: "इंजन प्रकार",
    ratedPower: "रेटेड पावर (HP)",
    maxPower: "अधिकतम पावर (HP)",
    driveSystem: "ड्राइव सिस्टम",
    mainConfig: "मुख्य कॉन्फ़िगरेशन",
    overallDimension: "समग्र आयाम (लंबाई×चौड़ाई×ऊंचाई मिमी)",
    netWeight: "शुद्ध वजन (किग्रा)",
    category: "श्रेणी",
    origin: "मूल स्थान",
    condition: "स्थिति",
    hoursUnit: "घंटे",
    notAvailable: "उपलब्ध नहीं",
  },
};

export function SpecificationTable({
  brandName,
  brandOfficialWebsite,
  modelName,
  year,
  workingHours,
  engineType,
  enginePower,
  enginePowerMax,
  baleCount,
  driveSystem,
  mainConfig,
  overallLength,
  overallWidth,
  overallHeight,
  netWeight,
  conditionLabel,
  categoryName,
  brandOriginCountry,
  locale,
}: SpecificationTableProps) {
  const l = LABELS[locale] || LABELS.en;

  const formatDimension = (): string => {
    const parts = [overallLength, overallWidth, overallHeight];
    if (parts.every((p) => p == null)) return l.notAvailable;
    const formatted = parts.map((p) => (p != null ? String(p) : "—"));
    return `${formatted[0]}×${formatted[1]}×${formatted[2]}`;
  };

  const rows: { icon: React.ReactNode; label: string; value: string }[] = [
    { icon: <Wrench className="h-4 w-4 text-gray-400" />, label: l.brand, value: brandName },
    { icon: <Tag className="h-4 w-4 text-gray-400" />, label: l.category, value: categoryName },
    { icon: <Settings className="h-4 w-4 text-gray-400" />, label: l.model, value: modelName },
    { icon: <Calendar className="h-4 w-4 text-gray-400" />, label: l.year, value: String(year) },
    {
      icon: <Clock className="h-4 w-4 text-gray-400" />,
      label: l.workingHours,
      value: workingHours != null ? `${workingHours.toLocaleString()} ${l.hoursUnit}` : l.notAvailable,
    },
    // 累计打捆数仅在有值时显示（打捆机的打捆数，不是工时）
    ...(baleCount != null
      ? [{
          icon: <Clock className="h-4 w-4 text-gray-400" />,
          label: l.baleCount,
          value: baleCount.toLocaleString(),
        }]
      : []),
    {
      icon: <Cpu className="h-4 w-4 text-gray-400" />,
      label: l.engineType,
      value: engineType || l.notAvailable,
    },
    {
      icon: <Gauge className="h-4 w-4 text-gray-400" />,
      label: l.ratedPower,
      value: enginePower != null ? String(enginePower) : l.notAvailable,
    },
    // 最大马力仅在有值时显示，避免给无峰值数据的机型加一行"暂无"
    ...(enginePowerMax != null
      ? [{
          icon: <Gauge className="h-4 w-4 text-gray-400" />,
          label: l.maxPower,
          value: String(enginePowerMax),
        }]
      : []),
    {
      icon: <Cog className="h-4 w-4 text-gray-400" />,
      label: l.driveSystem,
      value: driveSystem || l.notAvailable,
    },
    {
      icon: <Settings className="h-4 w-4 text-gray-400" />,
      label: l.mainConfig,
      value: mainConfig || l.notAvailable,
    },
    {
      icon: <Ruler className="h-4 w-4 text-gray-400" />,
      label: l.overallDimension,
      value: formatDimension(),
    },
    {
      icon: <Weight className="h-4 w-4 text-gray-400" />,
      label: l.netWeight,
      value: netWeight != null ? netWeight.toLocaleString() : l.notAvailable,
    },
    {
      icon: <MapPin className="h-4 w-4 text-gray-400" />,
      label: l.origin,
      value: brandOriginCountry || l.notAvailable,
    },
    {
      icon: <CheckCircle2 className="h-4 w-4 text-gray-400" />,
      label: l.condition,
      value: conditionLabel,
    },
  ];

  return (
    <div className="overflow-hidden rounded-lg border border-gray-200">
      <table className="w-full">
        <tbody>
          {/* 品牌行：右侧带「品牌官网」链接（仅当 officialWebsite 存在时显示） */}
          <tr className="bg-white">
            <td className="flex items-center gap-2 px-4 py-3 text-sm font-medium text-gray-600">
              {rows[0].icon}
              {rows[0].label}
            </td>
            <td className="px-4 py-3 text-sm text-gray-900">
              <span>{brandName}</span>
              {brandOfficialWebsite && (
                <a
                  href={brandOfficialWebsite}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ml-2 inline-flex items-center gap-1 text-sm font-medium text-primary-600 hover:underline"
                >
                  {locale === "zh" ? "品牌官网" : "Official Website"}
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </td>
          </tr>
          {rows.slice(1).map((row, idx) => (
            <tr
              key={row.label}
              className={(idx + 1) % 2 === 0 ? "bg-gray-50/50" : "bg-white"}
            >
              <td className="flex items-center gap-2 px-4 py-3 text-sm font-medium text-gray-600">
                {row.icon}
                {row.label}
              </td>
              <td className="px-4 py-3 text-sm text-gray-900">{row.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
