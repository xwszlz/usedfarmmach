/**
 * AI 调用合规日志留存（fail-open）。
 *
 * 字段仅限元数据：site / route / model / decision / tokens / latency /
 * errorKind / promptHash / createdAt。**绝不存正文与 PII**。
 *
 * 🔴 fail-open 硬约束：
 *   - 不在模块顶层 import @/lib/db（db.ts 在缺 DB env 时会抛错），
 *     改为函数内动态 import，保证「表未 push / DB 不可达 / env 缺失」时
 *     绝不影响 AI 主链路。
 *   - 整个写入过程包在 try/catch 内，失败仅降级一条结构化 console 日志。
 *   - 调用方一律 fire-and-forget（void），日志不阻塞、不推迟 AI 响应。
 */
import type { AiGuardDecision } from "./ai-guard";

export interface AiCallLogEntry {
  site: string;
  route: string;
  model: string;
  decision: AiGuardDecision;
  tokens: number;
  latency: number;
  errorKind: string | null;
  promptHash: string;
}

/** 纯 JS 日志 id（无 node:crypto，保证客户端引用链可打包；格式与 cuid 类似即可）。 */
function newLogId(): string {
  return `cl${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}

export async function writeAiCallLog(entry: AiCallLogEntry): Promise<void> {
  try {
    // 动态 import：模块加载期不触碰 db.ts，避免构建/无 DB 环境被拖垮。
    const { prisma } = await import("@/lib/db");
    await prisma.$executeRaw`INSERT INTO "AiCallLog" ("id", "site", "route", "model", "decision", "tokens", "latency", "errorKind", "promptHash", "createdAt") VALUES (${newLogId()}, ${entry.site}, ${entry.route}, ${entry.model}, ${entry.decision}, ${entry.tokens}, ${entry.latency}, ${entry.errorKind}, ${entry.promptHash}, ${new Date()})`;
  } catch (err) {
    // fail-open：表不存在（尚未 db push）/ DB 不可达一律吞掉，只留 console 结构化日志。
    console.warn(
      "[ai-call-log] persist skipped (fail-open) " +
        JSON.stringify({
          site: entry.site,
          route: entry.route,
          model: entry.model,
          decision: entry.decision,
          errorKind: entry.errorKind,
          reason: err instanceof Error ? err.message : String(err),
        })
    );
  }
}
