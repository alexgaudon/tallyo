import { describe, expect, it } from "vite-plus/test";
import {
  buildUpcomingForecast,
  computeCommittedRecurring,
  nextOccurrence,
  nextOccurrences,
  occurrenceAt,
  findRuleMatchingTransactions,
  ruleAmountBounds,
  summarizeMonthlyEquivalent,
  summarizeProjectedRecurring,
  type RecurrenceSpec,
  type UpcomingRule,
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

  it("excludes a future occurrence already covered by a recorded transaction", () => {
    const result = computeCommittedRecurring(
      [
        {
          unit: "monthly",
          interval: 1,
          anchorDate: "2026-11-20",
          dayOfMonth: null,
          endDate: null,
          amount: -9000,
          isActive: true,
          merchantId: "m1",
        },
      ],
      today,
      [{ id: "tx-1", merchantId: "m1", amount: -9000, date: "2026-12-17" }],
    );
    // The Dec 20 occurrence was paid early on Dec 17 and is already in actuals.
    expect(result).toEqual({ committedRemaining: 0, occurrenceCount: 0 });
  });

  it("keeps a future occurrence whose matching transaction is also in the future", () => {
    const result = computeCommittedRecurring(
      [
        {
          unit: "monthly",
          interval: 1,
          anchorDate: "2026-11-20",
          dayOfMonth: null,
          endDate: null,
          amount: -9000,
          isActive: true,
          merchantId: "m1",
        },
      ],
      today,
      [{ id: "tx-1", merchantId: "m1", amount: -9000, date: "2026-12-20" }],
    );
    expect(result).toEqual({ committedRemaining: 9000, occurrenceCount: 1 });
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

function activeRule(
  overrides: Partial<
    RecurrenceSpec & {
      amount: number;
      isActive: boolean;
      isAmountEstimated: boolean;
    }
  > = {},
) {
  return {
    unit: "monthly" as const,
    interval: 1,
    anchorDate: "2026-11-15",
    dayOfMonth: null,
    endDate: null,
    amount: 12000,
    isActive: true,
    isAmountEstimated: false,
    ...overrides,
  };
}

describe("summarizeMonthlyEquivalent", () => {
  it("converts open-ended cadences and intervals to monthly equivalents", () => {
    const cases: Array<{
      unit: RecurrenceSpec["unit"];
      interval: number;
      anchorDate: string;
      expected: number;
    }> = [
      {
        unit: "weekly",
        interval: 1,
        anchorDate: "2026-12-11",
        expected: 52000,
      },
      {
        unit: "weekly",
        interval: 2,
        anchorDate: "2026-12-04",
        expected: 26000,
      },
      {
        unit: "weekly",
        interval: 4,
        anchorDate: "2026-11-20",
        expected: 13000,
      },
      {
        unit: "monthly",
        interval: 1,
        anchorDate: "2026-11-15",
        expected: 12000,
      },
      {
        unit: "monthly",
        interval: 3,
        anchorDate: "2026-10-15",
        expected: 4000,
      },
      {
        unit: "monthly",
        interval: 6,
        anchorDate: "2026-07-15",
        expected: 2000,
      },
      { unit: "yearly", interval: 1, anchorDate: "2026-01-15", expected: 1000 },
      { unit: "yearly", interval: 2, anchorDate: "2026-01-15", expected: 500 },
    ];

    for (const { expected, ...rule } of cases) {
      const result = summarizeMonthlyEquivalent(
        [activeRule({ ...rule, amount: 12000 })],
        TODAY,
      );
      expect(result.monthlyEquivalent).toEqual({
        income: expected,
        outgoing: 0,
        net: expected,
        estimated: false,
      });
      expect(result.activeRuleCount).toBe(1);
      expect(result.windowMonths).toBe(12);
    }
  });

  it("keeps biweekly at 26/12 and two monthly rules separate", () => {
    const biweekly = summarizeMonthlyEquivalent(
      [
        activeRule({
          unit: "weekly",
          interval: 2,
          anchorDate: "2026-12-04",
          amount: 12000,
        }),
      ],
      TODAY,
    );
    // Twice-monthly would be 24/12 = 24000; biweekly is 26/12 = 26000.
    expect(biweekly.monthlyEquivalent.income).toBe(26000);
    expect(biweekly.monthlyEquivalent.income).not.toBe(24000);

    const semimonthlyPair = summarizeMonthlyEquivalent(
      [
        activeRule({ anchorDate: "2026-11-15", amount: 5000 }),
        activeRule({
          anchorDate: "2026-11-30",
          dayOfMonth: null,
          amount: 5000,
        }),
      ],
      TODAY,
    );
    expect(semimonthlyPair.activeRuleCount).toBe(2);
    expect(semimonthlyPair.monthlyEquivalent.income).toBe(10000);
  });

  it("rounds each rule to whole cents symmetrically and keeps net additive", () => {
    const single = summarizeMonthlyEquivalent(
      [activeRule({ unit: "weekly", interval: 1, amount: 101 })],
      TODAY,
    );
    // 101 * 52 / 12 = 437.666... -> 438 cents.
    expect(single.monthlyEquivalent.income).toBe(438);
    expect(single.monthlyEquivalent.net).toBe(438);

    const negative = summarizeMonthlyEquivalent(
      [activeRule({ unit: "weekly", interval: 1, amount: -101 })],
      TODAY,
    );
    expect(negative.monthlyEquivalent.outgoing).toBe(438);
    expect(negative.monthlyEquivalent.net).toBe(-438);

    const twoRules = summarizeMonthlyEquivalent(
      [
        activeRule({ unit: "weekly", interval: 1, amount: 101 }),
        activeRule({ unit: "weekly", interval: 1, amount: 101 }),
      ],
      TODAY,
    );
    // Each rule rounds to 438 before summing, so net is exactly
    // income minus outgoing rather than a separately rounded 875.
    expect(twoRules.monthlyEquivalent.income).toBe(876);
    expect(twoRules.monthlyEquivalent.net).toBe(876);
  });

  it("excludes paused and ended rules, and averages future-start rules", () => {
    const result = summarizeMonthlyEquivalent(
      [
        activeRule({
          isActive: false,
          amount: 10000,
          isAmountEstimated: true,
        }),
        activeRule({
          anchorDate: "2026-08-20",
          endDate: "2026-11-30",
          amount: 50000,
          isAmountEstimated: true,
        }),
        activeRule({
          anchorDate: "2027-06-15",
          amount: 120000,
          isAmountEstimated: true,
        }),
      ],
      TODAY,
    );

    // Only the future-start rule is active. From Jun 15 through Dec 15 is 7
    // occurrences inside the 12-month window: 120000 * 7 / 12 = 70000.
    expect(result.activeRuleCount).toBe(1);
    expect(result.monthlyEquivalent).toEqual({
      income: 70000,
      outgoing: 0,
      net: 70000,
      estimated: true,
    });
  });

  it("prorates bounded schedules using the 12-month recurrence window", () => {
    const result = summarizeMonthlyEquivalent(
      [
        activeRule({
          anchorDate: "2026-10-20",
          endDate: "2027-03-20",
          amount: -120000,
          isAmountEstimated: false,
        }),
      ],
      TODAY,
    );

    // Occurrences inside [2026-12-17, 2027-12-16]: Dec 20, Jan 20, Feb 20,
    // Mar 20 = 4; -120000 * 4 / 12 = -40000 -> outgoing 40000.
    expect(result.activeRuleCount).toBe(1);
    expect(result.monthlyEquivalent).toEqual({
      income: 0,
      outgoing: 40000,
      net: -40000,
      estimated: false,
    });
  });

  it("flags variable amounts only from contributing rules", () => {
    const onlyPausedEstimated = summarizeMonthlyEquivalent(
      [
        activeRule({ amount: 12000, isAmountEstimated: false }),
        activeRule({ isActive: false, isAmountEstimated: true }),
        activeRule({
          anchorDate: "2026-08-20",
          endDate: "2026-11-30",
          isAmountEstimated: true,
        }),
      ],
      TODAY,
    );
    expect(onlyPausedEstimated.monthlyEquivalent.estimated).toBe(false);

    const activeEstimated = summarizeMonthlyEquivalent(
      [activeRule({ amount: -12000, isAmountEstimated: true })],
      TODAY,
    );
    expect(activeEstimated.monthlyEquivalent.estimated).toBe(true);
    expect(activeEstimated.monthlyEquivalent.outgoing).toBe(12000);
  });

  it("stays separate from the selected-date unpaid forecast", () => {
    const yearlyRule: UpcomingRule = {
      id: "yearly",
      name: "Insurance",
      unit: "yearly",
      interval: 1,
      anchorDate: "2026-01-15",
      dayOfMonth: null,
      endDate: null,
      amount: -120000,
      isActive: true,
      isAmountEstimated: false,
      merchantId: null,
      categoryId: null,
    };
    const monthly = summarizeMonthlyEquivalent([yearlyRule], TODAY);
    const upcoming = buildUpcomingForecast({
      rules: [yearlyRule],
      transactions: [],
      today: TODAY,
      days: 7,
    });

    expect(monthly.monthlyEquivalent.outgoing).toBe(10000);
    expect(upcoming.items).toEqual([]);
    expect(upcoming.summary).toEqual({
      income: 0,
      outgoing: 0,
      net: 0,
      estimated: false,
    });
  });
});

function upcomingRule(overrides: Partial<UpcomingRule> = {}): UpcomingRule {
  return {
    id: "rule-1",
    name: "Rule",
    unit: "monthly",
    interval: 1,
    anchorDate: "2026-11-17",
    dayOfMonth: null,
    endDate: null,
    amount: -1000,
    isActive: true,
    isAmountEstimated: false,
    merchantId: null,
    categoryId: null,
    ...overrides,
  };
}

describe("buildUpcomingForecast", () => {
  it("honors grace and horizon boundaries inclusively", () => {
    const result = buildUpcomingForecast({
      rules: [
        upcomingRule({
          id: "from-edge",
          anchorDate: "2026-11-12",
          merchantId: "m1",
        }),
        upcomingRule({
          id: "to-edge",
          unit: "weekly",
          anchorDate: "2026-12-24",
          amount: 2000,
        }),
        upcomingRule({
          id: "too-far",
          unit: "weekly",
          anchorDate: "2026-12-25",
          amount: 3000,
        }),
        upcomingRule({
          id: "too-old",
          anchorDate: "2026-11-11",
          merchantId: "m2",
          amount: 4000,
        }),
      ],
      transactions: [],
      today: TODAY,
      days: 7,
    });

    expect(result.range).toEqual({ from: "2026-12-12", to: "2026-12-24" });
    expect(result.items.map((item) => [item.date, item.status])).toEqual([
      ["2026-12-12", "overdue"],
      ["2026-12-24", "projected"],
    ]);
    expect(result.summary).toEqual({
      income: 2000,
      outgoing: 0,
      net: 2000,
      estimated: false,
    });
    expect(result.totalItems).toBe(2);
  });

  it("supports the 90-day horizon and includes its exact last day", () => {
    const result = buildUpcomingForecast({
      rules: [
        upcomingRule({
          id: "weekly",
          unit: "weekly",
          anchorDate: "2026-12-18",
          amount: 1000,
        }),
        upcomingRule({
          id: "last-day",
          anchorDate: "2027-03-17",
          amount: 500,
        }),
        upcomingRule({
          id: "after-last-day",
          anchorDate: "2027-03-18",
          amount: 999,
        }),
      ],
      transactions: [],
      today: TODAY,
      days: 90,
    });

    expect(result.range.to).toBe("2027-03-17");
    expect(result.items.some((item) => item.date === "2027-03-17")).toBe(true);
    expect(result.items.some((item) => item.date === "2027-03-18")).toBe(false);
    // 13 weekly occurrences (Dec 18 through Mar 12) + 500 on Mar 17.
    expect(result.summary.income).toBe(13500);
    expect(result.totalItems).toBe(14);
  });

  it("matches only same-merchant, compatible-amount transactions within five days and exposes unambiguous ids", () => {
    const rule = upcomingRule({
      merchantId: "m1",
      amount: -9500,
      anchorDate: "2026-11-17",
    });

    const boundary = buildUpcomingForecast({
      rules: [rule],
      transactions: [
        {
          id: "tx-1",
          merchantId: "m1",
          amount: -9500,
          date: "2026-12-22",
        },
      ],
      today: TODAY,
      days: 7,
    });
    expect(boundary.items[0]).toMatchObject({
      date: "2026-12-17",
      status: "recorded",
      matchedTransactionId: "tx-1",
    });
    expect(boundary.summary).toEqual({
      income: 0,
      outgoing: 0,
      net: 0,
      estimated: false,
    });

    const outsideTolerance = buildUpcomingForecast({
      rules: [rule],
      transactions: [
        {
          id: "tx-2",
          merchantId: "m1",
          amount: -9500,
          date: "2026-12-23",
        },
      ],
      today: TODAY,
      days: 7,
    });
    expect(outsideTolerance.items[0]).toMatchObject({
      status: "projected",
      matchedTransactionId: null,
    });

    const otherMerchant = buildUpcomingForecast({
      rules: [rule],
      transactions: [
        {
          id: "tx-3",
          merchantId: "m2",
          amount: -9500,
          date: "2026-12-17",
        },
      ],
      today: TODAY,
      days: 7,
    });
    expect(otherMerchant.items[0]).toMatchObject({
      status: "projected",
      matchedTransactionId: null,
    });

    const wrongAmount = buildUpcomingForecast({
      rules: [rule],
      transactions: [
        {
          id: "tx-6",
          merchantId: "m1",
          amount: -2400,
          date: "2026-12-19",
        },
      ],
      today: TODAY,
      days: 7,
    });
    expect(wrongAmount.items[0]).toMatchObject({
      status: "projected",
      matchedTransactionId: null,
    });

    const ambiguous = buildUpcomingForecast({
      rules: [rule],
      transactions: [
        {
          id: "tx-4",
          merchantId: "m1",
          amount: -9500,
          date: "2026-12-16",
        },
        {
          id: "tx-5",
          merchantId: "m1",
          amount: -9500,
          date: "2026-12-18",
        },
      ],
      today: TODAY,
      days: 7,
    });
    expect(ambiguous.items[0]).toMatchObject({
      status: "recorded",
      matchedTransactionId: null,
    });
  });

  it("requires configured category links when deciding a recorded occurrence", () => {
    const rule = upcomingRule({
      merchantId: "m1",
      categoryId: "utilities",
      amount: -5000,
      anchorDate: "2026-11-17",
    });

    const result = buildUpcomingForecast({
      rules: [rule],
      transactions: [
        {
          id: "wrong-category",
          merchantId: "m1",
          categoryId: "other",
          amount: -5000,
          date: "2026-12-17",
        },
        {
          id: "wrong-amount",
          merchantId: "m1",
          categoryId: "utilities",
          amount: -4500,
          date: "2026-12-18",
        },
      ],
      today: TODAY,
      days: 7,
    });
    expect(result.items[0]).toMatchObject({
      status: "projected",
      matchedTransactionId: null,
    });

    const matched = buildUpcomingForecast({
      rules: [rule],
      transactions: [
        {
          id: "matched",
          merchantId: "m1",
          categoryId: "utilities",
          amount: -5000,
          date: "2026-12-18",
        },
      ],
      today: TODAY,
      days: 7,
    });
    expect(matched.items[0]).toMatchObject({
      status: "recorded",
      matchedTransactionId: "matched",
    });
  });

  it("keeps recorded and overdue items out of unpaid totals without double counting", () => {
    const result = buildUpcomingForecast({
      rules: [
        upcomingRule({
          id: "projected-income",
          anchorDate: "2026-11-17",
          amount: 10000,
        }),
        upcomingRule({
          id: "projected-outgoing",
          anchorDate: "2026-11-17",
          amount: -2500,
        }),
        upcomingRule({
          id: "recorded",
          anchorDate: "2026-11-18",
          amount: 5000,
          isAmountEstimated: true,
          merchantId: "m1",
        }),
        upcomingRule({
          id: "overdue",
          anchorDate: "2026-11-15",
          amount: -7000,
          isAmountEstimated: true,
          merchantId: "m2",
        }),
        upcomingRule({
          id: "dropped-past",
          anchorDate: "2026-11-15",
          amount: -9000,
          merchantId: null,
        }),
      ],
      transactions: [
        {
          id: "tx-recorded",
          merchantId: "m1",
          amount: 5000,
          date: "2026-12-18",
        },
      ],
      today: TODAY,
      days: 7,
    });

    expect(result.totalItems).toBe(4);
    expect(result.statusCounts).toEqual({
      projected: 2,
      recorded: 1,
      overdue: 1,
    });
    expect(new Set(result.items.map((item) => item.key)).size).toBe(4);
    expect(result.summary).toEqual({
      income: 10000,
      outgoing: 2500,
      net: 7500,
      estimated: false,
    });
    expect(
      result.items.find((item) => item.ruleId === "recorded"),
    ).toMatchObject({
      status: "recorded",
      matchedTransactionId: "tx-recorded",
    });
    expect(
      result.items.find((item) => item.ruleId === "overdue"),
    ).toMatchObject({ status: "overdue", date: "2026-12-15" });
    expect(result.items.some((item) => item.ruleId === "dropped-past")).toBe(
      false,
    );
  });

  it("computes full-window totals before applying the 100-item cap", () => {
    const rules = Array.from({ length: 10 }, (_, index) =>
      upcomingRule({
        id: `weekly-${index}`,
        name: `Weekly ${index}`,
        unit: "weekly",
        anchorDate: "2026-12-18",
        amount: 1000,
      }),
    );

    const result = buildUpcomingForecast({
      rules,
      transactions: [],
      today: TODAY,
      days: 90,
    });

    expect(result.displayLimit).toBe(100);
    expect(result.items).toHaveLength(100);
    expect(result.totalItems).toBe(130);
    expect(result.statusCounts.projected).toBe(130);
    expect(result.summary).toEqual({
      income: 130000,
      outgoing: 0,
      net: 130000,
      estimated: false,
    });
    expect(result.items[99]).toBeDefined();
    expect(result.items.some((item) => item.date === "2026-12-18")).toBe(true);
  });
});

describe("rule transaction matching", () => {
  const dadUtilities = {
    unit: "monthly" as const,
    interval: 1,
    anchorDate: "2026-12-20",
    dayOfMonth: 20,
    endDate: null,
    amount: -5000,
    isAmountEstimated: false,
    merchantId: "dad",
    categoryId: "utilities",
  };
  const row = (overrides: Record<string, unknown> = {}) => ({
    id: "match",
    merchantId: "dad",
    categoryId: "utilities",
    amount: -5000,
    date: "2026-12-20",
    ...overrides,
  });

  it("matches only the rule amount near an occurrence, including earlier months", () => {
    const rows = [
      row({ id: "exact" }),
      row({ id: "earlier-month", date: "2026-11-21" }),
      row({ id: "boundary", date: "2026-12-15" }),
      row({ id: "wrong-amount", amount: -2400, date: "2026-12-19" }),
      row({ id: "too-far", date: "2026-12-14" }),
      row({ id: "wrong-merchant", merchantId: "other" }),
      row({ id: "wrong-category", categoryId: "other" }),
    ];

    expect(
      findRuleMatchingTransactions(dadUtilities, rows).map((item) => item.id),
    ).toEqual(["exact", "earlier-month", "boundary"]);
  });

  it("allows estimated amounts within 50% of nominal and keeps the sign", () => {
    const estimated = {
      ...dadUtilities,
      amount: -9800,
      isAmountEstimated: true,
    };
    expect(ruleAmountBounds(estimated)).toEqual({ min: -14700, max: -4900 });
    const rows = [
      row({ id: "within", amount: -8952 }),
      row({ id: "low", amount: -4000 }),
      row({ id: "high", amount: -15000 }),
      row({ id: "positive", amount: 9800 }),
    ];
    expect(
      findRuleMatchingTransactions(estimated, rows).map((item) => item.id),
    ).toEqual(["within"]);
  });

  it("supports category-only rules and rejects rules without identity links", () => {
    const categoryRule = {
      ...dadUtilities,
      merchantId: null,
      categoryId: "utilities",
    };
    expect(
      findRuleMatchingTransactions(categoryRule, [
        row({ id: "by-category", merchantId: null }),
        row({ id: "other-category", merchantId: null, categoryId: "fuel" }),
      ]).map((item) => item.id),
    ).toEqual(["by-category"]);

    expect(
      findRuleMatchingTransactions(
        { ...dadUtilities, merchantId: null, categoryId: null },
        [row()],
      ),
    ).toEqual([]);
  });
});
