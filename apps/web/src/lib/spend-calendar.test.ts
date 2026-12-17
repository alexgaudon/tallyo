import { describe, expect, it } from "vite-plus/test";
import {
  buildSpendCalendarCells,
  countNoSpendDays,
  shiftMonth,
  spendIntensity,
  type DaySpend,
} from "@/lib/spend-calendar";

// Fixed "today" so elapsed-day logic is deterministic.
const TODAY = new Date(2026, 11, 17); // Dec 17, 2026

function decemberSpend(overrides: Record<string, number>): DaySpend[] {
  return Object.entries(overrides).map(([date, amount]) => ({
    date,
    amount,
    count: 1,
  }));
}

describe("spendIntensity", () => {
  it("returns 0 without spend", () => {
    expect(spendIntensity(0, 1000)).toBe(0);
    expect(spendIntensity(-5, 1000)).toBe(0);
    expect(spendIntensity(500, 0)).toBe(0);
  });

  it("scales levels against the month max with square-root damping", () => {
    expect(spendIntensity(1000, 1000)).toBe(4); // max day
    expect(spendIntensity(250, 1000)).toBe(2); // sqrt(0.25) * 4
    expect(spendIntensity(25, 1000)).toBe(1); // tiny but visible
    expect(spendIntensity(562, 1000)).toBe(3); // sqrt(0.5625) * 4
  });

  it("clamps to the 0–4 range", () => {
    expect(spendIntensity(2000, 1000)).toBe(4);
  });
});

describe("buildSpendCalendarCells", () => {
  it("pads leading and trailing cells to full Sunday-first weeks", () => {
    // December 2026 starts on a Tuesday.
    const weeks = buildSpendCalendarCells("2026-12", [], TODAY);
    expect(weeks[0].map((c) => c.day)).toEqual([null, null, 1, 2, 3, 4, 5]);
    expect(weeks.every((week) => week.length === 7)).toBe(true);
    const flat = weeks.flat();
    expect(flat.filter((c) => c.date !== null)).toHaveLength(31);
  });

  it("marks days after today as future and flags today", () => {
    const weeks = buildSpendCalendarCells("2026-12", [], TODAY);
    const flat = weeks.flat();
    const today = flat.find((c) => c.date === "2026-12-17");
    const tomorrow = flat.find((c) => c.date === "2026-12-18");
    expect(today?.isToday).toBe(true);
    expect(today?.isFuture).toBe(false);
    expect(tomorrow?.isFuture).toBe(true);
  });

  it("marks every day future in a later month", () => {
    const weeks = buildSpendCalendarCells("2027-01", [], TODAY);
    const days = weeks.flat().filter((c) => c.date !== null);
    expect(days.every((c) => c.isFuture)).toBe(true);
  });

  it("scales intensity against the month's max day", () => {
    const days = decemberSpend({
      "2026-12-01": 150000, // rent dominates the scale
      "2026-12-09": 12800,
      "2026-12-17": 1889,
    });
    const flat = buildSpendCalendarCells("2026-12", days, TODAY).flat();
    expect(flat.find((c) => c.date === "2026-12-01")?.intensity).toBe(4);
    expect(flat.find((c) => c.date === "2026-12-09")?.intensity).toBe(2);
    expect(flat.find((c) => c.date === "2026-12-17")?.intensity).toBe(1);
    expect(flat.find((c) => c.date === "2026-12-02")?.intensity).toBe(0);
  });
});

describe("countNoSpendDays", () => {
  it("counts elapsed days without spend in the current month", () => {
    const days = decemberSpend({
      "2026-12-01": 150000,
      "2026-12-05": 7167,
      "2026-12-08": 1599,
    });
    // 17 elapsed days, 3 with spend.
    expect(countNoSpendDays("2026-12", days, TODAY)).toBe(14);
  });

  it("counts the full month once it has passed", () => {
    const days = decemberSpend({ "2026-11-03": 9600 });
    expect(countNoSpendDays("2026-11", days, TODAY)).toBe(29);
  });

  it("returns zero for a future month", () => {
    expect(countNoSpendDays("2027-03", [], TODAY)).toBe(0);
  });

  it("treats days with zero-amount rows as no-spend", () => {
    const days: DaySpend[] = [{ date: "2026-12-05", amount: 0, count: 0 }];
    expect(countNoSpendDays("2026-12", days, TODAY)).toBe(17);
  });
});

describe("shiftMonth", () => {
  it("steps across year boundaries", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2027-01", -1)).toBe("2026-12");
    expect(shiftMonth("2026-10", -13)).toBe("2025-09");
  });
});
