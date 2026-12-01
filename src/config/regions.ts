/**
 * 注册 / 资料页的地区选项单一真相源。
 *
 * 🔴 设计要点（2026-12-01 老板拍板）：
 * - **`.cn` 站选「省份」**：中国用户不需要选国家（默认中国），需要的是精确到省的归属，
 *   这对「二手农机跨省流通」「区域补贴政策匹配」这些业务动作是必要字段。
 * - **`.com` 站选「国家」**：国际买家分布在六大区域，country 是计费与币种派生的依据。
 * - 两者的语义必须分开存放：`country` 恒为国家 ISO2（`.cn` 固定 "CN"），
 *   `province` 只在中国语境下有值。混存会让后续按国家统计全部失真。
 *
 * 语言策略：省份提供 zh/en 双语；国家提供 zh/en 双语。
 * 8 语站（`.com`）的 ru/es/pt/fr/ar/hi 用户回落到**英文国家名**——
 * 英文国家名是全球商务场景的通用写法，可用性足够；补齐 6 语 × 100 国的
 * 翻译收益极低、维护成本极高，本期不做，留 `labelFor` 一个扩展点。
 */

/** 一条地区选项 */
export interface RegionOption {
  /** 稳定代码：省份用拼音缩写，国家用 ISO 3166-1 alpha-2 */
  value: string;
  /** 中文名 */
  labelZh: string;
  /** 英文名 */
  labelEn: string;
  /** 国际电话区号（仅国家有；不含 `+`） */
  dialCode?: string;
}

/** 对外暴露给 Select 组件的选项形状 */
export interface FlatOption {
  value: string;
  label: string;
}

/**
 * 中国 34 个省级行政区（23 省 + 5 自治区 + 4 直辖市 + 2 特别行政区）。
 *
 * 代码用省份拼音首字母缩写（GB/T 2260 无官方字母码，这是业内通行做法）；
 * `SX`=山西 与 `SN`=陕西 的区分必须保留，两者在业务上是不同补贴口径。
 */
export const CN_PROVINCES: RegionOption[] = [
  { value: "BJ", labelZh: "北京", labelEn: "Beijing" },
  { value: "TJ", labelZh: "天津", labelEn: "Tianjin" },
  { value: "HE", labelZh: "河北", labelEn: "Hebei" },
  { value: "SX", labelZh: "山西", labelEn: "Shanxi" },
  { value: "NM", labelZh: "内蒙古", labelEn: "Inner Mongolia" },
  { value: "LN", labelZh: "辽宁", labelEn: "Liaoning" },
  { value: "JL", labelZh: "吉林", labelEn: "Jilin" },
  { value: "HL", labelZh: "黑龙江", labelEn: "Heilongjiang" },
  { value: "SH", labelZh: "上海", labelEn: "Shanghai" },
  { value: "JS", labelZh: "江苏", labelEn: "Jiangsu" },
  { value: "ZJ", labelZh: "浙江", labelEn: "Zhejiang" },
  { value: "AH", labelZh: "安徽", labelEn: "Anhui" },
  { value: "FJ", labelZh: "福建", labelEn: "Fujian" },
  { value: "JX", labelZh: "江西", labelEn: "Jiangxi" },
  { value: "SD", labelZh: "山东", labelEn: "Shandong" },
  { value: "HA", labelZh: "河南", labelEn: "Henan" },
  { value: "HB", labelZh: "湖北", labelEn: "Hubei" },
  { value: "HN", labelZh: "湖南", labelEn: "Hunan" },
  { value: "GD", labelZh: "广东", labelEn: "Guangdong" },
  { value: "GX", labelZh: "广西", labelEn: "Guangxi" },
  { value: "HI", labelZh: "海南", labelEn: "Hainan" },
  { value: "CQ", labelZh: "重庆", labelEn: "Chongqing" },
  { value: "SC", labelZh: "四川", labelEn: "Sichuan" },
  { value: "GZ", labelZh: "贵州", labelEn: "Guizhou" },
  { value: "YN", labelZh: "云南", labelEn: "Yunnan" },
  { value: "XZ", labelZh: "西藏", labelEn: "Tibet" },
  { value: "SN", labelZh: "陕西", labelEn: "Shaanxi" },
  { value: "GS", labelZh: "甘肃", labelEn: "Gansu" },
  { value: "QH", labelZh: "青海", labelEn: "Qinghai" },
  { value: "NX", labelZh: "宁夏", labelEn: "Ningxia" },
  { value: "XJ", labelZh: "新疆", labelEn: "Xinjiang" },
  { value: "TW", labelZh: "台湾", labelEn: "Taiwan" },
  { value: "HK", labelZh: "香港", labelEn: "Hong Kong SAR" },
  { value: "MO", labelZh: "澳门", labelEn: "Macao SAR" },
];

/**
 * 国家/地区清单，按订单来源的六大区域分组排列。
 *
 * 排序刻意按「区域 → 区域内重要性」而不是字母序：`.com` 的真实买家集中在
 * 俄语区、中东欧、南美、中东、非洲、东南亚，把常用国家放前面比字母序实用得多。
 * 每项都带 `dialCode`，供注册页电话输入展示区号提示。
 */
export const COUNTRIES: RegionOption[] = [
  // ── 东亚 / 中国 ──
  { value: "CN", labelZh: "中国", labelEn: "China", dialCode: "86" },
  { value: "JP", labelZh: "日本", labelEn: "Japan", dialCode: "81" },
  { value: "KR", labelZh: "韩国", labelEn: "South Korea", dialCode: "82" },
  { value: "MN", labelZh: "蒙古", labelEn: "Mongolia", dialCode: "976" },
  { value: "HK", labelZh: "中国香港", labelEn: "Hong Kong, China", dialCode: "852" },
  { value: "MO", labelZh: "中国澳门", labelEn: "Macao, China", dialCode: "853" },
  { value: "TW", labelZh: "中国台湾", labelEn: "Taiwan, China", dialCode: "886" },

  // ── 俄语区及中亚 ──
  { value: "RU", labelZh: "俄罗斯", labelEn: "Russia", dialCode: "7" },
  { value: "KZ", labelZh: "哈萨克斯坦", labelEn: "Kazakhstan", dialCode: "7" },
  { value: "UZ", labelZh: "乌兹别克斯坦", labelEn: "Uzbekistan", dialCode: "998" },
  { value: "UA", labelZh: "乌克兰", labelEn: "Ukraine", dialCode: "380" },
  { value: "BY", labelZh: "白俄罗斯", labelEn: "Belarus", dialCode: "375" },
  { value: "KG", labelZh: "吉尔吉斯斯坦", labelEn: "Kyrgyzstan", dialCode: "996" },
  { value: "TJ", labelZh: "塔吉克斯坦", labelEn: "Tajikistan", dialCode: "992" },
  { value: "TM", labelZh: "土库曼斯坦", labelEn: "Turkmenistan", dialCode: "993" },
  { value: "AZ", labelZh: "阿塞拜疆", labelEn: "Azerbaijan", dialCode: "994" },
  { value: "GE", labelZh: "格鲁吉亚", labelEn: "Georgia", dialCode: "995" },
  { value: "AM", labelZh: "亚美尼亚", labelEn: "Armenia", dialCode: "374" },
  { value: "MD", labelZh: "摩尔多瓦", labelEn: "Moldova", dialCode: "373" },

  // ── 中东欧与巴尔干 ──
  { value: "PL", labelZh: "波兰", labelEn: "Poland", dialCode: "48" },
  { value: "CZ", labelZh: "捷克", labelEn: "Czechia", dialCode: "420" },
  { value: "SK", labelZh: "斯洛伐克", labelEn: "Slovakia", dialCode: "421" },
  { value: "HU", labelZh: "匈牙利", labelEn: "Hungary", dialCode: "36" },
  { value: "RO", labelZh: "罗马尼亚", labelEn: "Romania", dialCode: "40" },
  { value: "BG", labelZh: "保加利亚", labelEn: "Bulgaria", dialCode: "359" },
  { value: "HR", labelZh: "克罗地亚", labelEn: "Croatia", dialCode: "385" },
  { value: "RS", labelZh: "塞尔维亚", labelEn: "Serbia", dialCode: "381" },
  { value: "SI", labelZh: "斯洛文尼亚", labelEn: "Slovenia", dialCode: "386" },
  { value: "BA", labelZh: "波黑", labelEn: "Bosnia and Herzegovina", dialCode: "387" },
  { value: "MK", labelZh: "北马其顿", labelEn: "North Macedonia", dialCode: "389" },
  { value: "AL", labelZh: "阿尔巴尼亚", labelEn: "Albania", dialCode: "355" },
  { value: "ME", labelZh: "黑山", labelEn: "Montenegro", dialCode: "382" },
  { value: "LT", labelZh: "立陶宛", labelEn: "Lithuania", dialCode: "370" },
  { value: "LV", labelZh: "拉脱维亚", labelEn: "Latvia", dialCode: "371" },
  { value: "EE", labelZh: "爱沙尼亚", labelEn: "Estonia", dialCode: "372" },

  // ── 南美 ──
  { value: "BR", labelZh: "巴西", labelEn: "Brazil", dialCode: "55" },
  { value: "AR", labelZh: "阿根廷", labelEn: "Argentina", dialCode: "54" },
  { value: "CL", labelZh: "智利", labelEn: "Chile", dialCode: "56" },
  { value: "CO", labelZh: "哥伦比亚", labelEn: "Colombia", dialCode: "57" },
  { value: "PE", labelZh: "秘鲁", labelEn: "Peru", dialCode: "51" },
  { value: "UY", labelZh: "乌拉圭", labelEn: "Uruguay", dialCode: "598" },
  { value: "PY", labelZh: "巴拉圭", labelEn: "Paraguay", dialCode: "595" },
  { value: "BO", labelZh: "玻利维亚", labelEn: "Bolivia", dialCode: "591" },
  { value: "EC", labelZh: "厄瓜多尔", labelEn: "Ecuador", dialCode: "593" },
  { value: "VE", labelZh: "委内瑞拉", labelEn: "Venezuela", dialCode: "58" },

  // ── 中东 ──
  { value: "TR", labelZh: "土耳其", labelEn: "Türkiye", dialCode: "90" },
  { value: "SA", labelZh: "沙特阿拉伯", labelEn: "Saudi Arabia", dialCode: "966" },
  { value: "AE", labelZh: "阿联酋", labelEn: "United Arab Emirates", dialCode: "971" },
  { value: "IR", labelZh: "伊朗", labelEn: "Iran", dialCode: "98" },
  { value: "IQ", labelZh: "伊拉克", labelEn: "Iraq", dialCode: "964" },
  { value: "IL", labelZh: "以色列", labelEn: "Israel", dialCode: "972" },
  { value: "JO", labelZh: "约旦", labelEn: "Jordan", dialCode: "962" },
  { value: "KW", labelZh: "科威特", labelEn: "Kuwait", dialCode: "965" },
  { value: "QA", labelZh: "卡塔尔", labelEn: "Qatar", dialCode: "974" },
  { value: "OM", labelZh: "阿曼", labelEn: "Oman", dialCode: "968" },
  { value: "BH", labelZh: "巴林", labelEn: "Bahrain", dialCode: "973" },
  { value: "LB", labelZh: "黎巴嫩", labelEn: "Lebanon", dialCode: "961" },

  // ── 非洲 ──
  { value: "ZA", labelZh: "南非", labelEn: "South Africa", dialCode: "27" },
  { value: "EG", labelZh: "埃及", labelEn: "Egypt", dialCode: "20" },
  { value: "MA", labelZh: "摩洛哥", labelEn: "Morocco", dialCode: "212" },
  { value: "DZ", labelZh: "阿尔及利亚", labelEn: "Algeria", dialCode: "213" },
  { value: "TN", labelZh: "突尼斯", labelEn: "Tunisia", dialCode: "216" },
  { value: "LY", labelZh: "利比亚", labelEn: "Libya", dialCode: "218" },
  { value: "NG", labelZh: "尼日利亚", labelEn: "Nigeria", dialCode: "234" },
  { value: "KE", labelZh: "肯尼亚", labelEn: "Kenya", dialCode: "254" },
  { value: "ET", labelZh: "埃塞俄比亚", labelEn: "Ethiopia", dialCode: "251" },
  { value: "GH", labelZh: "加纳", labelEn: "Ghana", dialCode: "233" },
  { value: "TZ", labelZh: "坦桑尼亚", labelEn: "Tanzania", dialCode: "255" },
  { value: "UG", labelZh: "乌干达", labelEn: "Uganda", dialCode: "256" },
  { value: "ZM", labelZh: "赞比亚", labelEn: "Zambia", dialCode: "260" },
  { value: "ZW", labelZh: "津巴布韦", labelEn: "Zimbabwe", dialCode: "263" },
  { value: "MZ", labelZh: "莫桑比克", labelEn: "Mozambique", dialCode: "258" },
  { value: "AO", labelZh: "安哥拉", labelEn: "Angola", dialCode: "244" },
  { value: "CM", labelZh: "喀麦隆", labelEn: "Cameroon", dialCode: "237" },
  { value: "CI", labelZh: "科特迪瓦", labelEn: "Côte d'Ivoire", dialCode: "225" },
  { value: "SN", labelZh: "塞内加尔", labelEn: "Senegal", dialCode: "221" },
  { value: "SD", labelZh: "苏丹", labelEn: "Sudan", dialCode: "249" },

  // ── 东南亚 / 南亚 ──
  { value: "VN", labelZh: "越南", labelEn: "Vietnam", dialCode: "84" },
  { value: "TH", labelZh: "泰国", labelEn: "Thailand", dialCode: "66" },
  { value: "ID", labelZh: "印度尼西亚", labelEn: "Indonesia", dialCode: "62" },
  { value: "MY", labelZh: "马来西亚", labelEn: "Malaysia", dialCode: "60" },
  { value: "PH", labelZh: "菲律宾", labelEn: "Philippines", dialCode: "63" },
  { value: "SG", labelZh: "新加坡", labelEn: "Singapore", dialCode: "65" },
  { value: "MM", labelZh: "缅甸", labelEn: "Myanmar", dialCode: "95" },
  { value: "KH", labelZh: "柬埔寨", labelEn: "Cambodia", dialCode: "855" },
  { value: "LA", labelZh: "老挝", labelEn: "Laos", dialCode: "856" },
  { value: "BN", labelZh: "文莱", labelEn: "Brunei", dialCode: "673" },
  { value: "IN", labelZh: "印度", labelEn: "India", dialCode: "91" },
  { value: "PK", labelZh: "巴基斯坦", labelEn: "Pakistan", dialCode: "92" },
  { value: "BD", labelZh: "孟加拉国", labelEn: "Bangladesh", dialCode: "880" },
  { value: "LK", labelZh: "斯里兰卡", labelEn: "Sri Lanka", dialCode: "94" },
  { value: "NP", labelZh: "尼泊尔", labelEn: "Nepal", dialCode: "977" },

  // ── 欧洲（西欧/北欧/南欧）──
  { value: "DE", labelZh: "德国", labelEn: "Germany", dialCode: "49" },
  { value: "FR", labelZh: "法国", labelEn: "France", dialCode: "33" },
  { value: "IT", labelZh: "意大利", labelEn: "Italy", dialCode: "39" },
  { value: "ES", labelZh: "西班牙", labelEn: "Spain", dialCode: "34" },
  { value: "PT", labelZh: "葡萄牙", labelEn: "Portugal", dialCode: "351" },
  { value: "NL", labelZh: "荷兰", labelEn: "Netherlands", dialCode: "31" },
  { value: "BE", labelZh: "比利时", labelEn: "Belgium", dialCode: "32" },
  { value: "AT", labelZh: "奥地利", labelEn: "Austria", dialCode: "43" },
  { value: "CH", labelZh: "瑞士", labelEn: "Switzerland", dialCode: "41" },
  { value: "SE", labelZh: "瑞典", labelEn: "Sweden", dialCode: "46" },
  { value: "NO", labelZh: "挪威", labelEn: "Norway", dialCode: "47" },
  { value: "DK", labelZh: "丹麦", labelEn: "Denmark", dialCode: "45" },
  { value: "FI", labelZh: "芬兰", labelEn: "Finland", dialCode: "358" },
  { value: "IE", labelZh: "爱尔兰", labelEn: "Ireland", dialCode: "353" },
  { value: "GB", labelZh: "英国", labelEn: "United Kingdom", dialCode: "44" },
  { value: "GR", labelZh: "希腊", labelEn: "Greece", dialCode: "30" },
  { value: "CY", labelZh: "塞浦路斯", labelEn: "Cyprus", dialCode: "357" },
  { value: "MT", labelZh: "马耳他", labelEn: "Malta", dialCode: "356" },

  // ── 北美 / 大洋洲 ──
  { value: "US", labelZh: "美国", labelEn: "United States", dialCode: "1" },
  { value: "CA", labelZh: "加拿大", labelEn: "Canada", dialCode: "1" },
  { value: "MX", labelZh: "墨西哥", labelEn: "Mexico", dialCode: "52" },
  { value: "AU", labelZh: "澳大利亚", labelEn: "Australia", dialCode: "61" },
  { value: "NZ", labelZh: "新西兰", labelEn: "New Zealand", dialCode: "64" },

  // ── 兜底 ──
  { value: "OTHER", labelZh: "其他", labelEn: "Other" },
];

/** 按 locale 取显示名：中文环境用中文，其余语言一律回落英文（见文件头语言策略） */
function labelFor(opt: RegionOption, locale: string): string {
  return locale === "zh" ? opt.labelZh : opt.labelEn;
}

/** 省份下拉选项（`.cn` 站使用） */
export function getProvinceOptions(locale: string): FlatOption[] {
  return CN_PROVINCES.map((p) => ({ value: p.value, label: labelFor(p, locale) }));
}

/** 国家下拉选项（`.com` 站使用） */
export function getCountryOptions(locale: string): FlatOption[] {
  return COUNTRIES.map((c) => ({ value: c.value, label: labelFor(c, locale) }));
}

/** 按 ISO2 查国家，用于展示已选国家的名称与区号 */
export function findCountry(code?: string | null): RegionOption | undefined {
  if (!code) return undefined;
  return COUNTRIES.find((c) => c.value === code);
}

/** 按代码查省份 */
export function findProvince(code?: string | null): RegionOption | undefined {
  if (!code) return undefined;
  return CN_PROVINCES.find((p) => p.value === code);
}

/** 校验省份代码合法性（注册接口用，防客户端伪造任意字符串落库） */
export function isValidProvince(code: string): boolean {
  return CN_PROVINCES.some((p) => p.value === code);
}

/** 校验国家代码合法性 */
export function isValidCountry(code: string): boolean {
  return COUNTRIES.some((c) => c.value === code);
}
