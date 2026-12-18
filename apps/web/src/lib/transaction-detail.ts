import type {
  LedgerTransaction,
  TransactionPendingKind,
} from "@/hooks/use-transaction-mutations";

export type TransactionSide = "income" | "expense" | "transfer";

type TransactionSideSource = {
  flow?: LedgerTransaction["flow"] | null;
  category?: { treatAsIncome?: boolean | null } | null;
};

/**
 * Mirrors the server's `effectiveSideExpression`: an explicit flow wins, then
 * the category's income flag, then the ledger's expense fallback. The amount
 * sign alone is not authoritative for imported records.
 */
export function getTransactionSide(
  transaction: TransactionSideSource,
): TransactionSide {
  if (transaction.flow === "transfer") return "transfer";
  if (transaction.flow === "income" || transaction.flow === "expense") {
    return transaction.flow;
  }
  return transaction.category?.treatAsIncome ? "income" : "expense";
}

export function getTransactionSideLabel(side: TransactionSide): string {
  if (side === "income") return "Income";
  if (side === "transfer") return "Transfer";
  return "Expense";
}

export function getMissingAssignment(transaction: {
  category?: { id: string } | null;
  merchant?: { id: string } | null;
}): string | null {
  if (!transaction.category || !transaction.merchant) {
    if (!transaction.category && !transaction.merchant) {
      return "Choose a merchant and category to finish review";
    }
    if (!transaction.category) return "Choose a category to finish review";
    return "Choose a merchant to finish review";
  }
  return null;
}

/**
 * Split siblings can only be offered when the current filtered ledger already
 * contains them; there is no separate related-transactions endpoint.
 */
export function getSplitSiblings<
  T extends { id: string; splitGroupId: string | null },
>(transaction: T, ledger: readonly T[]): T[] {
  if (!transaction.splitGroupId) return [];
  return ledger.filter(
    (candidate) =>
      candidate.id !== transaction.id &&
      candidate.splitGroupId === transaction.splitGroupId,
  );
}

export function getPendingKindForTransaction(
  transactionId: string | null | undefined,
  pending: Record<TransactionPendingKind, string | null>,
): TransactionPendingKind | null {
  if (!transactionId) return null;
  for (const kind of Object.keys(pending) as TransactionPendingKind[]) {
    if (pending[kind] === transactionId) return kind;
  }
  return null;
}
