import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  applyBulkReviewedToViewData,
  patchTransactionsInView,
  removeTransactionsFromViewData,
} from "@/lib/ledger-bulk";
import {
  type ViewScope,
  type ViewSearch,
  viewQueryOptions,
  viewSummaryQueryOptions,
} from "@/lib/transaction-view";
import { orpc } from "@/utils/orpc";
import type {
  Category,
  MerchantWithKeywordsAndCategory,
} from "../../../server/src/routers";

/**
 * Prefix key for every `dashboard.*` query. Reviewing a transaction changes what
 * the dashboard aggregates, so the ledger invalidates this whole subtree.
 */
const dashboardQueryKey = orpc.dashboard.key();
const sessionQueryKey = ["session"] as const;

function readCategories(
  queryClient: ReturnType<typeof useQueryClient>,
  categoriesQueryKey: readonly unknown[],
): Category[] {
  return (
    queryClient.getQueryData<{ categories: Category[] }>(categoriesQueryKey)
      ?.categories ?? []
  );
}

function readMerchants(
  queryClient: ReturnType<typeof useQueryClient>,
  merchantsQueryKey: readonly unknown[],
): MerchantWithKeywordsAndCategory[] {
  return (
    queryClient.getQueryData<MerchantWithKeywordsAndCategory[]>(
      merchantsQueryKey,
    ) ?? []
  );
}

function optimisticOptions<TVars>(
  queryClient: ReturnType<typeof useQueryClient>,
  viewKey: readonly unknown[],
  summaryQueryKey: readonly unknown[],
  transform: (data: LedgerViewData, vars: TVars) => LedgerViewData,
) {
  return {
    onMutate: async (vars: TVars) => {
      await queryClient.cancelQueries({ queryKey: viewKey });
      const previousData = queryClient.getQueryData<LedgerViewData>(viewKey);
      queryClient.setQueryData<LedgerViewData>(viewKey, (old) =>
        old ? transform(old, vars) : old,
      );
      return { previousData };
    },
    onError: (
      _error: unknown,
      _vars: TVars,
      context?: { previousData?: LedgerViewData },
    ) => {
      if (context?.previousData !== undefined) {
        queryClient.setQueryData(viewKey, context.previousData);
      }
    },
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: viewKey }),
        queryClient.invalidateQueries({ queryKey: summaryQueryKey }),
      ]);
    },
  };
}

function patchUnreviewedSessionCount(
  queryClient: ReturnType<typeof useQueryClient>,
  delta: number,
) {
  queryClient.setQueryData<{
    meta?: { unreviewedTransactionCount?: number };
  }>(sessionQueryKey, (old) => {
    if (typeof old?.meta?.unreviewedTransactionCount !== "number") return old;
    return {
      ...old,
      meta: {
        ...old.meta,
        unreviewedTransactionCount: Math.max(
          0,
          old.meta.unreviewedTransactionCount + delta,
        ),
      },
    };
  });
}

function invalidateBulkQueries(
  queryClient: ReturnType<typeof useQueryClient>,
  keys: {
    view: readonly unknown[];
    summary: readonly unknown[];
    categories: readonly unknown[];
    merchants: readonly unknown[];
  },
) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: keys.view }),
    queryClient.invalidateQueries({ queryKey: keys.summary }),
    queryClient.invalidateQueries({ queryKey: dashboardQueryKey }),
    queryClient.invalidateQueries({ queryKey: keys.categories }),
    queryClient.invalidateQueries({ queryKey: keys.merchants }),
  ]);
}

function buildPendingMap(mutations: {
  toggleReviewed: { isPending: boolean; variables?: { id: string } };
  updateCategory: { isPending: boolean; variables?: { id: string } };
  updateMerchant: { isPending: boolean; variables?: { id: string } };
  updateNotes: { isPending: boolean; variables?: { id: string } };
  deleteTransaction: { isPending: boolean; variables?: { id: string } };
  splitTransaction: { isPending: boolean; variables?: { id: string } };
}): Record<TransactionPendingKind, string | null> {
  return {
    review: mutations.toggleReviewed.isPending
      ? (mutations.toggleReviewed.variables?.id ?? null)
      : null,
    category: mutations.updateCategory.isPending
      ? (mutations.updateCategory.variables?.id ?? null)
      : null,
    merchant: mutations.updateMerchant.isPending
      ? (mutations.updateMerchant.variables?.id ?? null)
      : null,
    notes: mutations.updateNotes.isPending
      ? (mutations.updateNotes.variables?.id ?? null)
      : null,
    remove: mutations.deleteTransaction.isPending
      ? (mutations.deleteTransaction.variables?.id ?? null)
      : null,
    split: mutations.splitTransaction.isPending
      ? (mutations.splitTransaction.variables?.id ?? null)
      : null,
  };
}

export type LedgerViewData = Awaited<
  ReturnType<typeof orpc.transactions.getView.call>
>;

export type LedgerTransaction = LedgerViewData["transactions"][number];

/** The ledger actions that can be in flight for a single row. */
export type TransactionPendingKind =
  | "review"
  | "category"
  | "merchant"
  | "notes"
  | "remove"
  | "split";

/**
 * The single optimistic-mutation surface for the ledger. Every row and the
 * review card drive these; the shared flow cancels the view query, snapshots
 * it, patches the affected row, rolls back on error, then refreshes the cache.
 * It deliberately does NOT call `router.invalidate()`: the route loader only
 * primes this same query, and re-running it would flip the route into its
 * pending state (and scroll to top) on every single row edit.
 */
export function useTransactionMutations(
  search: ViewSearch,
  scope: ViewScope = "ledger",
) {
  const queryClient = useQueryClient();
  const view = viewQueryOptions(search, scope);
  const summaryQueryKey = viewSummaryQueryOptions(search, scope).queryKey;

  const categoriesQueryKey =
    orpc.categories.getUserCategories.queryOptions().queryKey;
  const merchantsQueryKey =
    orpc.merchants.getUserMerchants.queryOptions().queryKey;

  const optimistic = <TVars>(
    transform: (data: LedgerViewData, vars: TVars) => LedgerViewData,
  ) =>
    optimisticOptions(queryClient, view.queryKey, summaryQueryKey, transform);

  const updateCategory = useMutation(
    orpc.transactions.updateTransactionCategory.mutationOptions(
      optimistic<{ id: string; categoryId: string | null }>((data, vars) => {
        const category = vars.categoryId
          ? (readCategories(queryClient, categoriesQueryKey).find(
              (c) => c.id === vars.categoryId,
            ) ?? null)
          : null;
        return {
          ...data,
          transactions: data.transactions.map((tx) =>
            tx.id === vars.id
              ? { ...tx, categoryId: vars.categoryId, category }
              : tx,
          ),
        };
      }),
    ),
  );

  const updateMerchant = useMutation(
    orpc.transactions.updateTransactionMerchant.mutationOptions(
      optimistic<{ id: string; merchantId: string | null }>((data, vars) => {
        const merchant = vars.merchantId
          ? (readMerchants(queryClient, merchantsQueryKey).find(
              (m) => m.id === vars.merchantId,
            ) ?? null)
          : null;
        const autoCategoryId = merchant?.recommendedCategoryId ?? null;
        const category = autoCategoryId
          ? (readCategories(queryClient, categoriesQueryKey).find(
              (c) => c.id === autoCategoryId,
            ) ?? null)
          : null;
        return {
          ...data,
          transactions: data.transactions.map((tx) =>
            tx.id === vars.id
              ? {
                  ...tx,
                  merchantId: vars.merchantId,
                  merchant,
                  categoryId: autoCategoryId,
                  category,
                }
              : tx,
          ),
        };
      }),
    ),
  );

  const updateNotes = useMutation(
    orpc.transactions.updateTransactionNotes.mutationOptions(
      optimistic<{ id: string; notes: string | null }>((data, vars) => ({
        ...data,
        transactions: data.transactions.map((tx) =>
          tx.id === vars.id ? { ...tx, notes: vars.notes } : tx,
        ),
      })),
    ),
  );

  /**
   * Reviewing a row changes the unreviewed count in the session cache. Patch it
   * directly instead of invalidating `["session"]`, which would refetch the
   * session, meta, and settings on every toggle.
   */
  const patchUnreviewedCount = (delta: number) =>
    patchUnreviewedSessionCount(queryClient, delta);

  const toggleReviewed = useMutation(
    orpc.transactions.toggleTransactionReviewed.mutationOptions({
      onMutate: async ({ id }) => {
        await queryClient.cancelQueries({ queryKey: view.queryKey });
        const previousData = queryClient.getQueryData<LedgerViewData>(
          view.queryKey,
        );
        const previousSession = queryClient.getQueryData(sessionQueryKey);
        const existing = previousData?.transactions.find((tx) => tx.id === id);
        const wasReviewed = existing?.reviewed;
        const nextReviewed =
          wasReviewed === undefined ? undefined : !wasReviewed;
        const leavesFilteredView =
          nextReviewed !== undefined &&
          ((search.review === "unreviewed" && nextReviewed) ||
            (search.review === "reviewed" && !nextReviewed));

        if (previousData && existing && leavesFilteredView) {
          // Remove a reviewed row from the queue before the server responds so
          // rapid review clicks always advance to the next transaction.
          queryClient.setQueryData<LedgerViewData>(
            view.queryKey,
            removeTransactionsFromViewData(previousData, [id]),
          );
        } else {
          queryClient.setQueryData<LedgerViewData>(view.queryKey, (old) =>
            old
              ? {
                  ...old,
                  transactions: old.transactions.map((tx) =>
                    tx.id === id ? { ...tx, reviewed: !tx.reviewed } : tx,
                  ),
                }
              : old,
          );
        }
        if (wasReviewed !== undefined) {
          patchUnreviewedCount(wasReviewed ? 1 : -1);
        }

        return { previousData, previousSession };
      },
      onError: (_error, _vars, context) => {
        if (context?.previousData !== undefined) {
          queryClient.setQueryData(view.queryKey, context.previousData);
        }
        if (context?.previousSession !== undefined) {
          queryClient.setQueryData(sessionQueryKey, context.previousSession);
        }
      },
      onSettled: async () => {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: view.queryKey }),
          queryClient.invalidateQueries({ queryKey: summaryQueryKey }),
          // Review state gates every dashboard insight, so a toggle must refresh
          // the canvas too. The dashboard query can stay mounted behind the
          // review lens, where only re-running it reflects the new aggregation.
          queryClient.invalidateQueries({ queryKey: dashboardQueryKey }),
        ]);
      },
    }),
  );

  const removeTransaction = (
    data: LedgerViewData,
    id: string,
  ): LedgerViewData => removeTransactionsFromViewData(data, [id]);

  const deleteTransaction = useMutation(
    orpc.transactions.deleteTransaction.mutationOptions({
      ...optimistic<{ id: string }>((data, vars) =>
        removeTransaction(data, vars.id),
      ),
    }),
  );

  const splitTransaction = useMutation(
    orpc.transactions.splitTransaction.mutationOptions(
      optimistic<{
        id: string;
        splits: { amount: number; categoryId: string | null }[];
      }>((data, vars) => removeTransaction(data, vars.id)),
    ),
  );

  const invalidateAfterBulk = () =>
    invalidateBulkQueries(queryClient, {
      view: view.queryKey,
      summary: summaryQueryKey,
      categories: categoriesQueryKey,
      merchants: merchantsQueryKey,
    });

  const bulkUpdateReviewed = useMutation(
    orpc.transactions.bulkUpdateTransactionReviewed.mutationOptions({
      onMutate: async (vars) => {
        await queryClient.cancelQueries({ queryKey: view.queryKey });
        const previousData = queryClient.getQueryData<LedgerViewData>(
          view.queryKey,
        );
        const previousSession = queryClient.getQueryData(sessionQueryKey);
        if (previousData) {
          const { data, unreviewedDelta } = applyBulkReviewedToViewData(
            previousData,
            vars.ids,
            vars.reviewed,
          );
          queryClient.setQueryData<LedgerViewData>(view.queryKey, data);
          if (unreviewedDelta !== 0) patchUnreviewedCount(unreviewedDelta);
        }
        return { previousData, previousSession };
      },
      onError: (_error, _vars, context) => {
        if (context?.previousData !== undefined) {
          queryClient.setQueryData(view.queryKey, context.previousData);
        }
        if (context?.previousSession !== undefined) {
          queryClient.setQueryData(sessionQueryKey, context.previousSession);
        }
      },
      onSettled: invalidateAfterBulk,
    }),
  );

  const bulkUpdateCategory = useMutation(
    orpc.transactions.bulkUpdateTransactionCategory.mutationOptions({
      onMutate: async (vars) => {
        await queryClient.cancelQueries({ queryKey: view.queryKey });
        const previousData = queryClient.getQueryData<LedgerViewData>(
          view.queryKey,
        );
        const category = vars.categoryId
          ? (readCategories(queryClient, categoriesQueryKey).find(
              (c) => c.id === vars.categoryId,
            ) ?? null)
          : null;
        if (previousData) {
          queryClient.setQueryData<LedgerViewData>(
            view.queryKey,
            patchTransactionsInView(previousData, vars.ids, (tx) => ({
              ...tx,
              categoryId: vars.categoryId,
              category,
            })),
          );
        }
        return { previousData };
      },
      onError: (_error, _vars, context) => {
        if (context?.previousData !== undefined) {
          queryClient.setQueryData(view.queryKey, context.previousData);
        }
      },
      onSettled: invalidateAfterBulk,
    }),
  );

  const bulkUpdateMerchant = useMutation(
    orpc.transactions.bulkUpdateTransactionMerchant.mutationOptions({
      onMutate: async (vars) => {
        await queryClient.cancelQueries({ queryKey: view.queryKey });
        const previousData = queryClient.getQueryData<LedgerViewData>(
          view.queryKey,
        );
        const merchant = vars.merchantId
          ? (readMerchants(queryClient, merchantsQueryKey).find(
              (m) => m.id === vars.merchantId,
            ) ?? null)
          : null;
        const autoCategoryId = merchant?.recommendedCategoryId ?? null;
        const autoCategory = autoCategoryId
          ? (readCategories(queryClient, categoriesQueryKey).find(
              (c) => c.id === autoCategoryId,
            ) ?? null)
          : null;
        if (previousData) {
          queryClient.setQueryData<LedgerViewData>(
            view.queryKey,
            patchTransactionsInView(previousData, vars.ids, (tx) => ({
              ...tx,
              merchantId: vars.merchantId,
              merchant,
              categoryId: autoCategoryId,
              category: autoCategory,
            })),
          );
        }
        return { previousData };
      },
      onError: (_error, _vars, context) => {
        if (context?.previousData !== undefined) {
          queryClient.setQueryData(view.queryKey, context.previousData);
        }
      },
      onSettled: invalidateAfterBulk,
    }),
  );

  const bulkDeleteTransactions = useMutation(
    orpc.transactions.bulkDeleteTransactions.mutationOptions({
      onMutate: async (vars) => {
        await queryClient.cancelQueries({ queryKey: view.queryKey });
        const previousData = queryClient.getQueryData<LedgerViewData>(
          view.queryKey,
        );
        if (previousData) {
          queryClient.setQueryData<LedgerViewData>(
            view.queryKey,
            removeTransactionsFromViewData(previousData, vars.ids),
          );
        }
        return { previousData };
      },
      onError: (_error, _vars, context) => {
        if (context?.previousData !== undefined) {
          queryClient.setQueryData(view.queryKey, context.previousData);
        }
      },
      onSettled: invalidateAfterBulk,
    }),
  );

  const isBulkPending =
    bulkUpdateReviewed.isPending ||
    bulkUpdateCategory.isPending ||
    bulkUpdateMerchant.isPending ||
    bulkDeleteTransactions.isPending;

  const isPending =
    updateCategory.isPending ||
    updateMerchant.isPending ||
    updateNotes.isPending ||
    toggleReviewed.isPending ||
    deleteTransaction.isPending ||
    splitTransaction.isPending ||
    isBulkPending;

  /**
   * The transaction currently in flight for each action, so a row can disable
   * only its own control instead of dimming the whole list. `null` when idle.
   */
  const pending = buildPendingMap({
    toggleReviewed,
    updateCategory,
    updateMerchant,
    updateNotes,
    deleteTransaction,
    splitTransaction,
  });

  return {
    updateCategory: updateCategory.mutate,
    updateMerchant: updateMerchant.mutate,
    updateNotes: updateNotes.mutate,
    updateNotesAsync: updateNotes.mutateAsync,
    toggleReviewed: toggleReviewed.mutate,
    toggleReviewedAsync: toggleReviewed.mutateAsync,
    deleteTransaction: deleteTransaction.mutate,
    splitTransaction: splitTransaction.mutateAsync,
    bulkUpdateReviewed: bulkUpdateReviewed.mutateAsync,
    bulkUpdateCategory: bulkUpdateCategory.mutateAsync,
    bulkUpdateMerchant: bulkUpdateMerchant.mutateAsync,
    bulkDeleteTransactions: bulkDeleteTransactions.mutateAsync,
    isBulkPending,
    isPending,
    pending,
  };
}

export type TransactionMutations = ReturnType<typeof useTransactionMutations>;
