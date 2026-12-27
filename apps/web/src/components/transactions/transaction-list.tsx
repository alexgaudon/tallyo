import { useHotkey } from "@tanstack/react-hotkeys";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useMemo, useRef, useState } from "react";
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

  if (transactions.length === 0) {
    return (
      <div ref={listRef} className="min-w-0">
        <ManagementTableFrame aria-label="Transactions">
          <ManagementTableState
            state="empty"
            title={
              reviewOnly
                ? "All caught up"
                : hasActiveFilters
                  ? "No transactions match your filters"
                  : "No transactions yet"
            }
            description={
              reviewOnly
                ? "Every transaction has been reviewed."
                : hasActiveFilters
                  ? "Try adjusting or clearing your search criteria."
                  : "Import or add a transaction to get started."
            }
          />
        </ManagementTableFrame>
      </div>
    );
  }

  const sortable = Boolean(onSortChange);
  const selectionEnabled = Boolean(onToggleSelected && onToggleAllVisible);
  const visibleCount = transactions.length;
  const allVisibleSelected =
    selectionEnabled &&
    visibleCount > 0 &&
    transactions.every((transaction) => selectedIds?.has(transaction.id));
  const someVisibleSelected =
    selectionEnabled &&
    transactions.some((transaction) => selectedIds?.has(transaction.id));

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
          <ManagementTableHead>
            <tr>
              {selectionEnabled ? (
                <ManagementTableHeaderCell className="w-10 px-0 text-center">
                  <SelectionCheckbox
                    label={
                      allVisibleSelected
                        ? `Clear selection of ${visibleCount} visible ${
                            visibleCount === 1 ? "transaction" : "transactions"
                          } on this page`
                        : `Select all ${visibleCount} visible ${
                            visibleCount === 1 ? "transaction" : "transactions"
                          } on this page`
                    }
                    checked={Boolean(allVisibleSelected)}
                    indeterminate={someVisibleSelected && !allVisibleSelected}
                    disabled={selectionDisabled || visibleCount === 0}
                    onChange={() => onToggleAllVisible?.()}
                  />
                </ManagementTableHeaderCell>
              ) : null}
              <ManagementTableHeaderCell
                className="w-[6.5rem]"
                sortDirection={
                  sortable
                    ? sort === "date"
                      ? "descending"
                      : "none"
                    : undefined
                }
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
                sortDirection={
                  sortable
                    ? sort === "amount"
                      ? "descending"
                      : "none"
                    : undefined
                }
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
                onToggleChecked={
                  onToggleSelected
                    ? () => onToggleSelected(transaction.id)
                    : undefined
                }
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
                onNavigateRow={(transactionId, direction) => {
                  const index = transactions.findIndex(
                    (candidate) => candidate.id === transactionId,
                  );
                  if (index < 0) return;
                  const nextIndex = getNextRowIndex(
                    index,
                    transactions.length,
                    direction,
                  );
                  if (nextIndex !== null) focusRowAt(nextIndex);
                }}
                onOpenTransaction={
                  onOpenTransaction
                    ? (transactionId) => {
                        setActiveRowId(transactionId);
                        onOpenTransaction(transactionId);
                      }
                    : undefined
                }
              />
            ))}
          </ManagementTableBody>
        </ManagementTable>
      </ManagementTableFrame>
    </div>
  );
}
