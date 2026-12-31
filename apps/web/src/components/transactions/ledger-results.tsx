import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel } from "@/components/ui/panel";
import { ReviewCard } from "@/components/transactions/review-card";
import { TransactionList } from "@/components/transactions/transaction-list";
import type {
  LedgerTransaction,
  TransactionMutations,
} from "@/hooks/use-transaction-mutations";
import type { ViewSearch } from "@/lib/transaction-view";
import { cn } from "@/lib/utils";

interface LedgerResultsProps {
  reviewing: boolean;
  transactions: LedgerTransaction[];
  mutations: TransactionMutations;
  isError: boolean;
  hasData: boolean;
  showEmptyLedger: boolean;
  isLoading: boolean;
  isUpdating: boolean;
  dense: boolean;
  view: ViewSearch;
  hasActiveFilters: boolean;
  onSortChange: (sort: ViewSearch["sort"]) => void;
  selectedIds: ReadonlySet<string>;
  onToggleSelected: (transactionId: string) => void;
  onToggleAllVisible: () => void;
  selectionDisabled: boolean;
  onCustomSplit: (transaction: LedgerTransaction) => void;
  onEditMerchant: (merchantId: string) => void;
  onEditCategory: (categoryId: string) => void;
  onCreateMerchant: () => void;
  onCreateCategory: () => void;
  onMerchantClick: (merchantId: string) => void;
  onCategoryClick: (categoryId: string) => void;
  onOpenTransaction: (transactionId: string) => void;
  onClearFilters: () => void;
  onRefetch: () => void;
}

export function LedgerResults({
  reviewing,
  transactions,
  mutations,
  isError,
  hasData,
  showEmptyLedger,
  isLoading,
  isUpdating,
  dense,
  view,
  hasActiveFilters,
  onSortChange,
  selectedIds,
  onToggleSelected,
  onToggleAllVisible,
  selectionDisabled,
  onCustomSplit,
  onEditMerchant,
  onEditCategory,
  onCreateMerchant,
  onCreateCategory,
  onMerchantClick,
  onCategoryClick,
  onOpenTransaction,
  onClearFilters,
  onRefetch,
}: LedgerResultsProps) {
  return (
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
          onEditMerchant={onEditMerchant}
          onEditCategory={onEditCategory}
          onCreateMerchant={onCreateMerchant}
          onCreateCategory={onCreateCategory}
        />
      ) : null}

      {isError && !hasData ? (
        <Panel title="Couldn't load transactions">
          <Button variant="outline" size="sm" onClick={onRefetch}>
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
              onClick={onClearFilters}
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
          onSortChange={onSortChange}
          isLoading={isLoading || (isUpdating && transactions.length === 0)}
          isUpdating={isUpdating}
          selectedIds={selectedIds}
          onToggleSelected={onToggleSelected}
          onToggleAllVisible={onToggleAllVisible}
          selectionDisabled={selectionDisabled}
          onCustomSplit={onCustomSplit}
          onEditMerchant={onEditMerchant}
          onEditCategory={onEditCategory}
          onCreateMerchant={onCreateMerchant}
          onCreateCategory={onCreateCategory}
          onMerchantClick={onMerchantClick}
          onCategoryClick={onCategoryClick}
          onOpenTransaction={onOpenTransaction}
        />
      )}
    </div>
  );
}
