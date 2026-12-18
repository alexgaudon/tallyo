import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const state = vi.hoisted(() => ({ privacy: false }));

vi.mock("@/lib/auth-client", () => ({
  useSession: () => ({
    data: { settings: { isPrivacyMode: state.privacy } },
  }),
}));

import { TransactionSummaryStrip } from "@/components/transactions/transaction-summary";

const summary = {
  totalCount: 12,
  incomeAmount: 425000,
  expenseAmount: 278000,
  netAmount: 147000,
};

function stripTags(html: string) {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

describe("TransactionSummaryStrip", () => {
  beforeEach(() => {
    state.privacy = false;
  });

  it("shows full-filter count, income, expenses and net", () => {
    const markup = renderToStaticMarkup(
      createElement(TransactionSummaryStrip, { summary }),
    );
    const text = stripTags(markup);

    expect(text).toContain("12 matching transactions");
    expect(text).toContain("Income");
    expect(text).toContain("Expenses");
    expect(text).toContain("Net");
    expect(text).toContain("$4,250.00");
    expect(text).toContain("$2,780.00");
    expect(text).toContain("$1,470.00");
    expect(markup).toContain(
      'aria-label="Filtered transaction totals across all matching transactions"',
    );
  });

  it("never renders raw amounts in privacy mode", () => {
    state.privacy = true;
    const markup = renderToStaticMarkup(
      createElement(TransactionSummaryStrip, { summary }),
    );
    const text = stripTags(markup);

    expect(text).toContain("12 matching transactions");
    expect(text).not.toContain("4,250");
    expect(text).not.toContain("2,780");
    expect(text).not.toContain("1,470");
    expect(text).not.toContain("4250");
    expect(text).toContain("•");
    // Count is not an amount and stays legible.
    expect(text).toContain("12");
  });

  it("shows a loading skeleton without stale totals while fetching", () => {
    const markup = renderToStaticMarkup(
      createElement(TransactionSummaryStrip, {
        summary,
        isLoading: true,
      }),
    );

    expect(markup).toContain('aria-busy="true"');
    expect(stripTags(markup)).not.toContain("4,250");
    expect(stripTags(markup)).not.toContain("matching");
  });
});
