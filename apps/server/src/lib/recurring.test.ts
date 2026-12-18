import { describe, expect, it } from "vite-plus/test";
import {
  computeCommittedRecurring,
  nextOccurrence,
  nextOccurrences,
  occurrenceAt,
  summarizeProjectedRecurring,
  type RecurrenceSpec,
} from "@/lib/recurring";

// Fixed "today" so date-dependent results are deterministic.
const TODAY = "2026-12-17";

describe("summarizeProjectedRecurring", () => {
  it("sums future unpaid occurrences without counting recorded or overdue rows", () => {
    expect(
      summarizeProjectedRecurring([
        { amount: 250000, status: "projected", isAmountEstimated: false },
        { amount: -95000, status: "projected", isAmountEstimated: true },
        { amount: -3000, status: "projected", isAmountEstimated: false },
        { amount: 100000, status: "recorded", isAmountEstimated: false },
        { amount: -5000, status: "overdue", isAmountEstimated: false },
      ]),
    ).toEqual({
      income: 250000,
      outgoing: 98000,
      net: 152000,
      estimated: true,
    });
  });

  it("reports a shortfall when outgoing exceeds income", () => {
    expect(
      summarizeProjectedRecurring([
        { amount: -3500, status: "projected", isAmountEstimated: false },
      ]),
    ).toEqual({ income: 0, outgoing: 3500, net: -3500, estimated: false });
  });
});

const weekly: RecurrenceSpec = {
  unit: "weekly",
  interval: 1,
  anchorDate: "2026-12-04", // a Friday
};

describe("occurrenceAt", () => {
  it("steps weekly occurrences by the interval", () => {
    expect(occurrenceAt(weekly, 0).toISOString().slice(0, 10)).toBe(
      "2026-12-04",
    );
    expect(occurrenceAt(weekly, 2).toISOString().slice(0, 10)).toBe(
      "2026-12-18",
    );
    expect(
      occurrenceAt({ ...weekly, interval: 2 }, 3)
        .toISOString()
        .slice(0, 10),
    ).toBe("2027-01-15");
  });

  it("clamps monthly day 31 to each month's length", () => {
    const rent: RecurrenceSpec = {
      unit: "monthly",
      interval: 1,
      anchorDate: "2026-10-31",
    };
    expect(occurrenceAt(rent, 1).toISOString().slice(0, 10)).toBe("2026-11-30");
    expect(occurrenceAt(rent, 4).toISOString().slice(0, 10)).toBe("2027-02-28");
    // Long months keep the full day.
    expect(occurrenceAt(rent, 3).toISOString().slice(0, 10)).toBe("2027-01-31");
  });

  it("honors the dayOfMonth override for monthly rules", () => {
    const payday: RecurrenceSpec = {
      unit: "monthly",
      interval: 1,
      anchorDate: "2026-11-15",
      dayOfMonth: 1,
    };
    expect(occurrenceAt(payday, 2).toISOString().slice(0, 10)).toBe(
      "2027-01-01",
    );
  });

  it("clamps a yearly Feb 29 anchor to Feb 28 in non-leap years", () => {
    const dues: RecurrenceSpec = {
      unit: "yearly",
      interval: 1,
      anchorDate: "2024-02-29",
    };
    expect(occurrenceAt(dues, 1).toISOString().slice(0, 10)).toBe("2025-02-28");
    expect(occurrenceAt(dues, 4).toISOString().slice(0, 10)).toBe("2028-02-29");
  });

  it("supports quarterly rules via monthly interval 3", () => {
    const insurance: RecurrenceSpec = {
      unit: "monthly",
      interval: 3,
      anchorDate: "2026-01-15",
    };
    expect(occurrenceAt(insurance, 2).toISOString().slice(0, 10)).toBe(
      "2026-07-15",
    );
  });
});

describe("nextOccurrences", () => {
  it("lists occurrences inside an inclusive window", () => {
    const occurrences = nextOccurrences(weekly, TODAY, "2027-01-01");
    expect(occurrences.map((o) => o.date)).toEqual([
      "2026-12-18",
      "2026-12-25",
      "2027-01-01",
    ]);
  });

  it("includes an occurrence that lands exactly on the window start", () => {
    const occurrences = nextOccurrences(weekly, "2026-12-18", "2026-12-25");
    expect(occurrences.map((o) => o.date)).toEqual([
      "2026-12-18",
      "2026-12-25",
    ]);
  });

  it("finds occurrences from an anchor years in the past", () => {
    const mortgage: RecurrenceSpec = {
      unit: "monthly",
      interval: 1,
      anchorDate: "2020-01-20",
    };
    const occurrences = nextOccurrences(mortgage, TODAY, "2026-12-31");
    expect(occurrences).toHaveLength(1);
    expect(occurrences[0].date).toBe("2026-12-20");
  });

  it("respects the rule end date", () => {
    const trial: RecurrenceSpec = {
      unit: "monthly",
      interval: 1,
      anchorDate: "2026-11-20",
      endDate: "2026-12-31",
    };
    const occurrences = nextOccurrences(trial, TODAY, "2027-06-30");
    expect(occurrences.map((o) => o.date)).toEqual(["2026-12-20"]);
  });

  it("returns nothing after the end date has passed", () => {
    const ended: RecurrenceSpec = {
      unit: "weekly",
      interval: 1,
      anchorDate: "2026-11-06",
      endDate: "2026-12-11",
    };
    expect(nextOccurrences(ended, TODAY, "2027-01-31")).toEqual([]);
  });

  it("returns nothing for an inverted window", () => {
    expect(nextOccurrences(weekly, "2026-12-25", "2026-12-18")).toEqual([]);
  });
});

describe("nextOccurrence", () => {
  it("returns today's occurrence when one is due", () => {
    const due: RecurrenceSpec = {
      unit: "monthly",
      interval: 1,
      anchorDate: "2026-11-17",
    };
    expect(nextOccurrence(due, TODAY)?.date).toBe("2026-12-17");
  });

  it("returns the first future occurrence otherwise", () => {
    expect(nextOccurrence(weekly, TODAY)?.date).toBe("2026-12-18");
  });

  it("returns null once the rule has ended", () => {
    const ended: RecurrenceSpec = {
      unit: "weekly",
      interval: 1,
      anchorDate: "2026-11-06",
      endDate: "2026-12-11",
    };
    expect(nextOccurrence(ended, TODAY)).toBeNull();
  });
});

describe("computeCommittedRecurring", () => {
  const today = new Date(2026, 11, 17, 12); // Dec 17, 2026

  it("sums future expense occurrences left in the month", () => {
    const result = computeCommittedRecurring(
      [
        {
          unit: "monthly",
          interval: 1,
          anchorDate: "2026-11-28",
          dayOfMonth: null,
          endDate: null,
          amount: -140000, // rent, due Dec 28
          isActive: true,
          merchantId: "m1",
        },
        {
          unit: "monthly",
          interval: 1,
          anchorDate: "2026-11-05",
          dayOfMonth: null,
          endDate: null,
          amount: -1599, // already paid Dec 5 — not committed
          isActive: true,
          merchantId: "m2",
        },
      ],
      today,
    );
    expect(result).toEqual({ committedRemaining: 140000, occurrenceCount: 1 });
  });

  it("ignores inactive rules and income rules", () => {
    const result = computeCommittedRecurring(
      [
        {
          unit: "monthly",
          interval: 1,
          anchorDate: "2026-11-28",
          dayOfMonth: null,
          endDate: null,
          amount: -50000,
          isActive: false,
          merchantId: null,
        },
        {
          unit: "weekly",
          interval: 1,
          anchorDate: "2026-12-25",
          dayOfMonth: null,
          endDate: null,
          amount: 250000, // income
          isActive: true,
          merchantId: null,
        },
      ],
      today,
    );
    expect(result).toEqual({ committedRemaining: 0, occurrenceCount: 0 });
  });

  it("excludes today's occurrence from committed spend", () => {
    const result = computeCommittedRecurring(
      [
        {
          unit: "monthly",
          interval: 1,
          anchorDate: "2026-11-17",
          dayOfMonth: null,
          endDate: null,
          amount: -9000,
          isActive: true,
          merchantId: null,
        },
      ],
      today,
    );
    // Due today: already reflected in month-to-date actuals.
    expect(result).toEqual({ committedRemaining: 0, occurrenceCount: 0 });
  });
});
