/**
 * upsert-exchange-rates.ts — 汇率 CSV/JSON 入参幂等落库（V1.0 F-02）
 *
 * 用法：
 *   npx tsx scripts/upsert-exchange-rates.ts rates.csv --dry-run
 *   npx tsx scripts/upsert-exchange-rates.ts rates.json --source manual-import --log /var/log/fx-import.log
 *   cat rates.csv | npx tsx scripts/upsert-exchange-rates.ts --format csv --dry-run
 *
 * 输入行字段：`code,rate,snapshotAt`；JSON 支持数组或 `{rates:[...]}` / `{data:[...]}`。
 * 语义：1 CNY = rate 外币（与 UPDATE_STRATEGY.fallbackStrategy.staticRates 同口径）。
 *
 * 🔴 幂等与诚信底线：
 *   - 复合唯一键 `(baseCurrency, targetCurrency, effectiveDate)` 由 Prisma upsert 命中；
 *   - effectiveDate / lastUpdated 一律取入参 snapshotAt，**绝不用 now()**；
 *     否则同一份数据重复运行时间不同 → 非幂等，且会把旧快照伪装成"刚刚更新"。
 *   - 本脚本只读本地文件/stdin + 写业务库，不发任何网络请求、不新增依赖。
 */

import { appendFile, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { PrismaClient } from "@prisma/client";

/** 与 VALIDATION.rateLimits.max 对齐；越南盾约 3500，处于界内 */
const MAX_RATE = 10000;
const CODE_PATTERN = /^[A-Z]{3}$/;

export interface RateInputRow {
  code: string;
  rate: number;
  snapshotAt: string;
}

export interface NormalizedRateRow {
  code: string;
  rate: number;
  snapshotAt: string; // 统一为 ISO 字符串
  effectiveDate: Date;
}

export interface ExchangeRateWhereUniqueInput {
  baseCurrency_targetCurrency_effectiveDate: {
    baseCurrency: string;
    targetCurrency: string;
    effectiveDate: Date;
  };
}

export interface ExchangeRateWriteData {
  rate: number;
  source: string;
  lastUpdated: Date;
  effectiveDate: Date;
}

export interface ExchangeRateUpsertArgs {
  where: ExchangeRateWhereUniqueInput;
  create: ExchangeRateWriteData & { baseCurrency: string; targetCurrency: string };
  update: ExchangeRateWriteData;
}

/** 结构化注入口：生产传 PrismaClient，单测传内存 mock，不连真库 */
export interface ExchangeRateWriter {
  exchangeRate: {
    upsert(args: ExchangeRateUpsertArgs): Promise<unknown>;
  };
}

export interface UpsertOptions {
  baseCurrency?: string;
  source?: string;
  dryRun?: boolean;
  log?: (message: string) => void;
}

export interface UpsertResult {
  inputRows: number;
  plannedRows: number;
  writtenRows: number;
  effectiveDates: string[];
  keys: string[];
  dryRun: boolean;
}

function normalizeCode(value: unknown): string {
  const code = typeof value === "string" ? value.trim().toUpperCase() : "";
  if (!CODE_PATTERN.test(code)) {
    throw new Error(`币种代码非法：${String(value)}（应为 3 位大写字母）`);
  }
  return code;
}

function normalizeRate(value: unknown): number {
  const rate = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(rate) || rate <= 0 || rate > MAX_RATE) {
    throw new Error(`汇率非法：${String(value)}（需在 (0, ${MAX_RATE}] 内）`);
  }
  return rate;
}

function normalizeSnapshotAt(value: unknown): string {
  const raw = typeof value === "string" ? value.trim() : "";
  const time = Date.parse(raw);
  if (!raw || !Number.isFinite(time)) {
    throw new Error(`snapshotAt 非法：${String(value)}（需可被 Date.parse 解析）`);
  }
  return new Date(time).toISOString();
}

function splitCsvLine(line: string): string[] {
  return line
    .split(",")
    .map((cell) => cell.trim().replace(/^"(.*)"$/, "$1"));
}

/** CSV 解析：表头必须含 code,rate,snapshotAt；# 开头为注释行 */
export function parseCsv(text: string): RateInputRow[] {
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"));
  if (lines.length === 0) return [];

  const header = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const indexCode = header.indexOf("code");
  const indexRate = header.indexOf("rate");
  const indexSnapshot = header.indexOf("snapshotat");
  if (indexCode < 0 || indexRate < 0 || indexSnapshot < 0) {
    throw new Error("CSV 表头必须包含 code,rate,snapshotAt");
  }

  return lines.slice(1).map((line, i) => {
    const cells = splitCsvLine(line);
    return {
      code: normalizeCode(cells[indexCode]),
      rate: normalizeRate(cells[indexRate]),
      snapshotAt: normalizeSnapshotAt(cells[indexSnapshot]),
    };
  });
}

/** JSON 解析：支持行数组、{rates:[...]}、{data:[...]} */
export function parseJson(text: string): RateInputRow[] {
  const parsed: unknown = JSON.parse(text.replace(/^\uFEFF/, ""));
  const list: unknown = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object"
      ? ((parsed as { rates?: unknown }).rates ?? (parsed as { data?: unknown }).data)
      : undefined;
  if (!Array.isArray(list)) {
    throw new Error("JSON 需为数组，或包含 rates/data 数组的对象");
  }
  return list.map((item, i) => {
    if (!item || typeof item !== "object") {
      throw new Error(`JSON 第 ${i + 1} 行不是对象`);
    }
    const row = item as Record<string, unknown>;
    return {
      code: normalizeCode(row.code),
      rate: normalizeRate(row.rate),
      snapshotAt: normalizeSnapshotAt(row.snapshotAt),
    };
  });
}

export function parseRateInput(
  text: string,
  format: "csv" | "json" | "auto" = "auto"
): RateInputRow[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  const detected =
    format === "auto" ? (trimmed.startsWith("{") || trimmed.startsWith("[") ? "json" : "csv") : format;
  return detected === "json" ? parseJson(text) : parseCsv(text);
}

export function buildUpsertArgs(
  row: RateInputRow,
  options: UpsertOptions = {}
): ExchangeRateUpsertArgs {
  const baseCurrency = options.baseCurrency ?? "CNY";
  const effectiveDate = new Date(row.snapshotAt); // 已由 normalizeSnapshotAt 校验
  const data: ExchangeRateWriteData = {
    rate: row.rate,
    source: options.source ?? "manual-import",
    // 两个时间字段都钉在入参快照时刻；写 now() 等于伪造新鲜度。
    lastUpdated: effectiveDate,
    effectiveDate,
  };
  return {
    where: {
      baseCurrency_targetCurrency_effectiveDate: {
        baseCurrency,
        targetCurrency: row.code,
        effectiveDate,
      },
    },
    create: { baseCurrency, targetCurrency: row.code, ...data },
    update: { ...data },
  };
}

/**
 * 幂等写入：同一复合键在单批内去重（后者胜出），再逐行 upsert。
 * dry-run 不触碰 writer，仅产出计划与日志。
 */
export async function upsertExchangeRates(
  client: ExchangeRateWriter,
  rows: RateInputRow[],
  options: UpsertOptions = {}
): Promise<UpsertResult> {
  const baseCurrency = options.baseCurrency ?? "CNY";
  const unique = new Map<string, NormalizedRateRow>();

  for (const raw of rows) {
    const row: NormalizedRateRow = {
      code: normalizeCode(raw.code),
      rate: normalizeRate(raw.rate),
      snapshotAt: normalizeSnapshotAt(raw.snapshotAt),
      effectiveDate: new Date(normalizeSnapshotAt(raw.snapshotAt)),
    };
    const key = `${baseCurrency}|${row.code}|${row.snapshotAt}`;
    if (unique.has(key)) {
      options.log?.(`skip-duplicate-in-input key=${key} rate=${row.rate}`);
    }
    unique.set(key, row); // 重复键后者胜出，保证同批结果确定
  }

  let written = 0;
  for (const [key, row] of unique) {
    const args = buildUpsertArgs(row, options);
    if (options.dryRun) {
      options.log?.(`[dry-run] upsert key=${key} rate=${row.rate}`);
      continue;
    }
    await client.exchangeRate.upsert(args);
    written++;
    options.log?.(`upsert key=${key} rate=${row.rate} lastUpdated=${row.snapshotAt}`);
  }

  return {
    inputRows: rows.length,
    plannedRows: unique.size,
    writtenRows: written,
    effectiveDates: [...new Set([...unique.values()].map((r) => r.snapshotAt))],
    keys: [...unique.keys()],
    dryRun: options.dryRun === true,
  };
}

export interface CliArgs {
  input?: string;
  format: "csv" | "json" | "auto";
  dryRun: boolean;
  baseCurrency: string;
  source: string;
  logFile?: string;
  databaseUrl?: string;
}

function takeValue(argv: string[], index: number, flag: string): string {
  const value = argv[index + 1];
  if (!value || value.startsWith("--")) {
    throw new Error(`${flag} 缺少取值`);
  }
  return value;
}

export function parseCliArgs(argv: string[]): CliArgs {
  const args: CliArgs = {
    format: "auto",
    dryRun: false,
    baseCurrency: "CNY",
    source: "manual-import",
  };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === "--dry-run" || flag === "--dryRun") {
      args.dryRun = true;
    } else if (flag === "--input") {
      args.input = takeValue(argv, i++, flag);
    } else if (flag.startsWith("--input=")) {
      args.input = flag.slice("--input=".length);
    } else if (flag === "--format") {
      const value = takeValue(argv, i++, flag).toLowerCase();
      if (value !== "csv" && value !== "json" && value !== "auto") {
        throw new Error(`--format 仅支持 csv|json|auto：${value}`);
      }
      args.format = value;
    } else if (flag === "--base") {
      args.baseCurrency = normalizeCode(takeValue(argv, i++, flag));
    } else if (flag === "--source") {
      args.source = takeValue(argv, i++, flag);
    } else if (flag === "--log") {
      args.logFile = takeValue(argv, i++, flag);
    } else if (flag === "--database-url") {
      args.databaseUrl = takeValue(argv, i++, flag);
    } else if (!flag.startsWith("-") && !args.input) {
      args.input = flag;
    } else {
      throw new Error(`未知参数：${flag}`);
    }
  }
  return args;
}

async function readStdin(): Promise<string> {
  if (process.stdin.isTTY) {
    throw new Error("未提供输入文件；请用 --input <path>、位置参数或 stdin 管道传入 CSV/JSON");
  }
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
  }
  return Buffer.concat(chunks).toString("utf8");
}

export async function runCli(argv: string[] = process.argv.slice(2)): Promise<UpsertResult> {
  const args = parseCliArgs(argv);
  const text = args.input
    ? await readFile(resolve(process.cwd(), args.input), "utf8")
    : await readStdin();
  const rows = parseRateInput(text, args.format);
  if (rows.length === 0) throw new Error("输入为空，没有可写入的汇率行");

  const logs: string[] = [];
  const log = (message: string): void => {
    const line = `[${new Date().toISOString()}] ${message}`;
    logs.push(line);
    console.log(line);
  };

  let prisma: PrismaClient | undefined;
  let writer: ExchangeRateWriter;
  if (args.dryRun) {
    writer = {
      exchangeRate: {
        upsert: async () => {
          throw new Error("dry-run 模式禁止写库");
        },
      },
    };
  } else {
    prisma = args.databaseUrl
      ? new PrismaClient({ datasources: { db: { url: args.databaseUrl } } })
      : new PrismaClient();
    writer = prisma as unknown as ExchangeRateWriter;
  }

  try {
    const result = await upsertExchangeRates(writer, rows, {
      baseCurrency: args.baseCurrency,
      source: args.source,
      dryRun: args.dryRun,
      log,
    });
    log(
      `完成：输入 ${result.inputRows} 行 / 计划 ${result.plannedRows} 行 / ` +
        `实际写库 ${result.writtenRows} 行 / effectiveDate=${result.effectiveDates.join(",") || "无"}`
    );
    return result;
  } finally {
    await prisma?.$disconnect();
    if (args.logFile) {
      await appendFile(resolve(process.cwd(), args.logFile), `${logs.join("\n")}\n`, "utf8");
    }
  }
}

// 仅在直接执行脚本时启动 CLI；被单测 import 时保持纯函数模块。
const invokedAsScript = process.argv[1]
  ? /(^|\/)upsert-exchange-rates\.(ts|js)$/.test(process.argv[1].replace(/\\/g, "/"))
  : false;
if (invokedAsScript) {
  runCli().catch((error: unknown) => {
    console.error(`FATAL: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
}
