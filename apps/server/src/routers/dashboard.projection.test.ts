import { describe, expect, it } from "vite-plus/test";
import { computeMonthProjection } from "@/routers/dashboard";

// Fixed "today" so the month-to-date detection is deterministic.
const TODAY = new Date(2026, 11, 17); // Dec 17, 2026

describe("computeMonthProjection", () => {
  it("projects the month end from the month-to-date pace", () => {
    const projection = computeMonthProjection(
      { from: "2026-12-01", to: "2026-12-17" },
      12715,
      256969,
      TODAY,
    );
    expect(projection).toEqual({
      projectedExpense: 12715 * 31,
      dailyPace: 12715,
      avgMonthlyExpense: 256969,
      daysElapsed: 17,
      daysInMonth: 31,
    });
  });

  it("returns null when the range does not start at the month start", () => {
    expect(
      computeMonthProjection(
        { from: "2026-12-05", to: "2026-12-17" },
        12715,
        256969,
        TODAY,
      ),
    ).toBeNull();
  });

  it("returns null when the range ends before today", () => {
    expect(
      computeMonthProjection(
        { from: "2026-12-01", to: "2026-12-15" },
        12715,
        256969,
        TODAY,
      ),
    ).toBeNull();
  });

  it("returns null for a full past month", () => {
    expect(
      computeMonthProjection(
        { from: "2026-11-01", to: "2026-11-30" },
        12715,
        256969,
        TODAY,
      ),
    ).toBeNull();
  });

  it("returns null without a range", () => {
    expect(computeMonthProjection({}, 12715, 256969, TODAY)).toBeNull();
  });

  it("returns null when a bound is missing", () => {
    expect(
      computeMonthProjection({ from: "2026-12-01" }, 12715, 256969, TODAY),
    ).toBeNull();
    expect(
      computeMonthProjection({ to: "2026-12-17" }, 12715, 256969, TODAY),
    ).toBeNull();
  });

  it("projects February in a non-leap year", () => {
    const february = new Date(2027, 1, 10); // Feb 10, 2027
    const projection = computeMonthProjection(
      { from: "2027-02-01", to: "2027-02-10" },
      10000,
      200000,
      february,
    );
    expect(projection?.daysInMonth).toBe(28);
    expect(projection?.projectedExpense).toBe(280000);
    expect(projection?.daysElapsed).toBe(10);
  });

  it("rounds fractional averages independently", () => {
    const projection = computeMonthProjection(
      { from: "2026-12-01", to: "2026-12-17" },
      127.6,
      2569.4,
      TODAY,
    );
    expect(projection?.dailyPace).toBe(128);
    expect(projection?.avgMonthlyExpense).toBe(2569);
    // 127.6 * 31 = 3955.6
    expect(projection?.projectedExpense).toBe(3956);
  });

  it("returns null with no pace and no history", () => {
    expect(
      computeMonthProjection(
        { from: "2026-12-01", to: "2026-12-17" },
        0,
        0,
        TODAY,
      ),
    ).toBeNull();
  });

  it("keeps the projection when nothing was spent yet", () => {
    const projection = computeMonthProjection(
      { from: "2026-12-01", to: "2026-12-17" },
      0,
      256969,
      TODAY,
    );
    expect(projection).not.toBeNull();
    expect(projection?.projectedExpense).toBe(0);
    expect(projection?.avgMonthlyExpense).toBe(256969);
  });
});
