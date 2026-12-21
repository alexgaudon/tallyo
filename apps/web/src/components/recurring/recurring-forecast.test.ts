import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const state = vi.hoisted(() => ({
  session: null as { settings?: { isPrivacyMode?: boolean } } | null,
  overviewData: null as unknown,
  upcomingData: null as unknown,
}));

vi.mock("@/utils/orpc", () => ({
  orpc: {
    recurring: {
      overview: {
        queryOptions: () => ({ queryKey: ["recurring", "overview"] }),
      },
      upcoming: {
        queryOptions: ({ input }: { input?: { days?: number } } = {}) => ({
          queryKey: ["recurring", "upcoming", input?.days],
        }),
      },
    },
  },
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: (options: { queryKey?: unknown[] }) => ({
    data:
      options.queryKey?.[1] === "overview"
        ? state.overviewData
        : state.upcomingData,
    isPending: false,
    isError: false,
  }),
}));

vi.mock("@tanstack/react-router", async () => {
  const React = await import("react");
  return {
    Link: (props: { to?: string; search?: unknown; children?: any }) =>
      React.createElement(
        "a",
        {
          "data-to": props.to,
          "data-search": JSON.stringify(props.search ?? null),
          href: "#",
        },
        props.children,
      ),
  };
});

vi.mock("@/lib/auth-client", () => ({
  useSession: () => ({ data: state.session }),
}));

import {
  RecurringMonthlyOverview,
  RecurringOccurrences,
} from "@/components/recurring/recurring-forecast";

function overviewData(overrides: Record<string, unknown> = {}) {
  return {
    activeRuleCount: 3,
    windowMonths: 12,
    monthlyEquivalent: {
      income: 123456,
      outgoing: 50000,
      net: 73456,
      estimated: true,
    },
    ...overrides,
  };
}

function upcomingData(overrides: Record<string, unknown> = {}) {
  const base = {
    income: 250000,
    outgoing: 5000,
    net: 245000,
    estimated: false,
  };
  return {
    range: { from: "2026-12-12", to: "2027-01-16" },
    items: [
      {
        key: "recorded-gym",
        ruleId: "rule-2",
        name: "Gym",
        amount: -4500,
        isAmountEstimated: false,
        date: "2026-12-18",
        status: "recorded",
        matchedTransactionId: "tx-99",
        merchantId: "m2",
        categoryId: null,
        unit: "monthly",
        interval: 1,
      },
      {
        key: "overdue-power",
        ruleId: "rule-3",
        name: "Electricity",
        amount: -7000,
        isAmountEstimated: true,
        date: "2026-12-15",
        status: "overdue",
        matchedTransactionId: null,
        merchantId: "m3",
        categoryId: null,
        unit: "monthly",
        interval: 1,
      },
      {
        key: "projected-paycheck",
        ruleId: "rule-1",
        name: "Paycheck",
        amount: 250000,
        isAmountEstimated: false,
        date: "2026-12-17",
        status: "projected",
        matchedTransactionId: null,
        merchantId: null,
        categoryId: null,
        unit: "weekly",
        interval: 2,
      },
      {
        key: "ambiguous-recorded",
        ruleId: "rule-4",
        name: "Ambiguous bill",
        amount: -1000,
        isAmountEstimated: false,
        date: "2026-12-17",
        status: "recorded",
        matchedTransactionId: null,
        merchantId: "m4",
        categoryId: null,
        unit: "monthly",
        interval: 1,
      },
      {
        key: "projected-internet",
        ruleId: "rule-5",
        name: "Internet",
        amount: -5000,
        isAmountEstimated: false,
        date: "2026-12-20",
        status: "projected",
        matchedTransactionId: null,
        merchantId: null,
        categoryId: null,
        unit: "monthly",
        interval: 1,
      },
    ],
    summary: base,
    totalItems: 120,
    displayLimit: 100,
    statusCounts: { projected: 100, recorded: 10, overdue: 10 },
    ...overrides,
  };
}

beforeEach(() => {
  state.session = null;
  state.overviewData = overviewData();
  state.upcomingData = upcomingData();
});

describe("RecurringMonthlyOverview", () => {
  it("shows active rule count and monthly equivalents separately from the selected-date forecast", () => {
    const markup = renderToStaticMarkup(
      createElement(RecurringMonthlyOverview),
    );

    expect(markup).toContain("3 active rules");
    expect(markup).toContain("$1,234.56");
    expect(markup).toContain("$500.00");
    expect(markup).toContain("$734.56");
    expect(markup).toContain("Includes estimates");
    expect(markup).toContain("paused and ended rules");
    expect(markup).toContain("12-month average");
    expect(markup).not.toContain("52/12");
  });

  it("omits the estimate flag when no contributing rule is estimated", () => {
    state.overviewData = overviewData({
      monthlyEquivalent: {
        income: 1000,
        outgoing: 0,
        net: 1000,
        estimated: false,
      },
    });

    const markup = renderToStaticMarkup(
      createElement(RecurringMonthlyOverview),
    );

    expect(markup).not.toContain("Includes estimates");
    expect(markup).not.toContain("≈");
  });

  it("masks monthly-equivalent totals in privacy mode", () => {
    state.session = { settings: { isPrivacyMode: true } };

    const markup = renderToStaticMarkup(
      createElement(RecurringMonthlyOverview),
    );

    expect(markup).toContain("$•,•••.••");
    expect(markup).not.toContain("1,234.56");
    expect(markup).not.toContain("734.56");
    expect(markup).not.toContain("500.00");
  });
});

describe("RecurringOccurrences", () => {
  it("renders horizon choices, expected totals and a chronological timeline", () => {
    const markup = renderToStaticMarkup(createElement(RecurringOccurrences));

    for (const option of ["7 days", "14 days", "30 days", "90 days"]) {
      expect(markup).toContain(option);
    }
    expect(markup).toContain('aria-label="Forecast horizon"');
    expect(markup).toContain("Expected net · next 30 days");
    expect(markup).toContain("Expected income");
    expect(markup).toContain("Expected spending");
    expect(markup).toContain("$2,500.00");
    expect(markup).toContain("$50.00");
    expect(markup).toContain("$2,450.00");

    const groups = [
      ...markup.matchAll(/id="occurrences-30-(\d{4}-\d{2}-\d{2})"/g),
    ].map((match) => match[1]);
    expect(groups).toEqual([
      "2026-12-15",
      "2026-12-17",
      "2026-12-18",
      "2026-12-20",
    ]);
    expect(markup).toContain(">Dec 15</time>");
    expect(markup).toContain('aria-label="Today, Thu, Dec 17"');
  });

  it("shows rule, status, estimate and unambiguous matched-transaction links", () => {
    const markup = renderToStaticMarkup(createElement(RecurringOccurrences));
    const decoded = markup.replaceAll("&quot;", '"');

    expect(decoded).toContain('"rule":"rule-1"');
    expect(decoded).toContain('"rule":"rule-2"');
    expect(decoded).toContain('"transactionId":"tx-99"');
    expect(markup.match(/data-to="\/transactions"/g)).toHaveLength(1);
    expect(markup).toContain("Recorded");
    expect(markup).toContain("Overdue");
    expect(markup).toContain('aria-label="Estimated amount"');
    expect(markup).toContain("≈ marks an estimated amount.");
    expect(markup).toContain(
      "Recorded and overdue items above the Today line are shown for context and excluded from the expected net.",
    );
    expect(markup).toContain(
      "Showing the first 5 of 120 occurrences (display limit 100)",
    );
    expect(markup).toContain("full 30-day window before this cap");
  });

  it("masks period totals in privacy mode", () => {
    state.session = { settings: { isPrivacyMode: true } };
    state.upcomingData = upcomingData({
      summary: {
        income: 123456,
        outgoing: 50000,
        net: 73456,
        estimated: true,
      },
    });

    const markup = renderToStaticMarkup(createElement(RecurringOccurrences));

    expect(markup).toContain("$•,•••.••");
    expect(markup).not.toContain("1,234.56");
    expect(markup).not.toContain("500.00");
    expect(markup).not.toContain("734.56");
  });
});
