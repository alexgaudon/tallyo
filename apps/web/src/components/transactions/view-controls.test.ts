import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vite-plus/test";

vi.mock("@/utils/orpc", () => ({
  orpc: {
    categories: {
      getUserCategories: {
        queryOptions: () => ({ queryKey: ["categories"] }),
      },
    },
    merchants: {
      getUserMerchants: {
        queryOptions: () => ({ queryKey: ["merchants"] }),
      },
    },
    transactions: {
      getView: {
        queryOptions: () => ({ queryKey: ["view"] }),
      },
    },
    recurring: {
      list: {
        queryOptions: () => ({ queryKey: ["recurring"] }),
      },
    },
  },
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: (options?: { queryKey?: unknown[] }) => {
    if (options?.queryKey?.[0] === "categories") {
      return {
        data: {
          categories: [
            { id: "cat_1", name: "Food" },
            { id: "cat_2", name: "Travel" },
          ],
        },
      };
    }
    if (options?.queryKey?.[0] === "merchants") {
      return { data: [{ id: "mer_1", name: "Blue Bottle" }] };
    }
    if (options?.queryKey?.[0] === "recurring") {
      return { data: { rules: [{ id: "rule_1", name: "Dad utilities" }] } };
    }
    return { data: null };
  },
}));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => () => {},
  useSearch: () => ({}),
}));

vi.mock("@/lib/auth-client", () => ({
  useSession: () => ({
    data: { meta: { unreviewedTransactionCount: 3 } },
  }),
}));

import { ViewControls } from "@/components/transactions/view-controls";
import { viewSearchSchema } from "@/lib/transaction-view";

function stripTags(html: string) {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function renderControls(
  search: Record<string, unknown>,
  resultCount = 7,
  isUpdating = false,
) {
  const view = viewSearchSchema.parse(search);
  return renderToStaticMarkup(
    createElement(ViewControls, {
      view,
      onViewChange: () => {},
      resultCount,
      isUpdating,
    } as never),
  );
}

describe("transaction view controls", () => {
  it("keeps search, date, review, sort and result count visible", () => {
    const markup = renderControls({});
    const text = stripTags(markup);

    expect(markup).toContain('aria-label="Search transactions"');
    expect(markup).toContain('aria-keyshortcuts="/"');
    expect(markup).toContain('aria-label="Start date"');
    expect(markup).toContain('aria-label="End date"');
    expect(markup).toContain('aria-label="Sort"');
    expect(text).toContain("All transactions");
    expect(text).toContain("To review");
    expect(text).toContain("Reviewed");
    expect(text).toContain("3 to review");
    expect(text).toContain("7 results");
    expect(text).toContain("More filters");
    expect(text).not.toContain("All sides");
  });

  it("renders removable chips and a clear action for active filters", () => {
    const markup = renderControls({
      ruleId: "rule_1",
      transactionId: "tx_1",
      from: "2024-01-01",
      to: "2024-01-31",
      categories: ["cat_1", "cat_2"],
      merchants: ["mer_1"],
      q: "coffee",
      review: "unreviewed",
      noMerchant: true,
      side: "income",
      min: 5,
      max: 50,
    });
    const text = stripTags(markup);

    for (const label of [
      "Recurring rule: Dad utilities",
      "Selected transaction",
      "Search: coffee",
      "From 2024-01-01",
      "To 2024-01-31",
      "To review",
      "Category: Food",
      "Category: Travel",
      "Merchant: Blue Bottle",
      "Side: Income",
      "Min: $5",
      "Max: $50",
      "No merchant",
    ]) {
      expect(text).toContain(label);
    }
    expect(markup).toContain('aria-label="Remove Selected transaction"');
    expect(markup).toContain('aria-label="Remove Search: coffee"');
    expect(markup).not.toContain("tx_1");
    expect(markup).toContain('aria-label="Remove Category: Food"');
    expect(markup).toContain('aria-label="Remove No merchant"');
    expect(text).toContain("Clear filters");
    expect(markup).toContain('aria-label="More filters, 7 active"');
  });

  it("omits clear and chips when no filters are active", () => {
    const markup = renderControls({}, 1);
    const text = stripTags(markup);

    expect(text).toContain("1 result");
    expect(text).not.toContain("Clear filters");
    expect(text).not.toContain("Remove ");
  });

  it("announces a pending filter without reporting the old result count", () => {
    const markup = renderControls({ q: "coffee" }, 7, true);

    expect(markup).toContain('role="status">Updating…</span>');
    expect(markup).toContain('aria-label="Search transactions"');
    expect(markup).toContain('aria-label="Remove Search: coffee"');
    expect(stripTags(markup)).not.toContain("7 results");
  });
});
