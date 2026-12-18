import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { CreateCategoryDialog } from "@/components/categories/create-category-dialog";
import { EditCategoryDialog } from "@/components/categories/edit-category-dialog";
import { CreateMerchantDialog } from "@/components/merchants/create-merchant-dialog";
import { EditMerchantDialog } from "@/components/merchants/edit-merchant-dialog";
import { ReviewCard } from "@/components/transactions/review-card";
import { SplitTransactionDialog } from "@/components/transactions/split-transaction-dialog";
import { TransactionDetailDrawer } from "@/components/transactions/transaction-detail-drawer";
import { TransactionList } from "@/components/transactions/transaction-list";
import { TransactionSummaryStrip } from "@/components/transactions/transaction-summary";
import { ViewControls } from "@/components/transactions/view-controls";
import { type PaginationInfo, Paginator } from "@/components/ui/paginator";
import { Panel } from "@/components/ui/panel";
import { useRecordDrawerUrl } from "@/hooks/use-record-drawer-url";
import { useTransactionReviewNavigation } from "@/hooks/use-transaction-review-navigation";
import {
  type LedgerTransaction,
  useTransactionMutations,
} from "@/hooks/use-transaction-mutations";
import { getPendingKindForTransaction } from "@/lib/transaction-detail";
import {
  hasActiveViewFilters,
  type ViewScope,
  type ViewSearch,
  viewQueryOptions,
  viewSummaryQueryOptions,
} from "@/lib/transaction-view";
import { cn } from "@/lib/utils";
import { orpc } from "@/utils/orpc";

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
  className,
}: LedgerViewProps) {
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery(viewQueryOptions(view, scope));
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

  const transactions = data?.transactions ?? [];
  const selectedTransaction = recordId
    ? (transactions.find((transaction) => transaction.id === recordId) ?? null)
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
    queryClient.invalidateQueries({ queryKey: viewKey });
    queryClient.invalidateQueries({ queryKey: summaryKey });
    queryClient.invalidateQueries({
      queryKey: orpc.categories.getUserCategories.queryOptions().queryKey,
    });
  };

  return (
    <div className={cn(dense ? "space-y-4" : "space-y-6", className)}>
      <Panel dense>
        <ViewControls
          view={view}
          onViewChange={onViewChange}
          resultCount={data ? pagination.total : undefined}
        />
      </Panel>

      {showSummary ? (
        <TransactionSummaryStrip
          summary={summary}
          isLoading={isSummaryLoading || isSummaryPlaceholder}
        />
      ) : null}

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

      <TransactionList
        transactions={transactions}
        hasActiveFilters={hasActiveViewFilters(view)}
        reviewOnly={reviewing}
        mutations={mutations}
        sort={view.sort}
        onSortChange={(sort) => onViewChange({ ...view, sort, page: 1 })}
        isLoading={isLoading}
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

      <Paginator
        pagination={pagination}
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
        ledgerTransactions={transactions}
        mutations={mutations}
        pendingKind={selectedPendingKind}
        isLoading={isLoading}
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
          queryClient.invalidateQueries({ queryKey: summaryKey });
          if (splitDialog.fromDrawer) {
            closeRecord({ ignoreBlocker: true });
          }
        }}
      />
    </div>
  );
}
