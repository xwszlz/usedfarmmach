/**
 * 单测：汇率幂等 upsert 脚本（scripts/upsert-exchange-rates.ts）
 *
 * 用内存 writer 替代 PrismaClient，**不连真库**。重点钉住三件事：
 *   1. 同入参跑两次，复合键行数不变；
 *   2. effectiveDate / lastUpdated 永远等于入参 snapshotAt，绝不出现 now()；
 *   3. dry-run 不触碰 writer，且同批重复键被确定性去重。
 */
import { describe, it, expect } from "vitest";
import {
  parseRateInput,
  upsertExchangeRates,
  type ExchangeRateUpsertArgs,
  type ExchangeRateWriter,
  type RateInputRow,
} from "../../../../scripts/upsert-exchange-rates";

const SNAPSHOT = "2026-10-09T00:00:00.000Z";

interface StoredRow {
  rate: number;
  lastUpdated: string;
  effectiveDate: string;
}

class MemoryExchangeRateWriter implements ExchangeRateWriter {
  readonly rows = new Map<string, StoredRow>();

  readonly exchangeRate = {
    upsert: async (args: ExchangeRateUpsertArgs): Promise<StoredRow> => {
      const key = args.where.baseCurrency_targetCurrency_effectiveDate;
      const composite = [
        key.baseCurrency,
        key.targetCurrency,
        key.effectiveDate.toISOString(),
      ].join("|");
      const previous = this.rows.get(composite);
      const data = previous ? args.update : args.create;
      const stored: StoredRow = {
        rate: data.rate,
        lastUpdated: data.lastUpdated.toISOString(),
        effectiveDate: data.effectiveDate.toISOString(),
      };
      this.rows.set(composite, stored);
      return stored;
    },
  };
}

describe("upsert-exchange-rates 幂等性", () => {
  it("同一份 CSV 入参执行两次，行数不变且快照时刻固定", async () => {
    const csv = [
      "code,rate,snapshotAt",
      `USD,0.14943,${SNAPSHOT}`,
      `VND,3500,${SNAPSHOT}`,
      "",
    ].join("\n");
    const rows: RateInputRow[] = parseRateInput(csv, "csv");
    const writer = new MemoryExchangeRateWriter();

    const first = await upsertExchangeRates(writer, rows, { log: () => {} });
    const second = await upsertExchangeRates(writer, rows, { log: () => {} });

    expect(first.writtenRows).toBe(2);
    expect(second.writtenRows).toBe(2);
    expect(writer.rows.size).toBe(2);
    expect(second.effectiveDates).toEqual([SNAPSHOT]);
    for (const stored of writer.rows.values()) {
      expect(stored.effectiveDate).toBe(SNAPSHOT);
      expect(stored.lastUpdated).toBe(SNAPSHOT);
    }
  });

  it("JSON 同批重复键后者胜出，dry-run 完全不写库", async () => {
    const json = JSON.stringify({
      rates: [
        { code: "EUR", rate: 0.13335, snapshotAt: "2026-10-09" },
        { code: "EUR", rate: 0.13336, snapshotAt: "2026-10-09" },
      ],
    });
    const rows: RateInputRow[] = parseRateInput(json, "json");
    const writer = new MemoryExchangeRateWriter();

    const dry = await upsertExchangeRates(writer, rows, { dryRun: true, log: () => {} });
    expect(dry.plannedRows).toBe(1);
    expect(dry.writtenRows).toBe(0);
    expect(writer.rows.size).toBe(0);

    const real = await upsertExchangeRates(writer, rows, { log: () => {} });
    expect(real.writtenRows).toBe(1);
    expect([...writer.rows.values()][0].rate).toBe(0.13336);
    expect([...writer.rows.values()][0].lastUpdated).toBe(SNAPSHOT);
  });

  it("拒绝超上限、空 snapshotAt 的入参（防止用 now() 兜底）", () => {
    expect(() =>
      parseRateInput(`code,rate,snapshotAt\nVND,12000,${SNAPSHOT}`, "csv")
    ).toThrow(/10000/);
    expect(() =>
      parseRateInput("code,rate,snapshotAt\nUSD,0.14943,", "csv")
    ).toThrow(/snapshotAt/);
  });
});
