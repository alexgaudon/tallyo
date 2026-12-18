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
    categories: {
      getUserCategories: {
        queryOptions: () => ({ queryKey: ["categories"] }),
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

function sampleTransaction(overrides: Record<string, unknown> = {}) {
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
    ...overrides,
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

function renderLedger(
  overrides: Record<string, unknown> = {},
  pending: Record<string, string> = {},
  onOpenTransaction?: (transactionId: string) => void,
  selection?: {
    selectedIds?: ReadonlySet<string>;
    disabled?: boolean;
  },
) {
  return renderToStaticMarkup(
    createElement(TransactionList, {
      transactions: [sampleTransaction(overrides) as never],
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
      onOpenTransaction,
      ...(selection
        ? {
            selectedIds: selection.selectedIds ?? new Set<string>(),
            onToggleSelected: () => {},
            onToggleAllVisible: () => {},
            selectionDisabled: selection.disabled ?? false,
          }
        : {}),
    }),
  );
}

function getCells(markup: string) {
  return [
    ...markup.matchAll(/data-slot="management-table-cell"[^>]*>(.*?)<\/td>/g),
  ].map((match) => match[1]);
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
    const cells = getCells(markup);

    expect(headers).toEqual([
      "Date",
      "Merchant",
      "Category",
      "Notes",
      "Amount",
      "Status",
      "Actions",
    ]);
    expect(cells).toHaveLength(7);
    expect(stripTags(cells[0])).toContain("Mar 4, 2026");
    expect(stripTags(cells[1])).toContain("Blue Bottle Coffee");
    expect(stripTags(cells[1])).toContain("BLUE BOTTLE COFFEE SF");
    expect(stripTags(cells[2])).toContain("Food");
    expect(stripTags(cells[3])).toContain("Team coffee");
    expect(stripTags(cells[4])).toContain("18.40");
    expect(cells[5]).toContain("Reviewed");
    expect(cells[5]).toContain('aria-label="Mark as unreviewed"');
    expect(cells[6]).toContain('aria-label="More actions"');
    expect(cells[6]).toContain('aria-label="Delete transaction"');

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

  it("shows the normalized merchant first and the statement detail second", () => {
    const markup = renderLedger();
    const merchantCell = getCells(markup)[1];
    const text = stripTags(merchantCell);

    expect(text.indexOf("Blue Bottle Coffee")).toBeLessThan(
      text.indexOf("BLUE BOTTLE COFFEE SF"),
    );
    expect(merchantCell).toContain('title="Blue Bottle Coffee"');
    expect(merchantCell).toContain('title="BLUE BOTTLE COFFEE SF"');
    expect(merchantCell).toContain("truncate");
  });

  it("falls back to the description when no merchant is assigned", () => {
    const markup = renderLedger({ merchant: null });
    const merchantCell = getCells(markup)[1];

    expect(stripTags(merchantCell)).toBe("Merchant BLUE BOTTLE COFFEE SF");
    expect(merchantCell).toContain("truncate");
  });

  it("keeps parent category context above the child category", () => {
    const markup = renderLedger({
      category: {
        id: "category-1",
        name: "Coffee",
        parentCategory: { id: "category-0", name: "Food & Dining" },
      },
    });
    const categoryCell = getCells(markup)[2];
    const text = stripTags(categoryCell);

    expect(text.indexOf("Food & Dining")).toBeLessThan(text.indexOf("Coffee"));
    expect(categoryCell).toContain('title="Food &amp; Dining → Coffee"');
  });

  it("shows a read-only notes presence indicator without inline editing", () => {
    const withNote = renderLedger();
    const withNoteCell = getCells(withNote)[3];

    expect(withNoteCell).not.toContain("<input");
    expect(withNoteCell).not.toContain("<button");
    expect(withNoteCell).toContain("Team coffee");

    const blank = renderLedger({ notes: null });
    const blankCell = getCells(blank)[3];

    expect(blankCell).not.toContain("<input");
    expect(blankCell).not.toContain("<button");
    expect(blankCell).toContain("—");
    expect(blankCell).not.toContain("Add note");
  });

  it("exposes row-level drawer activation only when a handler is provided", () => {
    const withoutDrawer = renderLedger();
    expect(withoutDrawer).not.toMatch(
      /data-slot="management-table-row"[^>]*tabindex="0"/,
    );
    expect(withoutDrawer).not.toContain("cursor-pointer");

    const withDrawer = renderLedger({}, {}, () => {});
    expect(withDrawer).toMatch(
      /data-slot="management-table-row"[^>]*tabindex="0"/,
    );
    expect(withDrawer).toContain(
      'aria-label="Open transaction details for Blue Bottle Coffee"',
    );
    expect(withDrawer).toContain('aria-keyshortcuts="Enter"');
    expect(withDrawer).toContain("cursor-pointer");
    expect(withDrawer).toContain("Use J and K to move between transactions");
  });

  it("keeps ordinary amounts neutral and reserves amber for review", () => {
    const reviewed = renderLedger();
    expect(reviewed).toContain('data-review-state="reviewed"');
    expect(reviewed).not.toContain("text-warning");
    expect(reviewed).not.toContain("bg-warning");
    expect(getCells(reviewed)[4]).not.toMatch(
      /text-\[var\(--(?:income|expense)\)\]/,
    );
    expect(getCells(reviewed)[4]).toContain("text-foreground");

    const unreviewed = renderLedger({ reviewed: false });
    expect(unreviewed).toContain('data-review-state="unreviewed"');
    expect(unreviewed).toContain("border-l-warning");
    expect(getCells(unreviewed)[5]).toContain("Needs review");
    expect(getCells(unreviewed)[5]).toContain("text-warning");
    expect(getCells(unreviewed)[5]).toContain('aria-label="Mark as reviewed"');
    expect(getCells(unreviewed)[4]).not.toMatch(
      /text-\[var\(--(?:income|expense)\)\]/,
    );
  });

  it("uses the responsive table row only in wide containers and prioritizes mobile fields", () => {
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
      /data-slot="management-table-row"[^>]*class="[^"]*@min-\[60rem\]:h-12/,
    );
    expect(markup).toContain(
      "col-start-2 row-start-1 justify-self-end self-start",
    );
    expect(markup).toContain("col-span-2 col-start-1 row-start-2");
    expect(markup).toContain("col-start-1 row-start-3 self-center");
    expect(markup).toContain("col-start-2 row-start-3 justify-self-end");
    expect(markup).toContain("col-start-1 row-start-4 min-w-0");
    expect(markup).toContain("col-start-2 row-start-4 min-w-0");
    expect(markup).toContain("@min-[60rem]:col-auto");
  });

  it("does not leave viewport lg layout classes on row cells or controls", () => {
    const reviewed = renderLedger();
    const unreviewed = renderLedger({ reviewed: false });
    const classes = [
      ...reviewed.matchAll(
        /data-slot="management-table-(?:row|cell)"[^>]*class="([^"]*)"/g,
      ),
      ...unreviewed.matchAll(
        /data-slot="management-table-(?:row|cell)"[^>]*class="([^"]*)"/g,
      ),
    ].map((match) => match[1]);

    expect(classes.length).toBeGreaterThan(0);
    for (const className of classes) {
      expect(className).not.toMatch(/\blg:/);
      expect(className).toContain("@min-[60rem]:");
    }
  });

  it("keeps compact row action controls aligned with the container layout", () => {
    const markup = renderLedger();

    expect(markup).toMatch(
      /data-slot="row-actions"[^>]*class="[^"]*@min-\[60rem\]:gap-1/,
    );
    expect(markup).toContain("@min-[60rem]:size-9");
    expect(markup).toContain("lg:size-11");
  });

  it("does not mark mutation-pending rows as selected", () => {
    const markup = renderLedger({}, { notes: "tx-1" });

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

  it("renders explicit row and select-all-visible checkboxes when enabled", () => {
    const unselected = renderLedger({}, {}, undefined, {
      selectedIds: new Set<string>(),
    });
    expect(unselected).toContain(
      'aria-label="Select all 1 visible transaction on this page"',
    );
    expect(unselected).toContain(
      'aria-label="Select transaction Blue Bottle Coffee"',
    );
    expect(unselected).not.toContain("all matching");
    expect(unselected).not.toContain('data-bulk-selected="true"');

    const selected = renderLedger({}, {}, undefined, {
      selectedIds: new Set(["tx-1"]),
    });
    expect(selected).toContain(
      'aria-label="Clear selection of 1 visible transaction on this page"',
    );
    expect(selected).toContain('data-bulk-selected="true"');
    expect(selected).toContain("grid-cols-[auto_minmax(0,1fr)_auto]");
    // Keyboard active-row selection stays independent from the checkbox.
    expect(selected).not.toContain('data-selected="true"');
  });

  it("disables row checkboxes for pending bulk operations", () => {
    const markup = renderLedger({}, {}, undefined, {
      selectedIds: new Set<string>(),
      disabled: true,
    });
    expect(markup).toMatch(/type="checkbox"[^>]*disabled=""/);
  });
});
