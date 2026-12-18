import { describe, expect, it } from "vite-plus/test";
import {
  computeKpiComparison,
  percentChange,
  savingsRateOf,
} from "@/lib/period-comparison";

const baseStats = {
  totalIncome: 500000,
  totalExpenses: -300000,
  periodLengthInDays: 30,
  avgIncomeAmountPerMonth: 400000,
  avgExpenseAmountPerMonth: 250000,
  avgIncomeForWindow: null,
  avgExpenseForWindow: null,
};

describe("savingsRateOf", () => {
  it("computes the rate and rounds to a whole percent", () => {
    expect(savingsRateOf(500000, 300000)).toBe(40);
    expect(savingsRateOf(333333, 111111)).toBe(67);
  });

  it("clamps at zero when spending matches or beats income", () => {
    expect(savingsRateOf(300000, 300000)).toBe(0);
    expect(savingsRateOf(300000, 500000)).toBe(0);
  });

  it("returns zero without income", () => {
    expect(savingsRateOf(0, 50000)).toBe(0);
  });
});

describe("percentChange", () => {
  it("rounds the change versus a positive baseline", () => {
    expect(percentChange(150, 100)).toBe(50);
    expect(percentChange(95, 100)).toBe(-5);
  });

  it("keeps the sign meaningful against a negative baseline", () => {
    expect(percentChange(-150, -100)).toBe(-50);
  });

  it("saturates when the baseline is zero", () => {
    expect(percentChange(100, 0)).toBe(100);
    expect(percentChange(-100, 0)).toBe(-100);
    expect(percentChange(0, 0)).toBe(0);
  });
});

describe("computeKpiComparison", () => {
  it("uses window averages on the average basis", () => {
    const comparison = computeKpiComparison(
      {
        ...baseStats,
        avgIncomeForWindow: 450000,
        avgExpenseForWindow: 280000,
      },
      { totalIncome: 900000, totalExpenses: 600000 },
      "average",
    );

    expect(comparison?.current).toEqual({
      income: 500000,
      expenses: 300000,
      net: 200000,
      savingsRate: 40,
    });
    expect(comparison?.expected).toEqual({
      income: 450000,
      expenses: 280000,
      net: 170000,
      savingsRate: 38,
    });
  });

  it("falls back to the monthly pace scaled to the period length", () => {
    const comparison = computeKpiComparison(
      { ...baseStats, periodLengthInDays: 60 },
      null,
      "average",
    );

    // 60 days is two "months" at the 30-day convention.
    expect(comparison?.expected.income).toBe(800000);
    expect(comparison?.expected.expenses).toBe(500000);
  });

  it("reads the previous period on the previous basis", () => {
    const comparison = computeKpiComparison(
      baseStats,
      { totalIncome: 400000, totalExpenses: 250000 },
      "previous",
    );

    expect(comparison?.expected.income).toBe(400000);
    expect(comparison?.expected.expenses).toBe(250000);
    expect(comparison?.expected.net).toBe(150000);
  });

  it("ignores the previous totals on the average basis", () => {
    const comparison = computeKpiComparison(
      baseStats,
      { totalIncome: 900000, totalExpenses: 600000 },
      "average",
    );

    expect(comparison?.expected.income).toBe(400000);
  });

  it("returns null when there is no history to compare against", () => {
    expect(
      computeKpiComparison(
        {
          totalIncome: 500000,
          totalExpenses: -300000,
          avgIncomeAmountPerMonth: 0,
          avgExpenseAmountPerMonth: 0,
          avgIncomeForWindow: null,
          avgExpenseForWindow: null,
        },
        null,
        "average",
      ),
    ).toBeNull();

    expect(
      computeKpiComparison(
        baseStats,
        { totalIncome: 0, totalExpenses: 0 },
        "previous",
      ),
    ).toBeNull();
  });
});
