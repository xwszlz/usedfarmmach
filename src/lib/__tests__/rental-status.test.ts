import { describe, it, expect } from "vitest";
import { canTransitionRentalStatus, isRentalStatus } from "@/lib/rental-status";

describe("F-08 租赁线下成交状态机", () => {
  it("合法迁移：available → rented → completed，rented → available", () => {
    expect(canTransitionRentalStatus("available", "rented")).toBe(true);
    expect(canTransitionRentalStatus("rented", "completed")).toBe(true);
    expect(canTransitionRentalStatus("rented", "available")).toBe(true);
  });

  it("非法跳转一律拒绝（禁止跳过线下成交过程）", () => {
    expect(canTransitionRentalStatus("available", "completed")).toBe(false);
    expect(canTransitionRentalStatus("completed", "available")).toBe(false);
    expect(canTransitionRentalStatus("completed", "rented")).toBe(false);
  });

  it("未知状态 / 同状态幂等", () => {
    expect(isRentalStatus("sold")).toBe(false);
    expect(canTransitionRentalStatus("sold", "rented")).toBe(false);
    expect(canTransitionRentalStatus("available", "available")).toBe(true);
  });
});
