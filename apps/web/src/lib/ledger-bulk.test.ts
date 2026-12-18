import { describe, expect, it, vi } from "vite-plus/test";

vi.mock("@/utils/orpc", () => ({ orpc: {} }));

import {
  applyBulkReviewedToViewData,
  buildBulkNotice,
  getBulkDeleteConfirmation,
  getSelectionScopeKey,
  getVisibleTransactionIds,
  patchTransactionsInView,
  reconcileSelection,
  removeSelectedIds,
  removeTransactionsFromViewData,
  toggleAllVisibleSelection,
  toggleSelectedId,
} from "@/lib/ledger-bulk";
import { viewSearchSchema } from "@/lib/transaction-view";

const search = (partial: Record<string, unknown> = {}) =>
  viewSearchSchema.parse(partial);

describe("ledger bulk selection helpers", () => {
  it("toggles individual rows and reconciles against visible IDs", () => {
    let selected = toggleSelectedId([], "a");
    selected = toggleSelectedId(selected, "b");
    expect(selected).toEqual(["a", "b"]);
    expect(toggleSelectedId(selected, "a")).toEqual(["b"]);
    expect(reconcileSelection(["a", "b", "c"], ["c", "b"])).toEqual(["b", "c"]);
  });

  it("selects all visible rows, then clears only the visible set", () => {
    expect(toggleAllVisibleSelection([], ["a", "b", "c"])).toEqual([
      "a",
      "b",
      "c",
    ]);
    expect(toggleAllVisibleSelection(["a"], ["a", "b", "c"])).toEqual([
      "a",
      "b",
      "c",
    ]);
    expect(toggleAllVisibleSelection(["a", "b", "c"], ["a", "b", "c"])).toEqual(
      [],
    );
    expect(toggleAllVisibleSelection(["a", "b", "other"], ["a", "b"])).toEqual([
      "other",
    ]);
  });

  it("removes succeeded IDs while leaving failed IDs selected", () => {
    expect(removeSelectedIds(["a", "b", "c"], ["a", "c"])).toEqual(["b"]);
    expect(removeSelectedIds(["a"], [])).toEqual(["a"]);
  });

  it("changes the selection scope on filters, paging and scope but ignores sort and drawer UI state", () => {
    const base = getSelectionScopeKey(search({ page: 2, q: "coffee" }));
    expect(
      getSelectionScopeKey(search({ page: 2, q: "coffee", sort: "amount" })),
    ).toBe(base);
    expect(
      getSelectionScopeKey({
        ...search({ page: 2, q: "coffee" }),
        transaction: "tx-1",
        create: true,
      } as never),
    ).toBe(base);
    expect(getSelectionScopeKey(search({ page: 2, q: "tea" }))).not.toBe(base);
    expect(getSelectionScopeKey(search({ page: 1, q: "coffee" }))).not.toBe(
      base,
    );
    expect(
      getSelectionScopeKey(search({ page: 2, q: "coffee" }), "insights"),
    ).not.toBe(base);
  });
});

describe("bulk delete confirmation", () => {
  it("states the selected count and selected-on-this-page scope", () => {
    const single = getBulkDeleteConfirmation(1);
    expect(single.title).toBe("Delete 1 selected transaction?");
    expect(single.confirmLabel).toBe("Delete 1 transaction");
    const many = getBulkDeleteConfirmation(3);
    expect(many.title).toBe("Delete 3 selected transactions?");
    expect(many.description).toContain("3 selected transactions on this page");
    expect(many.description).toContain("Other rows");
    expect(many.description).toContain("not affected");
    expect(many.description).not.toMatch(/all matching/i);
  });
});

describe("bulk result notice", () => {
  it("reports success with the succeeded count", () => {
    expect(
      buildBulkNotice(
        { succeededIds: ["a", "b"], failed: [] },
        { success: "marked as reviewed", failure: "mark as reviewed" },
      ),
    ).toEqual({
      status: "success",
      message: "2 transactions marked as reviewed.",
    });
  });

  it("reports partial failures with reasons and keeps succeeded count", () => {
    const notice = buildBulkNotice(
      {
        succeededIds: ["a"],
        failed: [
          { id: "b", message: "Assign a category before reviewing" },
          { id: "c", message: "Transaction not found" },
          { id: "d", message: "Unauthorized" },
        ],
      },
      { success: "marked as reviewed", failure: "mark as reviewed" },
    );
    expect(notice.status).toBe("warning");
    expect(notice.message).toContain("1 transaction marked as reviewed");
    expect(notice.message).toContain("3 failed");
    expect(notice.message).toContain("Assign a category before reviewing");
    expect(notice.message).toContain("(+1 more)");
  });

  it("reports all-failed results as errors", () => {
    const notice = buildBulkNotice(
      {
        succeededIds: [],
        failed: [{ id: "b", message: "Transaction not found" }],
      },
      { success: "deleted", failure: "delete" },
    );
    expect(notice.status).toBe("error");
    expect(notice.message).toBe(
      "Could not delete 1 transaction: Transaction not found",
    );
  });
});

describe("optimistic bulk view transforms", () => {
  const viewData = () => ({
    transactions: [
      { id: "a", reviewed: false, categoryId: "old" },
      { id: "b", reviewed: true, categoryId: "old" },
      { id: "c", reviewed: false, categoryId: "old" },
    ],
    pagination: { total: 130, page: 2, pageSize: 25, totalPages: 6 },
  });

  it("sets explicit review state and calculates the session count delta", () => {
    const { data, unreviewedDelta } = applyBulkReviewedToViewData(
      viewData(),
      ["a", "b"],
      true,
    );
    expect(data.transactions.map((tx) => tx.reviewed)).toEqual([
      true,
      true,
      false,
    ]);
    // Only the unreviewed row transitioned, so the count drops by one.
    expect(unreviewedDelta).toBe(-1);
  });

  it("patches assignments for selected rows only", () => {
    const patched = patchTransactionsInView(viewData(), ["b"], (tx) => ({
      ...tx,
      categoryId: "new",
    }));
    expect(patched.transactions.map((tx) => tx.categoryId)).toEqual([
      "old",
      "new",
      "old",
    ]);
    expect(patched.pagination).toEqual(viewData().pagination);
  });

  it("removes rows optimistically and recomputes pagination beyond one page", () => {
    const data = removeTransactionsFromViewData(viewData(), ["a", "c"]);
    expect(data.transactions.map((tx) => tx.id)).toEqual(["b"]);
    expect(data.pagination.total).toBe(128);
    expect(data.pagination.totalPages).toBe(6);
    expect(data.pagination.page).toBe(2);
  });

  it("can optimistically shrink totalPages on the last page", () => {
    const data = removeTransactionsFromViewData(
      {
        transactions: [{ id: "a" }],
        pagination: { total: 126, page: 6, pageSize: 25, totalPages: 6 },
      },
      ["a"],
    );
    expect(data.transactions).toEqual([]);
    expect(data.pagination.total).toBe(125);
    expect(data.pagination.totalPages).toBe(5);
  });

  it("returns visible IDs in page order", () => {
    expect(getVisibleTransactionIds([{ id: "a" }, { id: "b" }])).toEqual([
      "a",
      "b",
    ]);
  });
});
