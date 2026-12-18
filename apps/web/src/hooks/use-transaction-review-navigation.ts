import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import type { LedgerTransaction } from "@/hooks/use-transaction-mutations";
import {
  getReviewDestinationPage,
  type ReviewNavigationTarget,
  resolveNextUnreviewedTarget,
} from "@/lib/transaction-review";
import {
  type ViewScope,
  type ViewSearch,
  viewQueryOptions,
} from "@/lib/transaction-view";

export interface TransactionReviewNavigation {
  resolveNextUnreviewed: (
    transaction: LedgerTransaction,
  ) => Promise<ReviewNavigationTarget | null>;
  advanceToTarget: (
    target: ReviewNavigationTarget,
    currentRemoved: boolean,
  ) => Promise<void>;
  finishReview: () => Promise<"finished" | "closed">;
}

interface PaginationLike {
  page: number;
  totalPages: number;
}

export interface UseTransactionReviewNavigationOptions {
  view: ViewSearch;
  scope?: ViewScope;
  transactions: readonly LedgerTransaction[];
  pagination: PaginationLike;
  onViewChange: (
    next: ViewSearch,
    options?: { replace?: boolean },
  ) => void | Promise<void>;
  openRecord: (transactionId: string, options?: { replace?: boolean }) => void;
  closeRecord: (options?: {
    replace?: boolean;
    ignoreBlocker?: boolean;
  }) => void;
}

/**
 * Shared fast-review navigation for the transactions ledger and reports.
 * Resolves the next unreviewed row across page boundaries before the review
 * mutation runs, then advances without closing the drawer.
 */
export function useTransactionReviewNavigation({
  view,
  scope = "ledger",
  transactions,
  pagination,
  onViewChange,
  openRecord,
  closeRecord,
}: UseTransactionReviewNavigationOptions): TransactionReviewNavigation {
  const queryClient = useQueryClient();

  const resolveNextUnreviewed = useCallback(
    async (transaction: LedgerTransaction) =>
      resolveNextUnreviewedTarget({
        rows: transactions,
        currentId: transaction.id,
        page: view.page,
        totalPages: pagination.totalPages,
        loadPage: async (page) => {
          const data = await queryClient.fetchQuery(
            viewQueryOptions({ ...view, page }, scope),
          );
          return data.transactions;
        },
      }),
    [transactions, view, pagination.totalPages, scope, queryClient],
  );

  const advanceToTarget = useCallback(
    async (
      target: ReviewNavigationTarget,
      currentRemoved: boolean,
    ): Promise<void> => {
      const destinationPage = getReviewDestinationPage({
        currentPage: view.page,
        targetPage: target.page,
        currentRemoved,
        reviewState: view.review,
      });
      if (destinationPage !== view.page) {
        await onViewChange(
          { ...view, page: destinationPage },
          { replace: true },
        );
      } else if (currentRemoved && view.review === "unreviewed") {
        // The optimistic removal shifts the next page's first row onto this
        // page; wait for the refreshed page before opening the successor.
        const currentView = viewQueryOptions(view, scope);
        const cached = queryClient.getQueryData<{
          transactions: { id: string }[];
        }>(currentView.queryKey);
        if (
          !cached?.transactions.some(
            (transaction) => transaction.id === target.transactionId,
          )
        ) {
          await queryClient.fetchQuery(currentView);
        }
      }
      openRecord(target.transactionId, { replace: true });
    },
    [view, onViewChange, openRecord, queryClient, scope],
  );

  const finishReview = useCallback(async (): Promise<"finished" | "closed"> => {
    if (view.review === "unreviewed") {
      closeRecord({ ignoreBlocker: true });
      return "closed";
    }
    return "finished";
  }, [view.review, closeRecord]);

  return useMemo(
    () => ({ resolveNextUnreviewed, advanceToTarget, finishReview }),
    [resolveNextUnreviewed, advanceToTarget, finishReview],
  );
}
