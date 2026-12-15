/**
 * 设备「数量参数」三分法判定（发布页/编辑页/写入 API 共用口径）
 *
 * 背景：二手农机并非都按「工作小时数」计量——
 *   - 有动力/自走式设备（拖拉机、收割机、青贮机等）→ 工作小时数（workingHours）
 *   - 打捆/打包类（无动力牵引机具，按作业量计）→ 累计打捆数（baleCount）
 *   - 其他无动力机具/配件（割台、捡拾台、播种机、搂草机、裹包机等）→ 两者都不适用
 *
 * 三者互斥：发布/编辑表单按此判定只显示对应输入框，提交时只写对应字段，
 * 另一个字段显式写 null，避免「打包数被塞进工时框」这类历史脏数据。
 */

/** 有动力 / 自走式品类（显示工作小时数） */
const POWERED_CATEGORIES = [
  "青贮饲料收获机", "青贮机", "青储机", "农用拖拉机", "中型拖拉机",
  "中小型拖拉机", "大型大马力拖拉机", "拖拉机", "谷物联合收割机",
  "收割机", "收获机", "收获机械大类", "采棉机", "番茄采收机",
  "番茄收获机", "茎穗兼收机", "茎穗双收", "自走式多功能牧草叉车",
  "伸缩臂叉装车",
];

/** 打捆 / 打包品类（显示累计打捆数） */
const BALER_CATEGORIES = [
  "打捆机", "打捆机械大类", "打包机", "小方捆", "方捆打捆机",
  "青贮圆捆打捆包膜一体机", "圆捆打捆机", "方捆机", "打捆包膜机",
];

export type MetricMode = "workingHours" | "baleCount" | "none";

/**
 * 按品类名判定该设备应显示/写入哪个数量参数。
 * @param categoryNameZh 品类中英文名（发布页用户可能自定义输入，故英文也纳入匹配）
 */
/** 名字含「收获机」但实际是牵引/配套机具、无独立发动机的品类（不按工时计） */
const POWERED_NAME_EXCLUSIONS = ["甜菜收获机", "甜菜机", "牧草割晒机", "割晒机"];

export function getMetricMode(categoryNameZh?: string | null): MetricMode {
  const name = (categoryNameZh || "").trim();
  if (!name) return "none";
  if (BALER_CATEGORIES.some((c) => name.includes(c))) return "baleCount";
  if (POWERED_NAME_EXCLUSIONS.some((c) => name.includes(c))) return "none";
  if (POWERED_CATEGORIES.some((c) => name.includes(c))) return "workingHours";
  // 英文品类：baler/bale/packer/wrapper → 打捆；tractor/harvester/combine 等 → 工时
  if (/baler|bale|packer|wrapper|press|bal\s*er/i.test(name)) return "baleCount";
  if (/tractor|harvester|combine|forage|chopper|cotton picker|telehandler|telescopic/i.test(name)) {
    return "workingHours";
  }
  return "none";
}

/** 是否为打捆/打包类（baleCount 模式） */
export function isBalerCategory(categoryNameZh?: string | null): boolean {
  return getMetricMode(categoryNameZh) === "baleCount";
}
