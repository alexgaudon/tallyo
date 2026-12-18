import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { RecurringRule } from "@/lib/recurring";

const state = vi.hoisted(() => ({
  session: null as { settings?: { isPrivacyMode?: boolean } } | null,
}));

vi.mock("@/utils/orpc", () => ({
  orpc: {
    transactions: {
      getView: {
        queryOptions: () => ({ queryKey: ["transactions", "view"] }),
      },
    },
  },
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: undefined, isLoading: false }),
}));

vi.mock("@tanstack/react-router", async () => {
  const React = await import("react");
  return {
    Link: (props: { children?: any }) =>
      React.createElement("a", { href: "#" }, props.children),
  };
});

vi.mock("@/lib/auth-client", () => ({
  useSession: () => ({ data: state.session }),
}));

import { RecurringRulesTable } from "@/components/recurring/recurring-rules-table";
import {
  DEFAULT_RECURRING_RULE_FILTERS,
  type RecurringRuleFilters,
} from "@/lib/recurring";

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
    anchorDate: "2026-11-18",
    dayOfMonth: null,
    endDate: null,
    isAmountEstimated: false,
    isActive: true,
    merchantId: null,
    categoryId: null,
    merchantName: null,
    categoryName: null,
    categoryIcon: null,
    nextOccurrenceDate: "2026-12-18",
    ...overrides,
  } as RecurringRule;
}

const rules = [
  rule({
    id: "paycheck",
    name: "Paycheck",
    amount: 250000,
    merchantName: "Acme Payroll",
    nextOccurrenceDate: "2026-12-18",
    unit: "weekly",
    interval: 2,
  }),
  rule({
    id: "gym",
    name: "Gym",
    amount: -4500,
    merchantName: "Neighborhood Gym",
    nextOccurrenceDate: "2026-12-19",
    isAmountEstimated: true,
    isActive: false,
  }),
  rule({
    id: "ended",
    name: "Ended trial",
    amount: -1000,
    nextOccurrenceDate: null,
  }),
];

function renderTable(
  filters: RecurringRuleFilters = DEFAULT_RECURRING_RULE_FILTERS,
) {
  return renderToStaticMarkup(
    createElement(RecurringRulesTable, {
      rules,
      isLoading: false,
      hasPrefill: false,
      highlightedRuleId: null,
      isDeleting: false,
      filters,
      onFiltersChange: () => {},
      onSortHeader: () => {},
      onToggle: () => {},
      onEdit: () => {},
      onDelete: () => {},
    }),
  );
}

function stripTags(html: string) {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

beforeEach(() => {
  state.session = null;
});

describe("RecurringRulesTable", () => {
  it("renders aligned columns, filters and visible sort state", () => {
    const markup = renderTable();
    const headers = [
      ...markup.matchAll(
        /data-slot="management-table-header-cell"[^>]*>(.*?)<\/th>/g,
      ),
    ].map((match) => stripTags(match[1]));

    expect(headers).toEqual([
      "Name",
      "Frequency",
      "Next date",
      "Amount",
      "Status",
      "Actions",
    ]);
    expect(markup).toContain('aria-label="Filter by rule type"');
    expect(markup).toContain('aria-label="Filter by rule status"');
    expect(markup).toContain("All types");
    expect(markup).toContain("Income");
    expect(markup).toContain("Expense");
    expect(markup).toContain("All statuses");
    expect(markup).toContain("Paused");
    expect(markup).toContain('aria-label="Sort rules"');
    expect(markup).toContain("3 rules");
    expect(markup).toContain('aria-pressed="true"');
    expect(markup).toContain("Asc");
    expect(markup).toContain('aria-sort="ascending"');
  });

  it("renders estimated markers, signed amounts and labeled statuses", () => {
    const markup = renderTable();

    expect(markup).toContain("Paycheck");
    expect(markup).toContain("Acme Payroll");
    expect(markup).toContain("Every 2 weeks");
    expect(markup).toContain("$2,500.00");
    expect(markup).toContain("-$45.00");
    expect(markup).toContain('aria-label="Estimated amount"');
    expect(markup).toContain("Active");
    expect(markup).toContain("Paused");
    expect(markup).toContain("Ended");
    expect(markup).toContain("Dec 18, 2026");
  });

  it("keeps pause toggle and edit discoverable while row actions stay in menus", () => {
    const markup = renderTable();

    expect(markup).toContain('aria-label="Pause Paycheck"');
    expect(markup).toContain('aria-label="Reactivate Gym"');
    expect(markup).toContain('aria-label="Edit Paycheck"');
    expect(markup).toContain('aria-label="More actions for Paycheck"');
    expect(markup).toContain('aria-label="Edit Ended trial"');
    expect(markup).toContain('aria-label="More actions for Ended trial"');
  });

  it("shows the active filter state and count when narrowed", () => {
    const markup = renderTable({
      ...DEFAULT_RECURRING_RULE_FILTERS,
      type: "expense",
      status: "paused",
      sort: "amount",
      direction: "desc",
    });

    expect(markup).toContain("1 of 3 rules");
    expect(markup).toContain("Gym");
    expect(markup).not.toContain(">Paycheck<");
    expect(markup).not.toContain(">Ended trial<");
    expect(markup).toContain("Desc");
    expect(markup).toContain('aria-sort="descending"');
  });

  it("masks rule amounts in privacy mode", () => {
    state.session = { settings: { isPrivacyMode: true } };
    const markup = renderTable();

    expect(markup).toContain("$•,•••.••");
    expect(markup).toContain("$••.••");
    expect(markup).not.toContain("2,500.00");
    expect(markup).not.toContain("45.00");
    expect(markup).not.toContain("10.00");
  });
});
