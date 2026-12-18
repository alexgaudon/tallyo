import { describe, expect, it } from "vite-plus/test";
import {
  cadenceOccurrencesPerYear,
  filterAndSortRecurringRules,
  FORECAST_HORIZON_OPTIONS,
  groupOccurrencesByDate,
  occurrenceStatusLabel,
  occurrenceTypeLabel,
  recurringRulePrefillFromSearch,
  recurringRuleStatus,
  recurringRuleStatusLabel,
  type RecurringRule,
} from "@/lib/recurring";

describe("forecast horizon options", () => {
  it("offers 7, 14, 30 and 90 days in ascending order", () => {
    expect(FORECAST_HORIZON_OPTIONS).toEqual([7, 14, 30, 90]);
  });
});

describe("groupOccurrencesByDate", () => {
  it("groups items chronologically without mutating the input", () => {
    const items = [
      { id: "b", date: "2026-12-18" },
      { id: "a", date: "2026-12-17" },
      { id: "c", date: "2026-12-18" },
    ];
    const original = [...items];

    const groups = groupOccurrencesByDate(items);

    expect(groups).toEqual([
      { date: "2026-12-17", items: [{ id: "a", date: "2026-12-17" }] },
      {
        date: "2026-12-18",
        items: [
          { id: "b", date: "2026-12-18" },
          { id: "c", date: "2026-12-18" },
        ],
      },
    ]);
    expect(items).toEqual(original);
  });

  it("returns an empty list for no occurrences", () => {
    expect(groupOccurrencesByDate([])).toEqual([]);
  });
});

describe("occurrence labels", () => {
  it("labels income and outgoing from the signed amount", () => {
    expect(occurrenceTypeLabel(1200)).toBe("Income");
    expect(occurrenceTypeLabel(-1200)).toBe("Outgoing");
  });

  it("labels projected, recorded and overdue separately", () => {
    expect(occurrenceStatusLabel("projected")).toBe("Expected");
    expect(occurrenceStatusLabel("recorded")).toBe("Recorded");
    expect(occurrenceStatusLabel("overdue")).toBe("Overdue");
  });
});

function rule(
  overrides: Partial<RecurringRule> & {
    id: string;
    name: string;
    amount: number;
  },
): RecurringRule {
  return {
    unit: "monthly",
    interval: 1,
    anchorDate: "2026-11-15",
    dayOfMonth: null,
    endDate: null,
    isAmountEstimated: false,
    isActive: true,
    merchantId: null,
    categoryId: null,
    merchantName: null,
    categoryName: null,
    categoryIcon: null,
    nextOccurrenceDate: "2026-12-20",
    ...overrides,
  } as RecurringRule;
}

describe("recurring rule status", () => {
  it("distinguishes active, paused and ended schedules", () => {
    expect(
      recurringRuleStatus({ isActive: true, nextOccurrenceDate: "2026-12-20" }),
    ).toBe("active");
    expect(
      recurringRuleStatus({
        isActive: false,
        nextOccurrenceDate: "2026-12-20",
      }),
    ).toBe("paused");
    expect(
      recurringRuleStatus({ isActive: true, nextOccurrenceDate: null }),
    ).toBe("ended");
    expect(recurringRuleStatusLabel("active")).toBe("Active");
    expect(recurringRuleStatusLabel("paused")).toBe("Paused");
    expect(recurringRuleStatusLabel("ended")).toBe("Ended");
  });
});

describe("filterAndSortRecurringRules", () => {
  const rules = [
    rule({
      id: "rent",
      name: "Rent",
      amount: -140000,
      nextOccurrenceDate: "2026-12-20",
      unit: "monthly",
      interval: 1,
    }),
    rule({
      id: "paycheck",
      name: "Paycheck",
      amount: 250000,
      nextOccurrenceDate: "2026-12-18",
      unit: "weekly",
      interval: 2,
    }),
    rule({
      id: "gym",
      name: "Gym",
      amount: -4500,
      nextOccurrenceDate: "2026-12-19",
      isActive: false,
      unit: "monthly",
      interval: 1,
    }),
    rule({
      id: "water",
      name: "Water",
      amount: -9000,
      nextOccurrenceDate: "2027-01-10",
      unit: "monthly",
      interval: 3,
    }),
    rule({
      id: "ended",
      name: "Aaa ended",
      amount: 999999,
      nextOccurrenceDate: null,
      unit: "weekly",
      interval: 1,
    }),
  ];

  it("filters by income and expense using the signed amount", () => {
    expect(
      filterAndSortRecurringRules(rules, { type: "income" }).map((r) => r.id),
    ).toEqual(["paycheck", "ended"]);
    expect(
      filterAndSortRecurringRules(rules, { type: "expense", sort: "name" }).map(
        (r) => r.id,
      ),
    ).toEqual(["gym", "rent", "water"]);
  });

  it("filters active and paused schedules, leaving ended rules in all", () => {
    expect(
      filterAndSortRecurringRules(rules, {
        status: "active",
        sort: "name",
      }).map((r) => r.id),
    ).toEqual(["paycheck", "rent", "water"]);
    expect(
      filterAndSortRecurringRules(rules, {
        status: "paused",
        sort: "name",
      }).map((r) => r.id),
    ).toEqual(["gym"]);
    expect(filterAndSortRecurringRules(rules, { status: "all" })).toHaveLength(
      5,
    );
  });

  it("sorts by next occurrence with ended rules last in either direction", () => {
    expect(
      filterAndSortRecurringRules(rules, {
        sort: "nextOccurrence",
        direction: "asc",
      }).map((r) => r.id),
    ).toEqual(["paycheck", "gym", "rent", "water", "ended"]);
    expect(
      filterAndSortRecurringRules(rules, {
        sort: "nextOccurrence",
        direction: "desc",
      }).map((r) => r.id),
    ).toEqual(["water", "rent", "gym", "paycheck", "ended"]);
  });

  it("sorts by name in both directions and keeps ended rules last", () => {
    expect(
      filterAndSortRecurringRules(rules, {
        sort: "name",
        direction: "asc",
      }).map((r) => r.id),
    ).toEqual(["gym", "paycheck", "rent", "water", "ended"]);
    expect(
      filterAndSortRecurringRules(rules, {
        sort: "name",
        direction: "desc",
      }).map((r) => r.id),
    ).toEqual(["water", "rent", "paycheck", "gym", "ended"]);
  });

  it("sorts signed amounts and keeps ended rules out of the amount order", () => {
    expect(
      filterAndSortRecurringRules(rules, {
        sort: "amount",
        direction: "asc",
      }).map((r) => r.id),
    ).toEqual(["rent", "water", "gym", "paycheck", "ended"]);
    expect(
      filterAndSortRecurringRules(rules, {
        sort: "amount",
        direction: "desc",
      }).map((r) => r.id),
    ).toEqual(["paycheck", "gym", "water", "rent", "ended"]);
  });

  it("sorts frequency including intervals with stable name/id tie-breaks", () => {
    expect(cadenceOccurrencesPerYear("weekly", 1)).toBe(52);
    expect(cadenceOccurrencesPerYear("weekly", 2)).toBe(26);
    expect(cadenceOccurrencesPerYear("monthly", 3)).toBe(4);
    expect(cadenceOccurrencesPerYear("yearly", 1)).toBe(1);

    const cadences = [
      rule({ id: "yearly", name: "Yearly", amount: 1, unit: "yearly" }),
      rule({
        id: "quarterly",
        name: "Quarterly",
        amount: 1,
        unit: "monthly",
        interval: 3,
      }),
      rule({ id: "monthly-b", name: "Bravo", amount: 1, unit: "monthly" }),
      rule({ id: "monthly-a", name: "Alpha", amount: 1, unit: "monthly" }),
      rule({
        id: "biweekly",
        name: "Biweekly",
        amount: 1,
        unit: "weekly",
        interval: 2,
      }),
      rule({ id: "weekly", name: "Weekly", amount: 1, unit: "weekly" }),
    ];

    expect(
      filterAndSortRecurringRules(cadences, {
        sort: "frequency",
        direction: "desc",
      }).map((r) => r.id),
    ).toEqual([
      "weekly",
      "biweekly",
      "monthly-a",
      "monthly-b",
      "quarterly",
      "yearly",
    ]);
    expect(
      filterAndSortRecurringRules(cadences, {
        sort: "frequency",
        direction: "asc",
      }).map((r) => r.id),
    ).toEqual([
      "yearly",
      "quarterly",
      "monthly-a",
      "monthly-b",
      "biweekly",
      "weekly",
    ]);
  });

  it("uses deterministic id tie-breaks when all visible fields match", () => {
    const ties = [
      rule({ id: "b", name: "Same", amount: 100 }),
      rule({ id: "a", name: "Same", amount: 100 }),
    ];
    expect(
      filterAndSortRecurringRules(ties, { sort: "name" }).map((r) => r.id),
    ).toEqual(["a", "b"]);
  });
});

describe("recurringRulePrefillFromSearch", () => {
  it("maps transaction-seeded URL prefill onto RuleForm values", () => {
    expect(
      recurringRulePrefillFromSearch({
        name: "Blue Bottle Coffee",
        amount: "18.4",
        income: false,
        anchor: "2026-12-18",
        merchantId: "m-1",
        categoryId: "c-1",
      }),
    ).toEqual({
      name: "Blue Bottle Coffee",
      amount: "18.4",
      isIncome: false,
      cadence: undefined,
      anchorDate: "2026-12-18",
      merchantId: "m-1",
      categoryId: "c-1",
    });
  });

  it("maps cadence unit and interval while leaving missing fields undefined", () => {
    expect(
      recurringRulePrefillFromSearch({
        name: "Paycheck",
        amount: "2500",
        income: true,
        anchor: "2026-12-04",
        unit: "weekly",
        interval: 2,
      }),
    ).toEqual({
      name: "Paycheck",
      amount: "2500",
      isIncome: true,
      cadence: "weekly:2",
      anchorDate: "2026-12-04",
      merchantId: undefined,
      categoryId: undefined,
    });

    expect(
      recurringRulePrefillFromSearch({ unit: "monthly" }).cadence,
    ).toBeUndefined();
  });
});
