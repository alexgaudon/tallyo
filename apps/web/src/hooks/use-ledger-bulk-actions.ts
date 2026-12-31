import { toast } from "sonner";
import { buildBulkNotice, type BulkResultLike } from "@/lib/ledger-bulk";
import type { ViewSearch } from "@/lib/transaction-view";
import type { TransactionMutations } from "@/hooks/use-transaction-mutations";

interface LedgerSelection {
  selectedIds: string[];
  removeIds: (ids: string[]) => void;
}

export function useLedgerBulkActions({
  mutations,
  selection,
  isUpdating,
  paginationTotal,
  pageSize,
  view,
  onViewChange,
}: {
  mutations: TransactionMutations;
  selection: LedgerSelection;
  isUpdating: boolean;
  paginationTotal: number | undefined;
  pageSize: number;
  view: ViewSearch;
  onViewChange: (
    next: ViewSearch,
    options?: { replace?: boolean },
  ) => void | Promise<void>;
}) {
  const reportBulkResult = (
    result: BulkResultLike,
    labels: { success: string; failure: string },
  ) => {
    if (result.succeededIds.length > 0) {
      selection.removeIds([...result.succeededIds]);
    }
    const notice = buildBulkNotice(result, labels);
    if (notice.status === "success") toast.success(notice.message);
    else if (notice.status === "warning") toast.warning(notice.message);
    else toast.error(notice.message);
  };

  const runBulk = async (
    labels: { success: string; failure: string },
    action: (ids: string[]) => Promise<BulkResultLike>,
    onSucceeded?: (result: BulkResultLike) => void,
  ) => {
    const ids = selection.selectedIds;
    if (isUpdating || ids.length === 0) return;
    try {
      const result = await action(ids);
      reportBulkResult(result, labels);
      onSucceeded?.(result);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : `Could not ${labels.failure}.`,
      );
    }
  };

  const handleBulkReview = (reviewed: boolean) =>
    runBulk(
      reviewed
        ? { success: "marked as reviewed", failure: "mark as reviewed" }
        : { success: "marked as unreviewed", failure: "mark as unreviewed" },
      (ids) => mutations.bulkUpdateReviewed({ ids, reviewed }),
    );

  const handleBulkMerchant = (merchantId: string | null) =>
    runBulk(
      merchantId
        ? { success: "assigned merchant", failure: "assign merchant" }
        : { success: "cleared merchant", failure: "clear merchant" },
      (ids) => mutations.bulkUpdateMerchant({ ids, merchantId }),
    );

  const handleBulkCategory = (categoryId: string | null) =>
    runBulk(
      categoryId
        ? { success: "assigned category", failure: "assign category" }
        : { success: "cleared category", failure: "clear category" },
      (ids) => mutations.bulkUpdateCategory({ ids, categoryId }),
    );

  const handleBulkDelete = () =>
    runBulk(
      { success: "deleted", failure: "delete" },
      (ids) => mutations.bulkDeleteTransactions({ ids }),
      (result) => {
        const succeeded = result.succeededIds.length;
        if (succeeded === 0 || paginationTotal === undefined) return;
        // Deleting the last rows on the last page can leave the requested page
        // past the end; clamp it as part of the delete event instead of an effect.
        const remaining = Math.max(0, paginationTotal - succeeded);
        const totalPages = Math.max(1, Math.ceil(remaining / pageSize));
        if (view.page > totalPages) {
          void onViewChange({ ...view, page: totalPages }, { replace: true });
        }
      },
    );

  return {
    handleBulkReview,
    handleBulkMerchant,
    handleBulkCategory,
    handleBulkDelete,
  };
}
