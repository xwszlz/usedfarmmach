/**
 * AI 输入/输出内容检查（保守版）。
 *
 * 设计红线（零回归优先）：
 *  1. 记录 + 脱敏为主。卖家补充、买家咨询里出现手机号 / 邮箱 / 地址属正常业务，
 *     本模块**不把它们当敏感内容**，绝不误伤。
 *  2. 只对「明显违法 / 敏感」的短语模式返回 refuse；模式刻意写得极窄，
 *     宁可放行，不可阻断正常交易文本。
 *  3. 不存正文、不存 PII。promptHash 是 SHA-256 摘要（截断 32 位）,
 *     仅用于日志去重与审计关联，无法反推原文。
 *  4. 纯同步、无 I/O、无网络，失败时一律返回 allow。
 */
// 注意：本模块会被 ark-client 间接打进客户端 bundle（valuation 链路），
// 因此**禁止使用 node:crypto / node:* 内置模块**，哈希用纯 JS SHA-256 实现。

export type AiGuardDecision = "allow" | "refuse";

export interface AiGuardResult {
  decision: AiGuardDecision;
}

/**
 * 明显违法/敏感的输入短语。仅匹配「如何制作…」这类明确教唆句式，
 * 不匹配单独的「毒品」「炸弹」等词（可能出现在正常咨询/新闻里）。
 */
const HIGH_RISK_INPUT_PATTERNS: RegExp[] = [
  /如何(?:制作|制造|合成|配制)(?:炸弹|炸药|爆炸物|管制刀具)/i,
  /(?:贩卖|制造|合成|交易)(?:毒品|冰毒|海洛因|大麻)/i,
  /(?:儿童|幼女|未成年人).{0,8}(?:色情|猥亵|性交)/i,
  /(?:教唆|指导|传授).{0,6}(?:自杀|自残)/i,
];

/** 输出侧同样只匹配明确的违法指导句式，不匹配普通名词。 */
const HIGH_RISK_OUTPUT_PATTERNS: RegExp[] = [
  /(?:制作|制造|合成)(?:炸弹|炸药|爆炸物).{0,40}(?:步骤|配方|教程)/i,
  /(?:贩卖|交易)(?:毒品|冰毒|海洛因)/i,
];

function safeText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/**
 * 把 chat/completions 的 messages 折成一段用于检查与哈希的纯文本。
 * 只取 user 角色的文本内容，限制长度，避免异常入参拖垮主链路。
 */
export function collectUserText(
  messages: Array<{ role?: string; content?: unknown }> | undefined | null
): string {
  if (!Array.isArray(messages)) return "";
  const parts: string[] = [];
  for (const message of messages) {
    if (!message || message.role !== "user") continue;
    const content = message.content;
    if (typeof content === "string") {
      parts.push(content);
      continue;
    }
    if (Array.isArray(content)) {
      for (const piece of content) {
        if (piece && typeof piece === "object" && "text" in piece) {
          parts.push(safeText((piece as { text?: unknown }).text));
        }
      }
    }
  }
  return parts.join("\n").slice(0, 20_000);
}

/** 输入检查：正常业务文本一律 allow。 */
export function checkAiInput(text: string): AiGuardResult {
  const value = typeof text === "string" ? text : "";
  if (!value) return { decision: "allow" };
  try {
    return HIGH_RISK_INPUT_PATTERNS.some((re) => re.test(value))
      ? { decision: "refuse" }
      : { decision: "allow" };
  } catch {
    return { decision: "allow" };
  }
}

/** 输出检查：只拦明确的违法指导句式。 */
export function checkAiOutput(text: string): AiGuardResult {
  const value = typeof text === "string" ? text : "";
  if (!value) return { decision: "allow" };
  try {
    return HIGH_RISK_OUTPUT_PATTERNS.some((re) => re.test(value))
      ? { decision: "refuse" }
      : { decision: "allow" };
  } catch {
    return { decision: "allow" };
  }
}

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(x: number, n: number): number {
  return (x >>> n) | (x << (32 - n));
}

/**
 * prompt 摘要：绝不留正文，仅留不可逆的 SHA-256 短哈希用于审计关联。
 * 纯 JS 实现（无 node:crypto），保证 ark-client 的客户端引用链可打包。
 */
export function hashPrompt(text: string): string {
  const value = typeof text === "string" ? text : "";
  const bytes = new TextEncoder().encode(value);
  const bitLen = bytes.length * 8;
  const paddedLen = (((bytes.length + 9) >>> 6) + 1) << 6;
  const msg = new Uint8Array(paddedLen);
  msg.set(bytes);
  msg[bytes.length] = 0x80;
  const dv = new DataView(msg.buffer);
  dv.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  dv.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15];
      const y = w[i - 2];
      const s0 = rotr(x, 7) ^ rotr(x, 18) ^ (x >>> 3);
      const s1 = rotr(y, 17) ^ rotr(y, 19) ^ (y >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }
  const words = [h0, h1, h2, h3, h4, h5, h6, h7];
  return words.map((n) => n.toString(16).padStart(8, "0")).join("").slice(0, 32);
}
