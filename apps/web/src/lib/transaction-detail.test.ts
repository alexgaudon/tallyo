import { describe, expect, it, vi } from "vite-plus/test";

vi.mock("@/utils/orpc", () => ({ orpc: {} }));

import {
  getMissingAssignment,
  getPendingKindForTransaction,
  getSplitSiblings,
  getTransactionSide,
  getTransactionSideLabel,
} from "@/lib/transaction-detail";

describe("getTransactionSide", () => {
  it("prefers an explicit flow", () => {
    expect(
      getTransactionSide({
        flow: "transfer",
        category: { treatAsIncome: true },
      }),
    ).toBe("transfer");
    expect(
      getTransactionSide({
        flow: "income",
        category: { treatAsIncome: false },
      }),
    ).toBe("income");
    expect(
      getTransactionSide({
        flow: "expense",
        category: { treatAsIncome: true },
      }),
    ).toBe("expense");
  });

  it("falls back to the category flag and then expense", () => {
    expect(getTransactionSide({ category: { treatAsIncome: true } })).toBe(
      "income",
    );
    expect(getTransactionSide({ category: { treatAsIncome: false } })).toBe(
      "expense",
    );
    expect(getTransactionSide({ category: null })).toBe("expense");
  });

  it("labels each side", () => {
    expect(getTransactionSideLabel("income")).toBe("Income");
    expect(getTransactionSideLabel("expense")).toBe("Expense");
    expect(getTransactionSideLabel("transfer")).toBe("Transfer");
  });
});

describe("getMissingAssignment", () => {
  it("requires both merchant and category before review", () => {
    expect(getMissingAssignment({ merchant: null, category: null })).toBe(
      "Choose a merchant and category to finish review",
    );
    expect(
      getMissingAssignment({
        merchant: { id: "m1" },
        category: null,
      }),
    ).toBe("Choose a category to finish review");
    expect(
      getMissingAssignment({
        merchant: null,
        category: { id: "c1" },
      }),
    ).toBe("Choose a merchant to finish review");
    expect(
      getMissingAssignment({
        merchant: { id: "m1" },
        category: { id: "c1" },
      }),
    ).toBeNull();
  });
});

describe("getSplitSiblings", () => {
  const row = (id: string, splitGroupId: string | null) => ({
    id,
    splitGroupId,
  });

  it("returns only other rows in the same split group from the current ledger", () => {
    const selected = row("a", "group-1");
    const ledger = [
      selected,
      row("b", "group-1"),
      row("c", "group-2"),
      row("d", null),
    ];

    expect(getSplitSiblings(selected, ledger)).toEqual([row("b", "group-1")]);
  });

  it("returns no siblings for unsplit transactions", () => {
    expect(getSplitSiblings(row("a", null), [row("a", null)])).toEqual([]);
  });
});

describe("getPendingKindForTransaction", () => {
  const pending = {
    review: null,
    category: "tx-2",
    merchant: null,
    notes: null,
    remove: null,
    split: null,
  };

  it("finds the in-flight action for a row", () => {
    expect(getPendingKindForTransaction("tx-2", pending)).toBe("category");
    expect(getPendingKindForTransaction("tx-1", pending)).toBeNull();
    expect(getPendingKindForTransaction(null, pending)).toBeNull();
  });
});
