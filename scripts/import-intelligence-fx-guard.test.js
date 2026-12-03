// 灌库端汇率卡守卫断言（无依赖，node 直接跑）
const assert = require('assert');
const { shouldSkipFxCard } = require('./import-intelligence-to-cn.js');

// 1) 写死的汇率主题卡 → 跳过
const bad = {
  tags: JSON.stringify(['汇率', 'EUR/CNY', '数据口径']),
  region: '全球',
  text: 'EUR/CNY 7.91、USD/CNY 7.25、GBP/CNY 9.2（11-29 真实抓取）；EUR/RUB 无数据',
  detailedContent: '| EUR/CNY | **7.91** | 欧元挂牌价折算 |',
};
assert.strictEqual(shouldSkipFxCard(bad), true, '写死汇率卡应被跳过');

// 2) 占位符版汇率卡 → 放行（服务端实时替换）
const good = {
  tags: JSON.stringify(['汇率', 'EUR/CNY', '数据口径']),
  region: '全球',
  text: 'EUR/CNY {{EUR/CNY}}、USD/CNY {{USD/CNY}}（{{RATE_DATE}} 实时）；EUR/RUB {{EUR/RUB}}',
};
assert.strictEqual(shouldSkipFxCard(good), false, '占位符汇率卡应放行');

// 3) 非汇率主题卡，即使正文提到 7.91 → 放行
const normal = {
  tags: JSON.stringify(['重点机型', '国际挂牌价', '真实样本']),
  region: '全球',
  text: '重点机型真实挂牌：Lexion 8600 EUR477K（11-29）',
  detailedContent: '折人民币按 EUR/CNY=7.91、USD/CNY=7.25 现算。',
};
assert.strictEqual(shouldSkipFxCard(normal), false, '非汇率卡不应被跳过');

// 4) text 以 EUR/CNY 开头但无 tags 的写死卡 → 也跳过
const badNoTags = {
  tags: '[]',
  text: 'EUR/CNY 7.91 / USD/CNY 7.25，两周稳定',
};
assert.strictEqual(shouldSkipFxCard(badNoTags), true, '无tags的写死汇率卡也应跳过');

// 5) 枚举外的新牌价 → 同样跳过（守卫绝不钉死任何具体数字）
const futureRate = {
  tags: JSON.stringify(['汇率']),
  text: 'EUR/CNY 7.31、USD/CNY 6.72（本周抓取）',
};
assert.strictEqual(shouldSkipFxCard(futureRate), true, '枚举外的新牌价也应跳过');

// 6) 俄式逗号小数点 7,91 → 同样跳过
const ruRate = {
  tags: JSON.stringify(['汇率']),
  text: 'EUR/CNY 7,91 / USD/CNY 7,25',
};
assert.strictEqual(shouldSkipFxCard(ruRate), true, '俄式逗号牌价也应跳过');

// 7) 占位符只出现在详细内容、折叠态 text 仍写死 → 跳过（用户默认只看到折叠态）
const detailOnly = {
  tags: JSON.stringify(['汇率']),
  text: 'EUR/CNY 7.91 出口利润测算',
  detailedContent: 'EUR/CNY {{EUR/CNY}} 由服务端实时替换',
};
assert.strictEqual(shouldSkipFxCard(detailOnly), true, '折叠态写死也应跳过');

// 8) 折叠态合规占位符（含其它字段残留旧数字）→ 放行，服务端替换折叠态
const textDynamic = {
  tags: JSON.stringify(['汇率']),
  text: 'EUR/CNY {{EUR/CNY}}（{{RATE_DATE}} 实时）',
  detailedContent: '旧表 EUR/CNY 7.91 仅供参考',
};
assert.strictEqual(shouldSkipFxCard(textDynamic), false, '折叠态动态卡应放行');

// 9) 纯说明性汇率卡（无任何写死牌价）→ 放行，不误伤
const explainOnly = {
  tags: JSON.stringify(['汇率']),
  text: 'EUR/RUB 库内无真实记录，本期标注「今日无数据」，俄线报价前须现核卢布',
  detailedContent: '卢布牌价须现核，不沿用历史汇率',
};
assert.strictEqual(shouldSkipFxCard(explainOnly), false, '无写死牌价的说明卡应放行');

// 10) 中文动词夹数字（EUR/CNY 升至 7.91）→ 跳过
const cnVerbRate = {
  tags: JSON.stringify(['汇率']),
  text: 'EUR/CNY 升至 7.91（较上周上涨）',
};
assert.strictEqual(shouldSkipFxCard(cnVerbRate), true, '中文夹数字的写死牌价也应跳过');

// 11) 写死牌价只在详细内容表格里 → 跳过
const tableBad = {
  tags: JSON.stringify(['汇率']),
  text: '本周汇率口径说明',
  detailedContent: '| EUR/CNY | **7.91** | 欧元挂牌价折算 |',
};
assert.strictEqual(shouldSkipFxCard(tableBad), true, '详细内容表格写死牌价也应跳过');

// 12) QA BUG-FX-001 真实卡：tag 是货币对（非"汇率"）、text 中文紧贴无空格
const realLeak = {
  tags: JSON.stringify(['EUR/CNY', '7.90', '卖方窗口']),
  text: 'EUR/CNY回升至7.90(+0.6% vs 8/5 7.85)，欧元微涨，前期低位补仓利润扩大',
  detailedContent: '## EUR/CNY 汇率走势\n| EUR/CNY | 7.90 | +0.6% |\n| USD/CNY | 7.25 | 0% |',
};
assert.strictEqual(shouldSkipFxCard(realLeak), true, '货币对tag+中文紧贴的写死卡应跳过');

// 13) 无"汇率"tag 但带 GBP/CNY tag → 跳过
const gbpTag = {
  tags: JSON.stringify(['GBP/CNY', '英镑线']),
  text: 'GBP/CNY：9.2',
};
assert.strictEqual(shouldSkipFxCard(gbpTag), true, '货币对tag识别应覆盖GBP/CNY');

// 14) 无"汇率"tag 但带 USD/CNY tag → 跳过
const usdTag = {
  tags: JSON.stringify(['USD/CNY', '美元线']),
  text: 'USD/CNY约6.7',
};
assert.strictEqual(shouldSkipFxCard(usdTag), true, '货币对tag识别应覆盖USD/CNY');

// 15) 裸货币对 tag + text 不以货币对开头 → 只能靠 tag 识别主题
const pairTagOnly = {
  tags: JSON.stringify(['EUR/CNY', '卖方窗口']),
  text: '本周欧元补仓窗口打开，卖方利润扩大',
  detailedContent: '| EUR/CNY | 7.90 | 欧元挂牌价折算 |',
};
assert.strictEqual(shouldSkipFxCard(pairTagOnly), true, '裸货币对tag应能独立识别汇率主题');

// 16) 无货币对tag、text 货币对紧贴中文（无空格）→ 只能靠 text 前缀识别
const gluedNoTag = {
  tags: JSON.stringify(['卖方窗口']),
  text: 'EUR/CNY回升至7.90，欧元微涨，卖方窗口打开',
  detailedContent: '| EUR/CNY | 7.90 | 欧元挂牌价 |',
};
assert.strictEqual(shouldSkipFxCard(gluedNoTag), true, '无空格紧贴中文的货币对前缀应识别');

console.log('fx-guard checks passed (16 assertions)');
