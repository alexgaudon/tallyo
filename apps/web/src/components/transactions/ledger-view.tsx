import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { LedgerResults } from "@/components/transactions/ledger-results";
import {
  LedgerDialogs,
  LedgerSummaryStrip,
  LedgerToolbarPanel,
} from "@/components/transactions/ledger-view-sections";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { type PaginationInfo, Paginator } from "@/components/ui/paginator";
import { useLedgerBulkActions } from "@/hooks/use-ledger-bulk-actions";
import { useLedgerSelection } from "@/hooks/use-ledger-selection";
import { useRecordDrawerUrl } from "@/hooks/use-record-drawer-url";
import { useTransactionReviewNavigation } from "@/hooks/use-transaction-review-navigation";
import {
  type LedgerTransaction,
  useTransactionMutations,
} from "@/hooks/use-transaction-mutations";
import {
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

function findSelectedTransaction(
  recordId: string | null,
  isUpdating: boolean,
  transactions: LedgerTransaction[],
) {
  if (!recordId || isUpdating) return null;
  return (
    transactions.find((transaction) => transaction.id === recordId) ?? null
  );
}

function getPaginationInfo(
  data: { pagination?: PaginationInfo } | undefined,
  view: ViewSearch,
): PaginationInfo {
  return (
    data?.pagination ?? {
      total: 0,
      page: view.page,
      pageSize: view.pageSize,
      totalPages: 1,
    }
  );
}

function shouldShowEmptyLedger(
  onAddTransaction: (() => void) | undefined,
  data: unknown,
  isUpdating: boolean,
  total: number,
) {
  return Boolean(onAddTransaction && data && !isUpdating && total === 0);
}

function getToolbarCounts(
  data: unknown,
  isUpdating: boolean,
  showEmptyLedger: boolean,
  total: number,
  selectedCount: number,
) {
  return {
    resultCount: data && !isUpdating && !showEmptyLedger ? total : undefined,
    selectedCount: isUpdating ? 0 : selectedCount,
  };
}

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

  const selectedTransaction = findSelectedTransaction(
    recordId,
    isUpdating,
    transactions,
  );
  const selectedPendingKind = getPendingKindForTransaction(
    selectedTransaction?.id,
    mutations.pending,
  );
  const pagination: PaginationInfo = getPaginationInfo(data, view);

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

  const {
    handleBulkReview,
    handleBulkMerchant,
    handleBulkCategory,
    handleBulkDelete,
  } = useLedgerBulkActions({
    mutations,
    selection,
    isUpdating,
    paginationTotal: data?.pagination.total,
    pageSize: data?.pagination.pageSize ?? view.pageSize,
    view,
    onViewChange,
  });

  const hasActiveFilters = hasActiveViewFilters(view);
  const showEmptyLedger = shouldShowEmptyLedger(
    onAddTransaction,
    data,
    isUpdating,
    pagination.total,
  );
  const toolbarCounts = getToolbarCounts(
    data,
    isUpdating,
    showEmptyLedger,
    pagination.total,
    selection.selectedIds.length,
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
      <LedgerToolbarPanel
        view={view}
        onViewChange={onViewChange}
        resultCount={toolbarCounts.resultCount}
        isUpdating={isUpdating}
        selectedCount={toolbarCounts.selectedCount}
        mutations={mutations}
        onBulkReview={(reviewed) => void handleBulkReview(reviewed)}
        onBulkMerchant={(merchantId) => void handleBulkMerchant(merchantId)}
        onBulkCategory={(categoryId) => void handleBulkCategory(categoryId)}
        onBulkDelete={() => void handleBulkDelete()}
      />

      {showSummary && !showEmptyLedger ? (
        <LedgerSummaryStrip
          summary={summary}
          isLoading={isSummaryLoading || isSummaryPlaceholder}
        />
      ) : null}

      <LedgerResults
        reviewing={reviewing}
        transactions={transactions}
        mutations={mutations}
        isError={isError}
        hasData={Boolean(data)}
        showEmptyLedger={showEmptyLedger}
        isLoading={isLoading}
        isUpdating={isUpdating}
        dense={dense}
        view={view}
        hasActiveFilters={hasActiveFilters}
        onSortChange={(sort) => onViewChange({ ...view, sort, page: 1 })}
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
        onClearFilters={() => void onViewChange(clearedViewSearch(view))}
        onRefetch={() => void refetch()}
      />

      <Paginator
        pagination={pagination}
        isLoading={isUpdating}
        onPageChange={(page) => onViewChange({ ...view, page })}
        onPageSizeChange={(pageSize) =>
          onViewChange({ ...view, pageSize, page: 1 })
        }
      />

      <LedgerDialogs
        editMerchant={editMerchant}
        editCategory={editCategory}
        createMerchantOpen={createMerchantOpen}
        createCategoryOpen={createCategoryOpen}
        splitDialog={splitDialog}
        transactionDrawerOpen={transactionDrawerOpen}
        recordId={recordId}
        selectedTransaction={selectedTransaction}
        selectedPendingKind={selectedPendingKind}
        transactions={isUpdating ? EMPTY_TRANSACTIONS : transactions}
        isLoading={isLoading || isUpdating}
        mutations={mutations}
        reviewNavigation={reviewNavigation}
        setEditMerchant={setEditMerchant}
        setEditCategory={setEditCategory}
        setCreateMerchantOpen={setCreateMerchantOpen}
        setCreateCategoryOpen={setCreateCategoryOpen}
        setSplitDialog={setSplitDialog}
        onTransactionDrawerOpenChange={onTransactionDrawerOpenChange}
        openRecord={(id) => openRecord(id)}
        closeRecord={closeRecord}
        queryClient={queryClient}
        viewKey={viewKey}
        summaryKey={summaryKey}
        onRefreshView={refreshView}
      />
    </div>
  );
}
