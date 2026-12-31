import { useHotkey } from "@tanstack/react-hotkeys";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useMemo, useRef, useState, type RefObject } from "react";
import {
  ManagementTable,
  ManagementTableBody,
  ManagementTableFrame,
  ManagementTableHead,
  ManagementTableHeaderCell,
  ManagementTableState,
} from "@/components/ui/management-table";
import type {
  LedgerTransaction,
  TransactionMutations,
} from "@/hooks/use-transaction-mutations";
import { canUseScopedShortcut, getNextRowIndex } from "@/lib/ledger-keyboard";
import { findMerchantsMatchingDetails } from "@/lib/merchant-suggestions";
import { getPendingKindForTransaction } from "@/lib/transaction-detail";
import { orpc } from "@/utils/orpc";
import type { MerchantWithKeywordsAndCategory } from "../../../../server/src/routers";
import { SelectionCheckbox } from "./selection-checkbox";
import { TransactionRow } from "./transaction-row";

interface TransactionListProps {
  transactions: LedgerTransaction[];
  hasActiveFilters: boolean;
  reviewOnly: boolean;
  mutations: TransactionMutations;
  /** Current server sort key, used for the header sort indicators. */
  sort?: "date" | "amount";
  onSortChange?: (sort: "date" | "amount") => void;
  isLoading?: boolean;
  isUpdating?: boolean;
  /** Checked bulk-selection IDs; omit to render the table without checkboxes. */
  selectedIds?: ReadonlySet<string>;
  onToggleSelected?: (transactionId: string) => void;
  onToggleAllVisible?: () => void;
  selectionDisabled?: boolean;
  onCustomSplit: (transaction: LedgerTransaction) => void;
  onEditMerchant: (merchantId: string) => void;
  onEditCategory: (categoryId: string) => void;
  onCreateMerchant: () => void;
  onCreateCategory: () => void;
  onMerchantClick?: (merchantId: string) => void;
  onCategoryClick?: (categoryId: string) => void;
  onOpenTransaction?: (transactionId: string) => void;
}

function getEmptyStateCopy(reviewOnly: boolean, hasActiveFilters: boolean) {
  if (reviewOnly) {
    return {
      title: "All caught up",
      description: "Every transaction has been reviewed.",
    };
  }
  if (hasActiveFilters) {
    return {
      title: "No transactions match your filters",
      description: "Try adjusting or clearing your search criteria.",
    };
  }
  return {
    title: "No transactions yet",
    description: "Import or add a transaction to get started.",
  };
}

function TransactionListPlaceholder({
  listRef,
  isLoading,
  reviewOnly,
  hasActiveFilters,
}: {
  listRef: RefObject<HTMLDivElement | null>;
  isLoading: boolean;
  reviewOnly: boolean;
  hasActiveFilters: boolean;
}) {
  if (isLoading) {
    return (
      <div ref={listRef} className="min-w-0">
        <ManagementTableFrame aria-label="Transactions" aria-busy="true">
          <ManagementTableState
            state="loading"
            loadingLabel="Loading transactions"
          />
        </ManagementTableFrame>
      </div>
    );
  }
  const copy = getEmptyStateCopy(reviewOnly, hasActiveFilters);
  return (
    <div ref={listRef} className="min-w-0">
      <ManagementTableFrame aria-label="Transactions">
        <ManagementTableState
          state="empty"
          title={copy.title}
          description={copy.description}
        />
      </ManagementTableFrame>
    </div>
  );
}

function getVisibleSelectionState(
  selectionEnabled: boolean,
  transactions: LedgerTransaction[],
  selectedIds?: ReadonlySet<string>,
) {
  if (!selectionEnabled || transactions.length === 0) {
    return { allVisibleSelected: false, someVisibleSelected: false };
  }
  const allVisibleSelected = transactions.every((transaction) =>
    selectedIds?.has(transaction.id),
  );
  const someVisibleSelected = transactions.some((transaction) =>
    selectedIds?.has(transaction.id),
  );
  return { allVisibleSelected, someVisibleSelected };
}

function createToggleCheckedHandler(
  onToggleSelected: ((transactionId: string) => void) | undefined,
  transactionId: string,
) {
  return onToggleSelected ? () => onToggleSelected(transactionId) : undefined;
}

function createOpenTransactionHandler(
  onOpenTransaction: ((transactionId: string) => void) | undefined,
  setActiveRowId: (transactionId: string) => void,
) {
  return onOpenTransaction
    ? (transactionId: string) => {
        setActiveRowId(transactionId);
        onOpenTransaction(transactionId);
      }
    : undefined;
}

function navigateTransactionRow(
  transactionId: string,
  direction: 1 | -1,
  transactions: LedgerTransaction[],
  focusRowAt: (index: number) => void,
) {
  const index = transactions.findIndex(
    (candidate) => candidate.id === transactionId,
  );
  if (index < 0) return;
  const nextIndex = getNextRowIndex(index, transactions.length, direction);
  if (nextIndex !== null) focusRowAt(nextIndex);
}

function TransactionListHeader({
  selectionEnabled,
  allVisibleSelected,
  someVisibleSelected,
  visibleCount,
  selectionDisabled,
  onToggleAllVisible,
  sortable,
  sort,
  onSortChange,
}: {
  selectionEnabled: boolean;
  allVisibleSelected: boolean;
  someVisibleSelected: boolean;
  visibleCount: number;
  selectionDisabled: boolean;
  onToggleAllVisible?: () => void;
  sortable: boolean;
  sort?: "date" | "amount";
  onSortChange?: (sort: "date" | "amount") => void;
}) {
  const sortDirectionFor = (key: "date" | "amount") => {
    if (!sortable) return undefined;
    return sort === key ? "descending" : "none";
  };
  const noun = visibleCount === 1 ? "transaction" : "transactions";
  const selectionLabel = allVisibleSelected
    ? `Clear selection of ${visibleCount} visible ${noun} on this page`
    : `Select all ${visibleCount} visible ${noun} on this page`;

  return (
    <ManagementTableHead>
      <tr>
        {selectionEnabled ? (
          <ManagementTableHeaderCell className="w-10 px-0 text-center">
            <SelectionCheckbox
              label={selectionLabel}
              checked={allVisibleSelected}
              indeterminate={someVisibleSelected && !allVisibleSelected}
              disabled={selectionDisabled || visibleCount === 0}
              onChange={() => onToggleAllVisible?.()}
            />
          </ManagementTableHeaderCell>
        ) : null}
        <ManagementTableHeaderCell
          className="w-[6.5rem]"
          sortDirection={sortDirectionFor("date")}
          onSort={onSortChange ? () => onSortChange("date") : undefined}
          sortLabel="Sort by date, newest first"
        >
          Date
        </ManagementTableHeaderCell>
        <ManagementTableHeaderCell>Merchant</ManagementTableHeaderCell>
        <ManagementTableHeaderCell className="w-[9rem]">
          Category
        </ManagementTableHeaderCell>
        <ManagementTableHeaderCell className="w-[7.5rem]">
          Notes
        </ManagementTableHeaderCell>
        <ManagementTableHeaderCell
          align="right"
          className="w-[9.5rem]"
          sortDirection={sortDirectionFor("amount")}
          onSort={onSortChange ? () => onSortChange("amount") : undefined}
          sortLabel="Sort by amount, largest first"
        >
          Amount
        </ManagementTableHeaderCell>
        <ManagementTableHeaderCell className="w-[9rem]">
          Status
        </ManagementTableHeaderCell>
        <ManagementTableHeaderCell align="right" className="w-[6.5rem]">
          Actions
        </ManagementTableHeaderCell>
      </tr>
    </ManagementTableHead>
  );
}

export function TransactionList({
  transactions,
  hasActiveFilters,
  reviewOnly,
  mutations,
  sort,
  onSortChange,
  isLoading = false,
  isUpdating = false,
  selectedIds,
  onToggleSelected,
  onToggleAllVisible,
  selectionDisabled = false,
  onCustomSplit,
  onEditMerchant,
  onEditCategory,
  onCreateMerchant,
  onCreateCategory,
  onMerchantClick,
  onCategoryClick,
  onOpenTransaction,
}: TransactionListProps) {
  const { data: merchantsData } = useQuery(
    orpc.merchants.getUserMerchants.queryOptions(),
  );
  const merchants = useMemo(() => merchantsData ?? [], [merchantsData]);

  const suggestedMerchantByTransactionId = useMemo(() => {
    const map = new Map<string, MerchantWithKeywordsAndCategory>();
    for (const transaction of transactions) {
      const matches = findMerchantsMatchingDetails(
        merchants,
        transaction.transactionDetails,
      );
      if (matches[0]) {
        map.set(transaction.id, matches[0]);
      }
    }
    return map;
  }, [transactions, merchants]);

  const listRef = useRef<HTMLDivElement>(null);
  const [activeRowId, setActiveRowId] = useState<string | null>(null);
  const activeId =
    activeRowId && transactions.some((tx) => tx.id === activeRowId)
      ? activeRowId
      : null;

  const focusRowAt = useCallback(
    (index: number) => {
      const transaction = transactions[index];
      const row = listRef.current?.querySelectorAll<HTMLElement>(
        '[data-slot="management-table-row"]',
      )[index];
      if (!transaction || !row) return;
      setActiveRowId(transaction.id);
      row.focus({ preventScroll: true });
      row.scrollIntoView({ block: "nearest", inline: "nearest" });
    },
    [transactions],
  );

  const moveRow = useCallback(
    (direction: 1 | -1) => {
      const currentIndex = activeId
        ? transactions.findIndex((transaction) => transaction.id === activeId)
        : -1;
      const nextIndex = getNextRowIndex(
        currentIndex,
        transactions.length,
        direction,
      );
      if (nextIndex !== null) focusRowAt(nextIndex);
    },
    [activeId, transactions, focusRowAt],
  );

  const clearRowSelection = useCallback(() => {
    const active = document.activeElement;
    if (
      active instanceof HTMLElement &&
      active.closest('[data-slot="management-table-row"]')
    ) {
      active.blur();
    }
    setActiveRowId(null);
  }, []);

  const keyboardNavigationEnabled =
    Boolean(onOpenTransaction) &&
    transactions.length > 0 &&
    !isLoading &&
    !isUpdating;

  useHotkey(
    "J",
    (event) => {
      if (!keyboardNavigationEnabled) return;
      if (!canUseScopedShortcut(event)) return;
      moveRow(1);
    },
    { enabled: keyboardNavigationEnabled, ignoreInputs: true },
  );

  useHotkey(
    "K",
    (event) => {
      if (!keyboardNavigationEnabled) return;
      if (!canUseScopedShortcut(event)) return;
      moveRow(-1);
    },
    { enabled: keyboardNavigationEnabled, ignoreInputs: true },
  );

  useHotkey(
    "Escape",
    (event) => {
      if (!activeId || isUpdating) return;
      if (!canUseScopedShortcut(event)) return;
      clearRowSelection();
    },
    { enabled: Boolean(activeId) && !isUpdating, ignoreInputs: true },
  );

  if (isLoading || transactions.length === 0) {
    return (
      <TransactionListPlaceholder
        listRef={listRef}
        isLoading={isLoading}
        reviewOnly={reviewOnly}
        hasActiveFilters={hasActiveFilters}
      />
    );
  }

  const sortable = Boolean(onSortChange);
  const selectionEnabled = Boolean(onToggleSelected && onToggleAllVisible);
  const visibleCount = transactions.length;
  const { allVisibleSelected, someVisibleSelected } = getVisibleSelectionState(
    selectionEnabled,
    transactions,
    selectedIds,
  );

  return (
    <div ref={listRef} className="min-w-0">
      <span className="sr-only">
        Use J and K to move between transactions, Enter to open details, and
        Escape to clear the selected row.
        {selectionEnabled
          ? " Use the checkboxes to select visible rows for bulk actions."
          : ""}
      </span>
      <ManagementTableFrame aria-label="Transactions">
        <ManagementTable>
          <TransactionListHeader
            selectionEnabled={selectionEnabled}
            allVisibleSelected={Boolean(allVisibleSelected)}
            someVisibleSelected={Boolean(someVisibleSelected)}
            visibleCount={visibleCount}
            selectionDisabled={selectionDisabled}
            onToggleAllVisible={onToggleAllVisible}
            sortable={sortable}
            sort={sort}
            onSortChange={onSortChange}
          />
          <ManagementTableBody>
            {transactions.map((transaction) => (
              <TransactionRow
                key={transaction.id}
                transaction={transaction}
                suggestedMerchant={
                  suggestedMerchantByTransactionId.get(transaction.id) ?? null
                }
                pendingKind={getPendingKindForTransaction(
                  transaction.id,
                  mutations.pending,
                )}
                mutations={mutations}
                checked={Boolean(selectedIds?.has(transaction.id))}
                onToggleChecked={createToggleCheckedHandler(
                  onToggleSelected,
                  transaction.id,
                )}
                selectionDisabled={selectionDisabled}
                onCustomSplit={onCustomSplit}
                onEditMerchant={onEditMerchant}
                onEditCategory={onEditCategory}
                onCreateMerchant={onCreateMerchant}
                onCreateCategory={onCreateCategory}
                onMerchantClick={onMerchantClick}
                onCategoryClick={onCategoryClick}
                selected={activeId === transaction.id}
                onRowFocus={(transactionId) => setActiveRowId(transactionId)}
                onNavigateRow={(transactionId, direction) =>
                  navigateTransactionRow(
                    transactionId,
                    direction,
                    transactions,
                    focusRowAt,
                  )
                }
                onOpenTransaction={createOpenTransactionHandler(
                  onOpenTransaction,
                  setActiveRowId,
                )}
              />
            ))}
          </ManagementTableBody>
        </ManagementTable>
      </ManagementTableFrame>
    </div>
  );
}
