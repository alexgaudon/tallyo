import { describe, expect, it } from "vite-plus/test";
import { buildMonthlyTrendRows } from "@/routers/dashboard";

// Fixed "today" so the window bounds are deterministic.
const TODAY = new Date(2026, 11, 17); // Dec 17, 2026

describe("buildMonthlyTrendRows", () => {
  it("builds a continuous window ending at the current month", () => {
    const rows = buildMonthlyTrendRows(
      [{ month: "2026-12", income: "491660", expenses: "-216151" }],
      3,
      TODAY,
    );
    expect(rows.map((r) => r.month)).toEqual(["2026-10", "2026-11", "2026-12"]);
    // Gap months are zero-filled so the chart shows them as empty bars.
    expect(rows[0].income).toBe(0);
    expect(rows[0].expenses).toBe(0);
    expect(rows[2].label).toBe("Dec");
    expect(rows[2].income).toBe(491660);
    expect(rows[2].expenses).toBe(216151);
  });

  it("converts signed SQL sums to absolute cents", () => {
    const [row] = buildMonthlyTrendRows(
      [{ month: "2026-12", income: "-1000", expenses: "2000" }],
      1,
      TODAY,
    );
    expect(row.income).toBe(1000);
    expect(row.expenses).toBe(2000);
  });

  it("accepts numeric raw rows", () => {
    const [row] = buildMonthlyTrendRows(
      [{ month: "2026-12", income: 500, expenses: 250 }],
      1,
      TODAY,
    );
    expect(row.income).toBe(500);
    expect(row.expenses).toBe(250);
  });

  it("flags only the current month as partial", () => {
    const rows = buildMonthlyTrendRows(
      [
        { month: "2026-11", income: "10", expenses: "-5" },
        { month: "2026-12", income: "10", expenses: "-5" },
      ],
      2,
      TODAY,
    );
    expect(rows.map((r) => r.isPartial)).toEqual([false, true]);
  });

  it("spans a year boundary", () => {
    const rows = buildMonthlyTrendRows([], 3, new Date(2027, 0, 5));
    expect(rows.map((r) => r.month)).toEqual(["2026-11", "2026-12", "2027-01"]);
    expect(rows[2].label).toBe("Jan");
    expect(rows[2].isPartial).toBe(true);
  });

  it("returns exactly the requested number of months", () => {
    const rows = buildMonthlyTrendRows([], 12, TODAY);
    expect(rows).toHaveLength(12);
    expect(rows.at(-1)?.month).toBe("2026-12");
    expect(rows[0].month).toBe("2026-01");
  });
});
