import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const state = vi.hoisted(() => ({
  privacy: false,
}));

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
  useQuery: (options?: { queryKey?: unknown[] }) => {
    if (options?.queryKey?.[0] === "merchants") {
      return {
        data: [{ id: "merchant-1", name: "Blue Bottle Coffee" }],
      };
    }
    if (options?.queryKey?.[0] === "categories") {
      return {
        data: {
          categories: [
            {
              id: "category-1",
              name: "Coffee",
              parentCategoryId: "category-0",
              parentCategory: { id: "category-0", name: "Food & Dining" },
            },
          ],
        },
      };
    }
    return { data: null };
  },
}));

vi.mock("@/lib/auth-client", () => ({
  useSession: () => ({
    data: { settings: { isPrivacyMode: state.privacy } },
  }),
}));

vi.mock("@/components/ui/record-drawer", async () => {
  const React = await import("react");
  return {
    RecordDrawer: (props: {
      open: boolean;
      title: React.ReactNode;
      description?: React.ReactNode;
      dirty?: boolean;
      footer?: React.ReactNode;
      children: React.ReactNode;
    }) => {
      if (!props.open) return null;
      return React.createElement(
        "div",
        {
          "data-slot": "record-drawer",
          "data-dirty": String(Boolean(props.dirty)),
        },
        React.createElement("h2", null, props.title),
        props.description
          ? React.createElement("p", null, props.description)
          : null,
        React.createElement(
          "div",
          { "data-slot": "record-drawer-body" },
          props.children,
        ),
        React.createElement(
          "div",
          { "data-slot": "record-drawer-footer" },
          props.footer,
        ),
      );
    },
  };
});

import { TransactionDetailDrawer } from "@/components/transactions/transaction-detail-drawer";

function sampleTransaction(overrides: Record<string, unknown> = {}) {
  return {
    id: "tx-1",
    amount: -1840,
    date: "2026-03-04",
    transactionDetails: "BLUE BOTTLE COFFEE SF #1234",
    notes: "Team coffee",
    reviewed: true,
    splitGroupId: null,
    externalId: null,
    flow: null,
    merchant: { id: "merchant-1", name: "Blue Bottle Coffee" },
    category: {
      id: "category-1",
      name: "Coffee",
      treatAsIncome: false,
      parentCategory: { id: "category-0", name: "Food & Dining" },
    },
    ...overrides,
  };
}

function sampleMutations() {
  const noop = () => Promise.resolve();
  return {
    pending: {},
    splitTransaction: noop,
    updateMerchant: noop,
    updateCategory: noop,
    updateNotes: noop,
    updateNotesAsync: noop,
    toggleReviewed: noop,
    toggleReviewedAsync: noop,
    deleteTransaction: noop,
  };
}

function renderDrawer({
  transactionOverrides = {},
  ledgerTransactions,
  pendingKind = null,
  reviewNavigation,
}: {
  transactionOverrides?: Record<string, unknown>;
  ledgerTransactions?: Record<string, unknown>[];
  pendingKind?: string | null;
  reviewNavigation?: boolean;
} = {}) {
  const transaction = sampleTransaction(transactionOverrides);
  const ledger = ledgerTransactions ?? [transaction];
  return renderToStaticMarkup(
    createElement(TransactionDetailDrawer, {
      open: true,
      recordId: transaction.id,
      transaction: transaction as never,
      ledgerTransactions: ledger as never,
      mutations: sampleMutations() as never,
      pendingKind: pendingKind as never,
      reviewNavigation: reviewNavigation
        ? {
            resolveNextUnreviewed: async () => null,
            advanceToTarget: async () => {},
            finishReview: async () => "finished" as const,
          }
        : undefined,
      onOpenChange: () => {},
      onClose: () => {},
      onOpenTransaction: () => {},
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

describe("transaction detail drawer", () => {
  beforeEach(() => {
    state.privacy = false;
  });

  it("shows the record fields, read-only values and editable notes", () => {
    const markup = renderDrawer();
    const text = stripTags(markup);

    expect(text).toContain("Blue Bottle Coffee");
    expect(text).toContain("Wednesday, March 4, 2026");
    expect(text).toContain("-$18.40");
    expect(text).toContain("Expense");
    expect(text).toContain("Reviewed");
    expect(text).toContain("BLUE BOTTLE COFFEE SF #1234");
    expect(text).toContain("Source description");
    expect(markup).toContain('aria-label="Transaction notes"');
    expect(markup).toContain("<textarea");
    expect(markup).toContain("Team coffee");
    expect(markup).toContain('title="Blue Bottle Coffee"');
    expect(markup).toContain('title="Food &amp; Dining → Coffee"');
    expect(markup).not.toContain('type="date"');
    expect(markup).not.toContain('type="number"');
    expect(text).toContain("Mark as unreviewed");
    expect(text).toContain("Delete transaction");
    expect(text).toContain("Save notes");
    expect(markup).toContain('data-dirty="false"');
  });

  it("masks the amount in privacy mode", () => {
    state.privacy = true;
    const markup = renderDrawer();
    const text = stripTags(markup);

    expect(text).toContain("•$••.••");
    expect(text).not.toContain("18.40");
  });

  it("shows split metadata and related siblings available in the current ledger", () => {
    const sibling = sampleTransaction({
      id: "tx-2",
      amount: -920,
      transactionDetails: "BLUE BOTTLE COFFEE SF #1234",
      splitGroupId: "split-group-1",
      category: {
        id: "category-2",
        name: "Food",
        treatAsIncome: false,
        parentCategory: null,
      },
      notes: "Other half",
    });
    const markup = renderDrawer({
      transactionOverrides: { splitGroupId: "split-group-1" },
      ledgerTransactions: [
        sampleTransaction({ splitGroupId: "split-group-1" }),
        sibling,
      ],
    });
    const text = stripTags(markup);

    expect(text).toContain("Split transaction");
    expect(text).toContain("split-group-1");
    expect(text).toContain("Related split transactions in this view");
    expect(text).toContain("Other half");
    expect(text).not.toContain("Split in half");
    expect(text).not.toContain("Custom split...");
  });

  it("shows split actions for unsplit transactions and omits related rows", () => {
    const markup = renderDrawer();
    const text = stripTags(markup);

    expect(text).toContain("Not split");
    expect(text).toContain("Split in half");
    expect(text).toContain("Custom split...");
    expect(text).not.toContain("Related split transactions in this view");
  });

  it("shows the split empty-related note when siblings are outside the filtered ledger", () => {
    const markup = renderDrawer({
      transactionOverrides: { splitGroupId: "split-group-1" },
    });
    const text = stripTags(markup);

    expect(text).toContain("Split transaction");
    expect(text).toContain("Other split transactions aren");
    expect(text).toContain("current filtered ledger.");
  });

  it("blocks review with an explanation when assignments are missing", () => {
    const markup = renderDrawer({
      transactionOverrides: {
        reviewed: false,
        merchant: null,
        category: null,
      },
    });
    const text = stripTags(markup);

    expect(text).toContain("Needs review");
    expect(text).toContain("Choose a merchant and category to finish review");
    expect(markup).toMatch(
      /disabled=""[^>]*title="Choose a merchant and category to finish review"|title="Choose a merchant and category to finish review"[^>]*disabled=""/,
    );
  });

  it("keeps read-only side values aligned with explicit flows", () => {
    const markup = renderDrawer({
      transactionOverrides: { flow: "transfer" },
    });
    expect(stripTags(markup)).toContain("Transfer");
  });

  it("emphasizes merchant, category and the Mark reviewed action for fast review", () => {
    const markup = renderDrawer({
      transactionOverrides: {
        reviewed: false,
        merchant: null,
        category: null,
      },
      reviewNavigation: true,
    });
    const text = stripTags(markup);

    expect(text.indexOf("Merchant")).toBeLessThan(
      text.indexOf("Source description"),
    );
    expect(text.indexOf("Category")).toBeLessThan(
      text.indexOf("Source description"),
    );
    expect(text.match(/Required for review/g)).toHaveLength(2);
    expect(text).toContain("Review and continue");
    expect(markup).toContain('aria-keyshortcuts="R"');
    expect(text).toContain("Next unreviewed");
    expect(markup).toContain('aria-keyshortcuts="N"');
    expect(text).toContain("R mark reviewed · N next unreviewed · Esc close");
  });
});
