import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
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
  TransactionPendingKind,
} from "@/hooks/use-transaction-mutations";
import { findMerchantsMatchingDetails } from "@/lib/merchant-suggestions";
import { orpc } from "@/utils/orpc";
import type { MerchantWithKeywordsAndCategory } from "../../../../server/src/routers";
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
  onCustomSplit: (transaction: LedgerTransaction) => void;
  onEditMerchant: (merchantId: string) => void;
  onEditCategory: (categoryId: string) => void;
  onCreateMerchant: () => void;
  onCreateCategory: () => void;
  onMerchantClick?: (merchantId: string) => void;
  onCategoryClick?: (categoryId: string) => void;
}

/** Which action (if any) is in flight for a given row. */
function pendingKindForRow(
  id: string,
  pending: TransactionMutations["pending"],
): TransactionPendingKind | null {
  for (const kind of Object.keys(pending) as TransactionPendingKind[]) {
    if (pending[kind] === id) return kind;
  }
  return null;
}

export function TransactionList({
  transactions,
  hasActiveFilters,
  reviewOnly,
  mutations,
  sort,
  onSortChange,
  isLoading = false,
  onCustomSplit,
  onEditMerchant,
  onEditCategory,
  onCreateMerchant,
  onCreateCategory,
  onMerchantClick,
  onCategoryClick,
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

  if (isLoading) {
    return (
      <ManagementTableFrame aria-label="Transactions" aria-busy="true">
        <ManagementTableState
          state="loading"
          loadingLabel="Loading transactions"
        />
      </ManagementTableFrame>
    );
  }

  if (transactions.length === 0) {
    return (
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
    );
  }

  const sortable = Boolean(onSortChange);

  return (
    <ManagementTableFrame aria-label="Transactions">
      <ManagementTable>
        <ManagementTableHead>
          <tr>
            <ManagementTableHeaderCell
              className="w-[6.5rem]"
              sortDirection={
                sortable ? (sort === "date" ? "descending" : "none") : undefined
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
              pendingKind={pendingKindForRow(transaction.id, mutations.pending)}
              mutations={mutations}
              onCustomSplit={onCustomSplit}
              onEditMerchant={onEditMerchant}
              onEditCategory={onEditCategory}
              onCreateMerchant={onCreateMerchant}
              onCreateCategory={onCreateCategory}
              onMerchantClick={onMerchantClick}
              onCategoryClick={onCategoryClick}
            />
          ))}
        </ManagementTableBody>
      </ManagementTable>
    </ManagementTableFrame>
  );
}
