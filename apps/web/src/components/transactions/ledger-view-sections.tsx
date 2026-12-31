import { CreateCategoryDialog } from "@/components/categories/create-category-dialog";
import { EditCategoryDialog } from "@/components/categories/edit-category-dialog";
import { CreateMerchantDialog } from "@/components/merchants/create-merchant-dialog";
import { EditMerchantDialog } from "@/components/merchants/edit-merchant-dialog";
import { SplitTransactionDialog } from "@/components/transactions/split-transaction-dialog";
import { TransactionBulkActions } from "@/components/transactions/transaction-bulk-actions";
import { TransactionDetailDrawer } from "@/components/transactions/transaction-detail-drawer";
import { TransactionSummaryStrip } from "@/components/transactions/transaction-summary";
import { ViewControls } from "@/components/transactions/view-controls";
import { Panel } from "@/components/ui/panel";
import type {
  LedgerTransaction,
  TransactionMutations,
  TransactionPendingKind,
} from "@/hooks/use-transaction-mutations";
import type { useTransactionReviewNavigation } from "@/hooks/use-transaction-review-navigation";
import type { TransactionSummaryTotals } from "@/components/transactions/transaction-summary";
import type { ViewSearch } from "@/lib/transaction-view";
import { orpc } from "@/utils/orpc";
import type { QueryClient } from "@tanstack/react-query";

export function LedgerToolbarPanel({
  view,
  onViewChange,
  resultCount,
  isUpdating,
  selectedCount,
  mutations,
  onBulkReview,
  onBulkMerchant,
  onBulkCategory,
  onBulkDelete,
}: {
  view: ViewSearch;
  onViewChange: (next: ViewSearch) => void;
  resultCount?: number;
  isUpdating: boolean;
  selectedCount: number;
  mutations: TransactionMutations;
  onBulkReview: (reviewed: boolean) => void;
  onBulkMerchant: (merchantId: string | null) => void;
  onBulkCategory: (categoryId: string | null) => void;
  onBulkDelete: () => void;
}) {
  return (
    <Panel dense>
      <ViewControls
        view={view}
        onViewChange={onViewChange}
        resultCount={resultCount}
        isUpdating={isUpdating}
        selectedCount={selectedCount}
        bulkLabel={`${selectedCount} selected on this page`}
        bulk={
          <TransactionBulkActions
            selectedCount={selectedCount}
            isPending={mutations.isBulkPending}
            onSetReviewed={onBulkReview}
            onAssignMerchant={onBulkMerchant}
            onAssignCategory={onBulkCategory}
            onDelete={onBulkDelete}
          />
        }
      />
    </Panel>
  );
}

export function LedgerSummaryStrip({
  summary,
  isLoading,
}: {
  summary: TransactionSummaryTotals | undefined;
  isLoading: boolean;
}) {
  return <TransactionSummaryStrip summary={summary} isLoading={isLoading} />;
}

export interface LedgerDialogState {
  editMerchant: { open: boolean; merchantId: string };
  editCategory: { open: boolean; categoryId: string };
  createMerchantOpen: boolean;
  createCategoryOpen: boolean;
  splitDialog: {
    open: boolean;
    transaction: LedgerTransaction | null;
    fromDrawer: boolean;
  };
  transactionDrawerOpen: boolean;
  recordId: string | null;
  selectedTransaction: LedgerTransaction | null;
  selectedPendingKind: TransactionPendingKind | null;
  transactions: LedgerTransaction[];
  isLoading: boolean;
  mutations: TransactionMutations;
  reviewNavigation: ReturnType<typeof useTransactionReviewNavigation>;
  setEditMerchant: (state: { open: boolean; merchantId: string }) => void;
  setEditCategory: (state: { open: boolean; categoryId: string }) => void;
  setCreateMerchantOpen: (open: boolean) => void;
  setCreateCategoryOpen: (open: boolean) => void;
  setSplitDialog: (state: {
    open: boolean;
    transaction: LedgerTransaction | null;
    fromDrawer: boolean;
  }) => void;
  onTransactionDrawerOpenChange: (open: boolean) => void;
  openRecord: (id: string) => void;
  closeRecord: (options?: {
    replace?: boolean;
    ignoreBlocker?: boolean;
  }) => void;
  queryClient: QueryClient;
  viewKey: readonly unknown[];
  summaryKey: readonly unknown[];
  onRefreshView: () => void;
}

export function LedgerDialogs({
  editMerchant,
  editCategory,
  createMerchantOpen,
  createCategoryOpen,
  splitDialog,
  transactionDrawerOpen,
  recordId,
  selectedTransaction,
  selectedPendingKind,
  transactions,
  isLoading,
  mutations,
  reviewNavigation,
  setEditMerchant,
  setEditCategory,
  setCreateMerchantOpen,
  setCreateCategoryOpen,
  setSplitDialog,
  onTransactionDrawerOpenChange,
  openRecord,
  closeRecord,
  queryClient,
  viewKey,
  summaryKey,
  onRefreshView,
}: LedgerDialogState) {
  const openSplit = (transaction: LedgerTransaction, fromDrawer: boolean) => {
    setSplitDialog({ open: true, transaction, fromDrawer });
  };
  return (
    <>
      <EditMerchantDialog
        open={editMerchant.open}
        onOpenChange={(open) =>
          setEditMerchant({ open, merchantId: editMerchant.merchantId })
        }
        merchantId={editMerchant.merchantId}
        onSuccess={onRefreshView}
      />

      <EditCategoryDialog
        open={editCategory.open}
        onOpenChange={(open) =>
          setEditCategory({ open, categoryId: editCategory.categoryId })
        }
        categoryId={editCategory.categoryId}
        onSuccess={onRefreshView}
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
        onOpenTransaction={openRecord}
        onCustomSplit={(transaction) => openSplit(transaction, true)}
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
    </>
  );
}
