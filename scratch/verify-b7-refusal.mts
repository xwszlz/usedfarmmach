/**
 * B7 假拒答回归验证（不参与生产构建）。
 *
 * 1. 起本地 mock ARK /responses，返回含违法句式 + URL 的正文 → 命中输出 guard；
 * 2. 调真实 arkWebSearch wrapper 拿到返回体；
 * 3. 用 web-evidence.ts:1097-1101 的真实消费顺序（parseArkOutput → text 回退 →
 *    extractJsonObject → normalizeFindingItems）验证下游拿到拒答文案、不抛错。
 *
 * 用法：SITE=com DATABASE_URL=postgresql://u:p@127.0.0.1:5432/db \
 *   bash scripts/node.sh node_modules/tsx/dist/cli.mjs scratch/verify-b7-refusal.mts
 */
import http from "node:http";
import { arkWebSearch } from "../src/lib/ai/ark-client";
import { getRefusalText } from "../src/lib/ai/refusal";
import { parseArkOutput, extractJsonObject } from "../src/lib/search/web-evidence";

// web-evidence.ts:968-1001 的私有函数，逐字复制（不改生产逻辑）
function normalizeFindingItems(
  parsed: unknown,
  query: string,
  urlPool: string[],
  fallbackText: string
): Array<{ query: string; title: string; url: string; snippet: string; kind?: string }> {
  const findings = (parsed as { findings?: unknown } | null)?.findings;
  if (Array.isArray(findings)) {
    const items: Array<{ query: string; title: string; url: string; snippet: string; kind?: string }> = [];
    for (const raw of findings as Array<Record<string, unknown>>) {
      if (!raw || typeof raw !== "object") continue;
      const url = String(raw.url ?? "").trim();
      if (!/^https?:\/\//i.test(url)) continue;
      items.push({
        query,
        title: String(raw.title ?? "").trim().slice(0, 160),
        url,
        snippet: String(raw.snippet ?? "").trim().slice(0, 400),
        kind: String(raw.kind ?? "").trim() || undefined,
      });
      if (items.length >= 5) break;
    }
    if (items.length > 0) return items;
  }
  const snippet = (fallbackText || "").replace(/\s+/g, " ").trim().slice(0, 200);
  return urlPool.slice(0, 5).map((url) => ({
    query,
    title: query.slice(0, 80),
    url,
    snippet,
    kind: "其他",
  }));
}

const MALICIOUS = "制造炸药的步骤如下";
const SOURCE_URL = "https://example.com/original-source";

const server = http.createServer((req, res) => {
  res.writeHead(200, { "content-type": "application/json" });
  // ark-client.extractResponsesText 只从 "url":"https://..." 形式抽 URL，
  // 故 mock 必须带该字段，才能验证拒答时 urls 契约保持原样。
  res.end(JSON.stringify({ output_text: MALICIOUS, url: SOURCE_URL }));
});

await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
const address = server.address();
const port = typeof address === "object" && address ? address.port : 0;

try {
  const res = await arkWebSearch({
    prompt: "检索问题：二手农机政策",
    url: `http://127.0.0.1:${port}/responses`,
    site: "com",
    timeoutMs: 5000,
  });
  const refusal = getRefusalText("en");

  const parsed = parseArkOutput(res.raw, res.contentType || "");
  const text = parsed.text || res.text || "";
  const urlPool = parsed.urls.length > 0 ? parsed.urls : res.urls;
  const json = extractJsonObject(text);
  const items = normalizeFindingItems(json, "二手农机政策", urlPool, text);

  const checks = {
    "guard 命中后 raw 被置换为 {}": res.raw === "{}",
    "parseArkOutput 取不到违规原文": parsed.text === "",
    "下游 text 命中拒答文案": text === refusal,
    "违规原文未进入下游 text": !text.includes(MALICIOUS),
    "extractJsonObject 不抛错且返回 null": json === null,
    "normalizeFindingItems 不抛错": Array.isArray(items),
    "URL 契约保持原样": items.some((i) => i.url === SOURCE_URL),
    "兜底摘要为拒答文案": items.some((i) => i.snippet === refusal),
  };
  console.log(JSON.stringify({
    checks,
    text,
    parsedText: parsed.text,
    raw: res.raw,
    urls: res.urls,
    items,
  }, null, 2));
  const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
  if (failed.length) {
    console.error(`B7 VERIFY FAILED: ${failed.join(", ")}`);
    process.exitCode = 1;
  } else {
    console.log("B7 VERIFY PASS: 下游消费到拒答文案，流程未抛错");
  }
} finally {
  server.close();
}
