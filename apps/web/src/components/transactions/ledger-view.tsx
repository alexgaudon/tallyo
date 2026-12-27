import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { CreateCategoryDialog } from "@/components/categories/create-category-dialog";
import { EditCategoryDialog } from "@/components/categories/edit-category-dialog";
import { CreateMerchantDialog } from "@/components/merchants/create-merchant-dialog";
import { EditMerchantDialog } from "@/components/merchants/edit-merchant-dialog";
import { ReviewCard } from "@/components/transactions/review-card";
import { SplitTransactionDialog } from "@/components/transactions/split-transaction-dialog";
import { TransactionBulkActions } from "@/components/transactions/transaction-bulk-actions";
import { TransactionDetailDrawer } from "@/components/transactions/transaction-detail-drawer";
import { TransactionList } from "@/components/transactions/transaction-list";
import { TransactionSummaryStrip } from "@/components/transactions/transaction-summary";
import { ViewControls } from "@/components/transactions/view-controls";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { type PaginationInfo, Paginator } from "@/components/ui/paginator";
import { Panel } from "@/components/ui/panel";
import { useLedgerSelection } from "@/hooks/use-ledger-selection";
import { useRecordDrawerUrl } from "@/hooks/use-record-drawer-url";
import { useTransactionReviewNavigation } from "@/hooks/use-transaction-review-navigation";
import {
  type LedgerTransaction,
  useTransactionMutations,
} from "@/hooks/use-transaction-mutations";
import {
  type BulkResultLike,
  buildBulkNotice,
  getSelectionScopeKey,
  getVisibleTransactionIds,
} from "@/lib/ledger-bulk";
import { getPendingKindForTransaction } from "@/lib/transaction-detail";
import {
  clearedViewSearch,
  hasActiveViewFilters,
  type ViewScope,
  type ViewSearch,
  viewQueryOptions,
  viewSummaryQueryOptions,
} from "@/lib/transaction-view";
import { cn } from "@/lib/utils";
import { orpc } from "@/utils/orpc";

const EMPTY_TRANSACTIONS: LedgerTransaction[] = [];

export interface LedgerViewProps {
  /** The view to render. The parent owns where this state lives (URL or lens). */
  view: ViewSearch;
  /** Called with a complete next view whenever filters or pagination change. */
  onViewChange: (
    next: ViewSearch,
    options?: { replace?: boolean },
  ) => void | Promise<void>;
  /** Query scope; the ledger defaults to `"ledger"`. */
  scope?: ViewScope;
  /** Tighter vertical rhythm and padding, used by lenses. */
  dense?: boolean;
  /** Show the compact full-filter totals strip. Defaults to on. */
  showSummary?: boolean;
  onAddTransaction?: () => void;
  className?: string;
}

/**
 * The ledger body — view controls, review queue, transaction list, paginator —
 * driven entirely by the `view` prop. The full `/transactions` route feeds it
 * the URL search and navigates on change; a lens feeds it local state. It owns
 * the same edit/create dialogs and mutations either way so behaviour is
 * identical across surfaces.
 */
export function LedgerView({
  view,
  onViewChange,
  scope = "ledger",
  dense = false,
  showSummary = true,
  onAddTransaction,
  className,
}: LedgerViewProps) {
  const queryClient = useQueryClient();

  const {
    data,
    isLoading,
    isPlaceholderData: isUpdating,
    isError,
    refetch,
  } = useQuery(viewQueryOptions(view, scope));
  const {
    data: summary,
    isLoading: isSummaryLoading,
    isPlaceholderData: isSummaryPlaceholder,
  } = useQuery({
    ...viewSummaryQueryOptions(view, scope),
    enabled: showSummary,
  });
  const mutations = useTransactionMutations(view, scope);

  const [editMerchant, setEditMerchant] = useState<{
    open: boolean;
    merchantId: string;
  }>({ open: false, merchantId: "" });
  const [editCategory, setEditCategory] = useState<{
    open: boolean;
    categoryId: string;
  }>({ open: false, categoryId: "" });
  const [createCategoryOpen, setCreateCategoryOpen] = useState(false);
  const [createMerchantOpen, setCreateMerchantOpen] = useState(false);
  const [splitDialog, setSplitDialog] = useState<{
    open: boolean;
    transaction: LedgerTransaction | null;
    fromDrawer: boolean;
  }>({ open: false, transaction: null, fromDrawer: false });

  const {
    open: transactionDrawerOpen,
    recordId,
    openRecord,
    closeRecord,
    onOpenChange: onTransactionDrawerOpenChange,
  } = useRecordDrawerUrl({ param: "transaction" });

  const transactions = data?.transactions ?? EMPTY_TRANSACTIONS;
  const visibleIds = useMemo(
    () => getVisibleTransactionIds(transactions),
    [transactions],
  );
  const selectionScopeKey = getSelectionScopeKey(view, scope);
  const selection = useLedgerSelection({
    scopeKey: selectionScopeKey,
    visibleIds,
  });

  // Bulk deletes on the last page can leave the requested page past the end.
  useEffect(() => {
    if (!data || isUpdating || view.page <= 1) return;
    const totalPages = Math.max(1, data.pagination.totalPages);
    if (data.pagination.total === 0 || view.page > totalPages) {
      void onViewChange({ ...view, page: totalPages }, { replace: true });
    }
  }, [data, isUpdating, view, onViewChange]);

  const selectedTransaction =
    recordId && !isUpdating
      ? (transactions.find((transaction) => transaction.id === recordId) ??
        null)
      : null;
  const selectedPendingKind = getPendingKindForTransaction(
    selectedTransaction?.id,
    mutations.pending,
  );
  const pagination: PaginationInfo = data?.pagination ?? {
    total: 0,
    page: view.page,
    pageSize: view.pageSize,
    totalPages: 1,
  };

  const reviewing = view.review === "unreviewed";
  const viewKey = viewQueryOptions(view, scope).queryKey;
  const summaryKey = viewSummaryQueryOptions(view, scope).queryKey;
  const reviewNavigation = useTransactionReviewNavigation({
    view,
    scope,
    transactions,
    pagination,
    onViewChange,
    openRecord,
    closeRecord,
  });

  const refreshView = () => {
    void queryClient.invalidateQueries({ queryKey: viewKey });
    void queryClient.invalidateQueries({ queryKey: summaryKey });
    void queryClient.invalidateQueries({
      queryKey: orpc.categories.getUserCategories.queryOptions().queryKey,
    });
  };

  const reportBulkResult = (
    result: BulkResultLike,
    labels: { success: string; failure: string },
  ) => {
    if (result.succeededIds.length > 0) {
      selection.removeIds(result.succeededIds);
    }
    const notice = buildBulkNotice(result, labels);
    if (notice.status === "success") {
      toast.success(notice.message);
    } else if (notice.status === "warning") {
      toast.warning(notice.message);
    } else {
      toast.error(notice.message);
    }
  };

  const runBulk = async (
    labels: { success: string; failure: string },
    action: (ids: string[]) => Promise<BulkResultLike>,
  ) => {
    const ids = selection.selectedIds;
    if (isUpdating || ids.length === 0) return;
    try {
      const result = await action(ids);
      reportBulkResult(result, labels);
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
    runBulk({ success: "deleted", failure: "delete" }, (ids) =>
      mutations.bulkDeleteTransactions({ ids }),
    );

  const hasActiveFilters = hasActiveViewFilters(view);
  const showEmptyLedger = Boolean(
    onAddTransaction && data && !isUpdating && pagination.total === 0,
  );

  if (showEmptyLedger && !hasActiveFilters) {
    return (
      <EmptyState
        title="No transactions yet"
        description="Add your first transaction to start tracking income and spending."
        action={
          <Button className="min-h-11" onClick={onAddTransaction}>
            Add transaction
          </Button>
        }
      />
    );
  }

  return (
    <div className={cn(dense ? "space-y-4" : "space-y-6", className)}>
      <Panel dense>
        <ViewControls
          view={view}
          onViewChange={onViewChange}
          resultCount={
            data && !isUpdating && !showEmptyLedger
              ? pagination.total
              : undefined
          }
          isUpdating={isUpdating}
          selectedCount={isUpdating ? 0 : selection.selectedIds.length}
          bulkLabel={`${selection.selectedIds.length} selected on this page`}
          bulk={
            <TransactionBulkActions
              selectedCount={selection.selectedIds.length}
              isPending={mutations.isBulkPending}
              onSetReviewed={(reviewed) => void handleBulkReview(reviewed)}
              onAssignMerchant={(merchantId) =>
                void handleBulkMerchant(merchantId)
              }
              onAssignCategory={(categoryId) =>
                void handleBulkCategory(categoryId)
              }
              onDelete={() => void handleBulkDelete()}
            />
          }
        />
      </Panel>

      {showSummary && !showEmptyLedger ? (
        <TransactionSummaryStrip
          summary={summary}
          isLoading={isSummaryLoading || isSummaryPlaceholder}
        />
      ) : null}

      <div
        data-slot="ledger-results"
        aria-busy={isUpdating || undefined}
        inert={isUpdating}
        className={cn(
          dense ? "space-y-4" : "space-y-6",
          isUpdating && "opacity-80",
        )}
      >
        {reviewing && transactions.length > 0 ? (
          <ReviewCard
            transactions={transactions}
            mutations={mutations}
            onEditMerchant={(merchantId) =>
              setEditMerchant({ open: true, merchantId })
            }
            onEditCategory={(categoryId) =>
              setEditCategory({ open: true, categoryId })
            }
            onCreateMerchant={() => setCreateMerchantOpen(true)}
            onCreateCategory={() => setCreateCategoryOpen(true)}
          />
        ) : null}

        {isError && !data ? (
          <Panel title="Couldn't load transactions">
            <Button variant="outline" size="sm" onClick={() => void refetch()}>
              Try again
            </Button>
          </Panel>
        ) : showEmptyLedger && !reviewing ? (
          <EmptyState
            title="No matching transactions"
            description="Clear your filters to see all transactions."
            action={
              <Button
                className="min-h-11"
                variant="outline"
                onClick={() => void onViewChange(clearedViewSearch(view))}
              >
                Clear filters
              </Button>
            }
          />
        ) : (
          <TransactionList
            transactions={transactions}
            hasActiveFilters={hasActiveFilters}
            reviewOnly={reviewing}
            mutations={mutations}
            sort={view.sort}
            onSortChange={(sort) => onViewChange({ ...view, sort, page: 1 })}
            isLoading={isLoading || (isUpdating && transactions.length === 0)}
            isUpdating={isUpdating}
            selectedIds={selection.selectedSet}
            onToggleSelected={selection.toggleId}
            onToggleAllVisible={selection.toggleAllVisible}
            selectionDisabled={mutations.isBulkPending}
            onCustomSplit={(transaction) =>
              setSplitDialog({ open: true, transaction, fromDrawer: false })
            }
            onEditMerchant={(merchantId) =>
              setEditMerchant({ open: true, merchantId })
            }
            onEditCategory={(categoryId) =>
              setEditCategory({ open: true, categoryId })
            }
            onCreateMerchant={() => setCreateMerchantOpen(true)}
            onCreateCategory={() => setCreateCategoryOpen(true)}
            onMerchantClick={(merchantId) =>
              onViewChange({ ...view, merchants: [merchantId], page: 1 })
            }
            onCategoryClick={(categoryId) =>
              onViewChange({ ...view, categories: [categoryId], page: 1 })
            }
            onOpenTransaction={(transactionId) => openRecord(transactionId)}
          />
        )}
      </div>

      <Paginator
        pagination={pagination}
        isLoading={isUpdating}
        onPageChange={(page) => onViewChange({ ...view, page })}
        onPageSizeChange={(pageSize) =>
          onViewChange({ ...view, pageSize, page: 1 })
        }
      />

      <EditMerchantDialog
        open={editMerchant.open}
        onOpenChange={(open) =>
          setEditMerchant({ open, merchantId: editMerchant.merchantId })
        }
        merchantId={editMerchant.merchantId}
        onSuccess={refreshView}
      />

      <EditCategoryDialog
        open={editCategory.open}
        onOpenChange={(open) =>
          setEditCategory({ open, categoryId: editCategory.categoryId })
        }
        categoryId={editCategory.categoryId}
        onSuccess={refreshView}
      />

      <CreateMerchantDialog
        open={createMerchantOpen}
        onOpenChange={setCreateMerchantOpen}
        onSuccess={() =>
          queryClient.invalidateQueries({
            queryKey: orpc.merchants.getUserMerchants.queryOptions().queryKey,
          })
        }
      />

      <CreateCategoryDialog
        open={createCategoryOpen}
        onOpenChange={setCreateCategoryOpen}
        onSuccess={() =>
          queryClient.invalidateQueries({
            queryKey: orpc.categories.getUserCategories.queryOptions().queryKey,
          })
        }
      />

      <TransactionDetailDrawer
        open={transactionDrawerOpen}
        recordId={recordId}
        transaction={selectedTransaction}
        ledgerTransactions={isUpdating ? EMPTY_TRANSACTIONS : transactions}
        mutations={mutations}
        pendingKind={selectedPendingKind}
        isLoading={isLoading || isUpdating}
        reviewNavigation={reviewNavigation}
        onOpenChange={onTransactionDrawerOpenChange}
        onClose={closeRecord}
        onOpenTransaction={(transactionId) => openRecord(transactionId)}
        onCustomSplit={(transaction) =>
          setSplitDialog({ open: true, transaction, fromDrawer: true })
        }
        onEditMerchant={(merchantId) =>
          setEditMerchant({ open: true, merchantId })
        }
        onEditCategory={(categoryId) =>
          setEditCategory({ open: true, categoryId })
        }
        onCreateMerchant={() => setCreateMerchantOpen(true)}
        onCreateCategory={() => setCreateCategoryOpen(true)}
      />

      <SplitTransactionDialog
        open={splitDialog.open}
        onOpenChange={(open) =>
          setSplitDialog({
            open,
            transaction: open ? splitDialog.transaction : null,
            fromDrawer: open ? splitDialog.fromDrawer : false,
          })
        }
        transaction={splitDialog.transaction}
        queryKey={viewKey}
        onSuccess={() => {
          void queryClient.invalidateQueries({ queryKey: summaryKey });
          if (splitDialog.fromDrawer) {
            closeRecord({ ignoreBlocker: true });
          }
        }}
      />
    </div>
  );
}
