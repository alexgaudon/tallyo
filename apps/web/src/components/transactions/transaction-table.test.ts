import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vite-plus/test";

vi.mock("@/utils/orpc", () => ({
  orpc: {
    merchants: {
      getUserMerchants: {
        queryOptions: () => ({ queryKey: ["merchants"] }),
      },
    },
  },
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: [] }),
}));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => () => {},
}));

vi.mock("@/lib/auth-client", () => ({
  useSession: () => ({ data: null }),
}));

import { TransactionList } from "@/components/transactions/transaction-list";

function sampleTransaction() {
  return {
    id: "tx-1",
    amount: -1840,
    date: "2026-03-04",
    transactionDetails: "BLUE BOTTLE COFFEE SF",
    notes: "Team coffee",
    reviewed: true,
    splitGroupId: null,
    externalId: null,
    merchant: { id: "merchant-1", name: "Blue Bottle Coffee" },
    category: { id: "category-1", name: "Food", parentCategory: null },
  };
}

function sampleMutations(pending: Record<string, string> = {}) {
  const noop = () => Promise.resolve();
  return {
    pending,
    splitTransaction: noop,
    updateMerchant: noop,
    updateCategory: noop,
    updateNotes: noop,
    toggleReviewed: noop,
    deleteTransaction: noop,
  };
}

function renderLedger(pending: Record<string, string> = {}) {
  return renderToStaticMarkup(
    createElement(TransactionList, {
      transactions: [sampleTransaction() as never],
      hasActiveFilters: false,
      reviewOnly: false,
      mutations: sampleMutations(pending) as never,
      sort: "date",
      onSortChange: () => {},
      onCustomSplit: () => {},
      onEditMerchant: () => {},
      onEditCategory: () => {},
      onCreateMerchant: () => {},
      onCreateCategory: () => {},
    }),
  );
}

function stripTags(html: string) {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

describe("transaction ledger table", () => {
  it("keeps row cells in the same order as the desktop headers", () => {
    const markup = renderLedger();
    const headers = [
      ...markup.matchAll(
        /data-slot="management-table-header-cell"[^>]*>(.*?)<\/th>/g,
      ),
    ].map((match) => stripTags(match[1]));
    const cells = [
      ...markup.matchAll(/data-slot="management-table-cell"[^>]*>(.*?)<\/td>/g),
    ].map((match) => match[1]);

    expect(headers).toEqual([
      "Date",
      "Merchant",
      "Category",
      "Notes",
      "Amount",
      "Actions",
    ]);
    expect(cells).toHaveLength(6);
    expect(stripTags(cells[0])).toContain("Mar 4, 2026");
    expect(stripTags(cells[1])).toContain("Blue Bottle Coffee");
    expect(stripTags(cells[2])).toContain("Food");
    expect(cells[3]).toContain("Team coffee");
    expect(cells[4]).toContain("18.40");
    expect(cells[5]).toContain("Mark as unreviewed");
    expect(cells[5]).toContain("Delete transaction");

    const mobileLabels = cells
      .slice(0, 5)
      .map(
        (cell) =>
          cell.match(
            /<span[^>]*@min-\[60rem\]:hidden[^>]*>([^<]+)<\/span>/,
          )?.[1],
      );
    expect(mobileLabels).toEqual([
      "Date",
      "Merchant",
      "Category",
      "Notes",
      "Amount",
    ]);
  });

  it("uses the responsive table row only in wide containers and keeps mobile placement", () => {
    const markup = renderLedger();

    expect(markup).toMatch(
      /data-slot="management-table-row"[^>]*class="[^"]*\bgrid\b/,
    );
    expect(markup).toMatch(
      /data-slot="management-table-row"[^>]*class="[^"]*@min-\[60rem\]:table-row/,
    );
    expect(markup).not.toMatch(
      /data-slot="management-table-row"[^>]*class="[^"]*\blg:/,
    );
    expect(markup).toMatch(
      /class="[^"]*col-start-2 row-start-1 @min-\[60rem\]:col-auto @min-\[60rem\]:row-auto/,
    );
  });

  it("does not mark mutation-pending rows as selected", () => {
    const markup = renderLedger({ notes: "tx-1" });

    expect(markup).toContain('aria-busy="true"');
    expect(markup).not.toContain('data-selected="true"');
  });

  it("renders shared headers and mobile labels in sentence case", () => {
    const markup = renderLedger();

    expect(markup).not.toMatch(
      /data-slot="management-table-header-cell"[^>]*class="[^"]*uppercase/,
    );
    expect(markup).not.toMatch(/text-\[11px\][^"]*uppercase/);
  });
});
