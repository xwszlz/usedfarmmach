/**
 * 汇率API配置
 * 包含汇率服务的配置项、API端点和缓存设置
 */

// 🔴 境外端点必须从 external-endpoints 取，不要在这里写死 URL：
//    .cn 构建时该模块会被整体替换为境内占位（next.config.js 的 NormalModuleReplacementPlugin），
//    写死字面量会让境外域名漏进 .cn 产物，被 scripts/build-verify.sh 拦下。
import {
  FX_PRIMARY_BASE_URL,
  FX_FALLBACK_BASE_URL,
  FX_PRIMARY_NAME,
  FX_FALLBACK_NAME,
} from './external-endpoints';

/**
 * 支持的货币代码
 */
export const SUPPORTED_CURRENCIES = [
  'CNY', // 人民币（基础货币）
  'USD', // 美元
  'EUR', // 欧元
  'GBP', // 英镑
  'JPY', // 日元
  'AUD', // 澳元
  'CAD', // 加元
  'CHF', // 瑞士法郎
  'RUB', // 俄罗斯卢布
  'INR', // 印度卢比
  'BRL', // 巴西雷亚尔
  'MXN', // 墨西哥比索
  'KRW', // 韩元
  'TRY', // 土耳其里拉
  'ZAR', // 南非兰特
  // ── V1.0 F-02：扩至 50 币（按 CNY 基准，静态表同键） ──
  'AED', // 阿联酋迪拉姆
  'AFN', // 阿富汗尼
  'ALL', // 阿尔巴尼亚列克
  'AMD', // 亚美尼亚德拉姆
  'ANG', // 荷属安的列斯盾
  'ARS', // 阿根廷比索
  'AZN', // 阿塞拜疆马纳特
  'BDT', // 孟加拉塔卡
  'BGN', // 保加利亚列弗
  'BND', // 文莱元
  'BOB', // 玻利维亚诺
  'BYN', // 白俄罗斯卢布
  'CLP', // 智利比索
  'COP', // 哥伦比亚比索
  'CRC', // 哥斯达黎加科朗
  'CZK', // 捷克克朗
  'DKK', // 丹麦克朗
  'DOP', // 多米尼加比索
  'EGP', // 埃及镑
  'ETB', // 埃塞俄比亚比尔
  'GEL', // 格鲁吉亚拉里
  'GHS', // 加纳塞地
  'HKD', // 港元
  'HUF', // 匈牙利福林
  'IDR', // 印尼盾
  'ILS', // 以色列新谢克尔
  'ISK', // 冰岛克朗
  'JOD', // 约旦第纳尔
  'KES', // 肯尼亚先令
  'KWD', // 科威特第纳尔
  'NOK', // 挪威克朗
  'NZD', // 新西兰元
  'SEK', // 瑞典克朗
  'KZT', // 哈萨克斯坦坚戈
  'VND', // 越南盾
] as const;

/**
 * 货币信息映射
 */
export const CURRENCY_INFO: Record<string, { symbol: string; name: string; nameZh: string }> = {
  CNY: { symbol: '¥', name: 'Chinese Yuan', nameZh: '人民币' },
  USD: { symbol: '$', name: 'US Dollar', nameZh: '美元' },
  EUR: { symbol: '€', name: 'Euro', nameZh: '欧元' },
  GBP: { symbol: '£', name: 'British Pound', nameZh: '英镑' },
  JPY: { symbol: '¥', name: 'Japanese Yen', nameZh: '日元' },
  AUD: { symbol: 'A$', name: 'Australian Dollar', nameZh: '澳元' },
  CAD: { symbol: 'C$', name: 'Canadian Dollar', nameZh: '加元' },
  CHF: { symbol: 'CHF', name: 'Swiss Franc', nameZh: '瑞士法郎' },
  RUB: { symbol: '₽', name: 'Russian Ruble', nameZh: '俄罗斯卢布' },
  INR: { symbol: '₹', name: 'Indian Rupee', nameZh: '印度卢比' },
  BRL: { symbol: 'R$', name: 'Brazilian Real', nameZh: '巴西雷亚尔' },
  MXN: { symbol: 'MX$', name: 'Mexican Peso', nameZh: '墨西哥比索' },
  KRW: { symbol: '₩', name: 'South Korean Won', nameZh: '韩元' },
  TRY: { symbol: '₺', name: 'Turkish Lira', nameZh: '土耳其里拉' },
  ZAR: { symbol: 'R', name: 'South African Rand', nameZh: '南非兰特' },
  AED: { symbol: 'د.إ', name: 'UAE Dirham', nameZh: '阿联酋迪拉姆' },
  AFN: { symbol: '؋', name: 'Afghan Afghani', nameZh: '阿富汗尼' },
  ALL: { symbol: 'L', name: 'Albanian Lek', nameZh: '阿尔巴尼亚列克' },
  AMD: { symbol: '֏', name: 'Armenian Dram', nameZh: '亚美尼亚德拉姆' },
  ANG: { symbol: 'ƒ', name: 'Netherlands Antillean Guilder', nameZh: '荷属安的列斯盾' },
  ARS: { symbol: 'AR$', name: 'Argentine Peso', nameZh: '阿根廷比索' },
  AZN: { symbol: '₼', name: 'Azerbaijani Manat', nameZh: '阿塞拜疆马纳特' },
  BDT: { symbol: '৳', name: 'Bangladeshi Taka', nameZh: '孟加拉塔卡' },
  BGN: { symbol: 'лв', name: 'Bulgarian Lev', nameZh: '保加利亚列弗' },
  BND: { symbol: 'B$', name: 'Brunei Dollar', nameZh: '文莱元' },
  BOB: { symbol: 'Bs', name: 'Bolivian Boliviano', nameZh: '玻利维亚诺' },
  BYN: { symbol: 'Br', name: 'Belarusian Ruble', nameZh: '白俄罗斯卢布' },
  CLP: { symbol: 'CL$', name: 'Chilean Peso', nameZh: '智利比索' },
  COP: { symbol: 'COL$', name: 'Colombian Peso', nameZh: '哥伦比亚比索' },
  CRC: { symbol: '₡', name: 'Costa Rican Colón', nameZh: '哥斯达黎加科朗' },
  CZK: { symbol: 'Kč', name: 'Czech Koruna', nameZh: '捷克克朗' },
  DKK: { symbol: 'kr', name: 'Danish Krone', nameZh: '丹麦克朗' },
  DOP: { symbol: 'RD$', name: 'Dominican Peso', nameZh: '多米尼加比索' },
  EGP: { symbol: 'E£', name: 'Egyptian Pound', nameZh: '埃及镑' },
  ETB: { symbol: 'Br', name: 'Ethiopian Birr', nameZh: '埃塞俄比亚比尔' },
  GEL: { symbol: '₾', name: 'Georgian Lari', nameZh: '格鲁吉亚拉里' },
  GHS: { symbol: 'GH₵', name: 'Ghanaian Cedi', nameZh: '加纳塞地' },
  HKD: { symbol: 'HK$', name: 'Hong Kong Dollar', nameZh: '港元' },
  HUF: { symbol: 'Ft', name: 'Hungarian Forint', nameZh: '匈牙利福林' },
  IDR: { symbol: 'Rp', name: 'Indonesian Rupiah', nameZh: '印尼盾' },
  ILS: { symbol: '₪', name: 'Israeli New Shekel', nameZh: '以色列新谢克尔' },
  ISK: { symbol: 'kr', name: 'Icelandic Króna', nameZh: '冰岛克朗' },
  JOD: { symbol: 'JD', name: 'Jordanian Dinar', nameZh: '约旦第纳尔' },
  KES: { symbol: 'KSh', name: 'Kenyan Shilling', nameZh: '肯尼亚先令' },
  KWD: { symbol: 'KD', name: 'Kuwaiti Dinar', nameZh: '科威特第纳尔' },
  NOK: { symbol: 'kr', name: 'Norwegian Krone', nameZh: '挪威克朗' },
  NZD: { symbol: 'NZ$', name: 'New Zealand Dollar', nameZh: '新西兰元' },
  SEK: { symbol: 'kr', name: 'Swedish Krona', nameZh: '瑞典克朗' },
  KZT: { symbol: '₸', name: 'Kazakhstani Tenge', nameZh: '哈萨克斯坦坚戈' },
  VND: { symbol: '₫', name: 'Vietnamese Dong', nameZh: '越南盾' },
};

/**
 * 汇率API配置
 */
export const EXCHANGE_RATE_API = {
  // 主服务: FX_PRIMARY_NAME（见 external-endpoints；免费层 1500 请求/月）
  primary: {
    // 展示名含域名，必须走 external-endpoints（.cn 构建期替换为 cn-static）
    name: FX_PRIMARY_NAME,
    baseUrl: FX_PRIMARY_BASE_URL,
    apiKey: process.env.EXCHANGE_RATE_API_KEY || '',
    endpoints: {
      latest: '/latest/CNY', // 基础货币为CNY
      pair: '/pair/CNY/{target}',
      historical: '/history/CNY/{date}', // YYYY-MM-DD格式
    },
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'UsedFarmMach/1.0 (https://usedfarmmach.com)',
    },
    timeout: 5000, // 5秒超时
    rateLimit: {
      requestsPerMinute: 5,
    },
    retry: {
      attempts: 3,
      delay: 1000,
      backoff: true,
    },
  },
  
  // 备用服务: Frankfurter.app (免费、无限制)
  fallback: {
    name: FX_FALLBACK_NAME,
    baseUrl: FX_FALLBACK_BASE_URL,
    apiKey: '', // 无需API密钥
    endpoints: {
      latest: '/latest?base=CNY',
      pair: '/latest?base=CNY&symbols={target}',
      historical: '/{date}?base=CNY', // YYYY-MM-DD格式
    },
    headers: {
      'Content-Type': 'application/json',
    },
    timeout: 3000, // 3秒超时
    rateLimit: {
      requestsPerMinute: 10,
    },
    retry: {
      attempts: 3,
      delay: 1000,
      backoff: true,
    },
  },
  
  // 本地缓存配置
  cache: {
    ttl: 86400, // 24小时（秒）
    maxEntries: 100, // 最大缓存条目数
    staleWhileRevalidate: 3600, // 重新验证时的过期宽限时间（秒）
  },
};

/**
 * 汇率更新策略配置
 */
export const UPDATE_STRATEGY = {
  // 定时任务配置
  cronSchedule: '0 2 * * *', // 每天凌晨2点更新（UTC时间）
  
  // 更新频率
  frequency: {
    baseUpdate: 'daily' as const, // 基础更新频率
    emergencyUpdate: 'manual' as const, // 紧急更新（手动触发）
    onDemandUpdate: true, // 是否支持按需更新
  },
  
  // 更新条件
  conditions: {
    // 36 小时 = 容忍 cron（每日一次）漏跑一轮仍使用真实库内汇率。
    // 取 24 时，稳态下库内值年龄贴身跑在阈值上限，漏跑一轮即静默回落静态快照；
    // 取 36 只影响「极端行情下最多用 36 小时前的汇率」，代价远小于「无声退回旧快照」。
    maxAgeHours: 36, // 最大数据年龄（小时）
    minConfidence: 0.8, // 最小置信度
    retryAttempts: 3, // 重试次数
    retryDelayMs: 1000, // 重试延迟（毫秒）
  },
  
  // 失败降级策略
  fallbackStrategy: {
    enableCacheFallback: true, // 启用缓存回退
    enableStaticFallback: true, // 启用静态值回退
    /**
     * 静态快照的**基准日**（ISO）。
     *
     * 🔴 对外展示必须用这个日期，绝不能用请求时刻。此前的实现把 lastUpdated 填成
     * `new Date()`，导致「一个月前的死值」在页面上看起来是「刚刚更新」—— 属于
     * 诚信问题，不是显示瑕疵。回落静态兜底时，lastUpdated 一律取本字段。
     */
    snapshotAt: '2026-10-09T00:00:00.000Z',
    staticRates: {
      // 1 CNY = X 外币；快照基准 2026-10-09（Frankfurter，RUB 由 USD/RUB≈85.16 与 USD/CNY≈6.69 推算≈12.73）
      // 仅作离线兜底；每日 cron（fix/exchange-rate-wiring）从实时源刷新并落库后覆盖此处。
      CNY: 1,
      USD: 0.14943,
      EUR: 0.13335,
      GBP: 0.11303,
      JPY: 23.648,
      AUD: 0.21405,
      CAD: 0.21258,
      CHF: 0.12419,
      RUB: 12.73,
      INR: 14.4549,
      BRL: 0.74789,
      MXN: 2.7196,
      KRW: 200.46,
      TRY: 7.3479,
      ZAR: 2.4705,
      // ── V1.0 F-02 扩展 35 币：1 CNY = X 外币，与 SUPPORTED_CURRENCIES 逐项对齐 ──
      AED: 0.5486,
      AFN: 10.55,
      ALL: 13.82,
      AMD: 57.55,
      ANG: 0.2672,
      ARS: 216.3,
      AZN: 0.2540,
      BDT: 18.23,
      BGN: 0.2608,
      BND: 0.2005,
      BOB: 1.0331,
      BYN: 0.4693,
      CLP: 141.96,
      COP: 597.7,
      CRC: 74.72,
      CZK: 3.454,
      DKK: 0.9935,
      DOP: 8.667,
      EGP: 7.173,
      ETB: 20.92,
      GEL: 0.4035,
      GHS: 2.2415,
      HKD: 1.1656,
      HUF: 53.34,
      IDR: 2200, // 1 CNY ≈ 2,200 IDR（AI 计费 U=1000 口径另见 credits/fx.ts，勿混用）
      ILS: 0.5454,
      ISK: 20.47,
      JOD: 0.1060,
      KES: 19.28,
      KWD: 0.04562,
      NOK: 1.5066,
      NZD: 0.2495,
      SEK: 1.4272,
      KZT: 70, // 1 CNY ≈ 70 KZT（沿用既有 AI 计费静态口径，勿改成 U=1000 单位）
      VND: 3500, // 1 CNY ≈ 3,500 VND；低于 VALIDATION.rateLimits.max=10000，可安全进下拉
    },
  },
};

/**
 * 汇率数据验证配置
 */
export const VALIDATION = {
  // 汇率值范围限制
  rateLimits: {
    min: 0.00001, // 最小汇率值
    max: 10000,   // 最大汇率值
  },
  
  // 波动率阈值（24小时内）
  volatilityThresholds: {
    warning: 0.05,  // 警告阈值：5%波动
    critical: 0.10, // 临界阈值：10%波动
    extreme: 0.20,  // 极端阈值：20%波动
  },
  
  // 数据质量检查
  qualityChecks: {
    checkFreshness: true, // 检查数据新鲜度
    checkVolatility: true, // 检查波动率
    checkSourceConsistency: true, // 检查数据源一致性
    checkArbitrage: true, // 检查套利机会
  },
};

/**
 * 监控和日志配置
 */
export const MONITORING = {
  // 日志级别
  logLevel: process.env.NODE_ENV === 'production' ? 'warn' : 'info' as const,
  
  // 监控指标
  metrics: {
    trackApiResponseTime: true,
    trackCacheHitRate: true,
    trackUpdateSuccessRate: true,
    trackErrorRates: true,
  },
  
  // 告警阈值
  alerts: {
    apiErrorRateThreshold: 0.1, // API错误率超过10%触发告警
    cacheMissRateThreshold: 0.5, // 缓存命中率低于50%触发告警
    dataStalenessThreshold: 48, // 数据陈旧超过48小时触发告警
    volatilityAlertThreshold: 0.1, // 波动率超过10%触发告警
  },
};

export default {
  SUPPORTED_CURRENCIES,
  CURRENCY_INFO,
  EXCHANGE_RATE_API,
  UPDATE_STRATEGY,
  VALIDATION,
  MONITORING,
};