import { describe, expect, it } from "vite-plus/test";
import { computeMonthProjection } from "@/routers/dashboard";

// Fixed "today" so the month-to-date detection is deterministic.
const TODAY = new Date(2026, 11, 17); // Dec 17, 2026

describe("computeMonthProjection", () => {
  it("projects the month end from actual spend and remaining daily pace", () => {
    const projection = computeMonthProjection({
      dateRange: { from: "2026-12-01", to: "2026-12-17" },
      actualExpense: 216155,
      avgMonthlyExpense: 256969,
      benchmarkMonths: 6,
      today: TODAY,
    });
    expect(projection).toEqual({
      projectedExpense: 394165,
      actualExpense: 216155,
      projectedRemaining: 178010,
      dailyPace: 12715,
      avgMonthlyExpense: 256969,
      benchmarkMonths: 6,
      daysElapsed: 17,
      daysInMonth: 31,
      daysRemaining: 14,
    });
  });

  it("uses known committed recurring spend as a floor, never an add-on", () => {
    const projection = computeMonthProjection({
      dateRange: { from: "2026-12-01", to: "2026-12-17" },
      actualExpense: 10000,
      avgMonthlyExpense: 100000,
      committedRemaining: 50000,
      committedCount: 1,
      today: TODAY,
    });
    // Pace remaining is ~8235; the committed bill floor is 50000.
    expect(projection?.projectedRemaining).toBe(50000);
    expect(projection?.projectedExpense).toBe(60000);
    expect(projection?.committedRemaining).toBe(50000);
    expect(projection?.committedCount).toBe(1);
  });

  it("does not add commitments when the generalized pace is already higher", () => {
    const projection = computeMonthProjection({
      dateRange: { from: "2026-12-01", to: "2026-12-17" },
      actualExpense: 100000,
      avgMonthlyExpense: 100000,
      committedRemaining: 50000,
      committedCount: 1,
      today: TODAY,
    });
    // Pace remaining = 100000 / 17 * 14 = 82353, greater than 50000.
    expect(projection?.projectedRemaining).toBe(82353);
    expect(projection?.projectedExpense).toBe(182353);
  });

  it("returns null when the range does not start at the month start", () => {
    expect(
      computeMonthProjection({
        dateRange: { from: "2026-12-05", to: "2026-12-17" },
        actualExpense: 216155,
        avgMonthlyExpense: 256969,
        today: TODAY,
      }),
    ).toBeNull();
  });

  it("returns null when the range ends before today", () => {
    expect(
      computeMonthProjection({
        dateRange: { from: "2026-12-01", to: "2026-12-15" },
        actualExpense: 216155,
        avgMonthlyExpense: 256969,
        today: TODAY,
      }),
    ).toBeNull();
  });

  it("returns null for a full past month", () => {
    expect(
      computeMonthProjection({
        dateRange: { from: "2026-11-01", to: "2026-11-30" },
        actualExpense: 216155,
        avgMonthlyExpense: 256969,
        today: TODAY,
      }),
    ).toBeNull();
  });

  it("returns null without a range", () => {
    expect(
      computeMonthProjection({
        dateRange: {},
        actualExpense: 216155,
        avgMonthlyExpense: 256969,
        today: TODAY,
      }),
    ).toBeNull();
  });

  it("returns null when a bound is missing", () => {
    expect(
      computeMonthProjection({
        dateRange: { from: "2026-12-01" },
        actualExpense: 216155,
        avgMonthlyExpense: 256969,
        today: TODAY,
      }),
    ).toBeNull();
    expect(
      computeMonthProjection({
        dateRange: { to: "2026-12-17" },
        actualExpense: 216155,
        avgMonthlyExpense: 256969,
        today: TODAY,
      }),
    ).toBeNull();
  });

  it("projects February in a non-leap year", () => {
    const february = new Date(2027, 1, 10); // Feb 10, 2027
    const projection = computeMonthProjection({
      dateRange: { from: "2027-02-01", to: "2027-02-10" },
      actualExpense: 100000,
      avgMonthlyExpense: 200000,
      today: february,
    });
    expect(projection?.daysInMonth).toBe(28);
    expect(projection?.daysRemaining).toBe(18);
    expect(projection?.projectedExpense).toBe(280000);
    expect(projection?.daysElapsed).toBe(10);
  });

  it("rounds fractional daily pace", () => {
    const projection = computeMonthProjection({
      dateRange: { from: "2026-12-01", to: "2026-12-17" },
      actualExpense: 2169.2,
      avgMonthlyExpense: 2569.4,
      today: TODAY,
    });
    expect(projection?.dailyPace).toBe(128);
    expect(projection?.avgMonthlyExpense).toBe(2569);
    expect(projection?.actualExpense).toBe(2169);
    expect(projection?.projectedExpense).toBe(3955);
  });

  it("returns null with no pace and no history", () => {
    expect(
      computeMonthProjection({
        dateRange: { from: "2026-12-01", to: "2026-12-17" },
        actualExpense: 0,
        avgMonthlyExpense: 0,
        today: TODAY,
      }),
    ).toBeNull();
  });

  it("keeps the projection when nothing was spent yet", () => {
    const projection = computeMonthProjection({
      dateRange: { from: "2026-12-01", to: "2026-12-17" },
      actualExpense: 0,
      avgMonthlyExpense: 256969,
      today: TODAY,
    });
    expect(projection).not.toBeNull();
    expect(projection?.projectedExpense).toBe(0);
    expect(projection?.projectedRemaining).toBe(0);
    expect(projection?.avgMonthlyExpense).toBe(256969);
  });
});
