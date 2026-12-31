import type { ViewScope, ViewSearch } from "@/lib/transaction-view";
import { viewToInput } from "@/lib/transaction-view";

export interface BulkResultLike {
  succeededIds: readonly string[];
  failed: readonly { id: string; message: string }[];
}

export interface BulkResultNotice {
  status: "success" | "warning" | "error";
  message: string;
}

/**
 * Selection is scoped to the visible rows of one server view. Any filter,
 * page, page-size or scope change gets a different key and resets selection;
 * opening the detail drawer (a UI-only search param) does not.
 */
export function getSelectionScopeKey(
  search: ViewSearch,
  scope: ViewScope = "ledger",
): string {
  const { sort: _sort, ...input } = viewToInput(search, scope);
  return JSON.stringify(input);
}

export function getVisibleTransactionIds(
  transactions: readonly { id: string }[],
): string[] {
  return transactions.map((transaction) => transaction.id);
}

/** Keep only IDs that are still visibly present, preserving their order. */
export function reconcileSelection(
  selectedIds: readonly string[],
  visibleIds: readonly string[],
): string[] {
  if (selectedIds.length === 0) return [];
  const visible = new Set(visibleIds);
  return selectedIds.filter((id) => visible.has(id));
}

export function toggleSelectedId(
  selectedIds: readonly string[],
  id: string,
): string[] {
  return selectedIds.includes(id)
    ? selectedIds.filter((selectedId) => selectedId !== id)
    : [...selectedIds, id];
}

/**
 * Header select-all-visible behavior: partial or empty selection selects every
 * visible row; when all visible rows are selected it clears the visible rows.
 */
export function toggleAllVisibleSelection(
  selectedIds: readonly string[],
  visibleIds: readonly string[],
): string[] {
  if (visibleIds.length === 0) return [];
  const visible = new Set(visibleIds);
  const selected = new Set(selectedIds);
  const allVisibleSelected = visibleIds.every((id) => selected.has(id));
  if (allVisibleSelected) {
    return selectedIds.filter((id) => !visible.has(id));
  }
  return [...selectedIds.filter((id) => !visible.has(id)), ...visibleIds];
}

export function removeSelectedIds(
  selectedIds: readonly string[],
  idsToRemove: readonly string[],
): string[] {
  if (idsToRemove.length === 0) return [...selectedIds];
  const remove = new Set(idsToRemove);
  return selectedIds.filter((id) => !remove.has(id));
}

export interface PaginatedViewData<TTransaction extends { id: string }> {
  transactions: TTransaction[];
  pagination: {
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
  };
}

export function patchTransactionsInView<
  TData extends PaginatedViewData<{ id: string }>,
>(
  data: TData,
  ids: readonly string[],
  patch: (
    transaction: TData["transactions"][number],
  ) => TData["transactions"][number],
): TData {
  if (ids.length === 0) return data;
  const idSet = new Set(ids);
  return {
    ...data,
    transactions: data.transactions.map((transaction) =>
      idSet.has(transaction.id) ? patch(transaction) : transaction,
    ),
  };
}

export function applyBulkReviewedToViewData<
  TData extends PaginatedViewData<{ id: string; reviewed: boolean }>,
>(
  data: TData,
  ids: readonly string[],
  reviewed: boolean,
): { data: TData; unreviewedDelta: number } {
  let unreviewedDelta = 0;
  const next = patchTransactionsInView(data, ids, (transaction) => {
    if (transaction.reviewed === reviewed) return transaction;
    unreviewedDelta += reviewed ? -1 : 1;
    return { ...transaction, reviewed };
  });
  return { data: next, unreviewedDelta };
}

export function removeTransactionsFromViewData<
  TData extends PaginatedViewData<{ id: string }>,
>(data: TData, ids: readonly string[]): TData {
  if (ids.length === 0) return data;
  const idSet = new Set(ids);
  const transactions = data.transactions.filter(
    (transaction) => !idSet.has(transaction.id),
  );
  const removedCount = data.transactions.length - transactions.length;
  const total = Math.max(0, data.pagination.total - removedCount);
  return {
    ...data,
    transactions,
    pagination: {
      ...data.pagination,
      total,
      totalPages: Math.max(1, Math.ceil(total / data.pagination.pageSize)),
    },
  };
}

export function getBulkDeleteConfirmation(selectedCount: number) {
  const noun = selectedCount === 1 ? "transaction" : "transactions";
  return {
    title: `Delete ${selectedCount} selected ${noun}?`,
    description: `This permanently deletes the ${selectedCount} selected ${noun} on this page. Other rows, including matching transactions on other pages, are not affected. This cannot be undone.`,
    confirmLabel: `Delete ${selectedCount} ${noun}`,
  };
}

/**
 * Formats a bulk operation result for a toast, including partial failures.
 */
export function buildBulkNotice(
  result: BulkResultLike,
  labels: { success: string; failure: string },
): BulkResultNotice {
  const succeeded = result.succeededIds.length;
  const failed = result.failed.length;
  const noun = failed === 1 ? "transaction" : "transactions";

  if (failed === 0) {
    return {
      status: "success",
      message: `${succeeded} ${
        succeeded === 1 ? "transaction" : "transactions"
      } ${labels.success}.`,
    };
  }

  const shown = result.failed.slice(0, 2).map((entry) => entry.message);
  const extra =
    result.failed.length > shown.length
      ? ` (+${result.failed.length - shown.length} more)`
      : "";
  const reasons = `${shown.join("; ")}${extra}`;

  if (succeeded === 0) {
    return {
      status: "error",
      message: `Could not ${labels.failure} ${failed} ${noun}: ${reasons}`,
    };
  }

  return {
    status: "warning",
    message: `${succeeded} ${
      succeeded === 1 ? "transaction" : "transactions"
    } ${labels.success}; ${failed} failed: ${reasons}`,
  };
}
