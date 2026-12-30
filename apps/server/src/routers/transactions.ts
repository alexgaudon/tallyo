import crypto from "node:crypto";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { category, merchant, merchantKeyword, transaction } from "@/db/schema";
import { enqueueSuggestionJobs } from "@/lib/suggestion-queue";
import { getRuleMatchedTransactionIds } from "@/lib/rule-transactions";
import {
  buildTransactionOrderBy,
  buildTransactionSummarySelection,
  buildTransactionWhere,
  type TransactionViewFilter,
  transactionViewFilterSchema,
  transactionViewSchema,
} from "@/lib/transaction-view";
import { db } from "../db";
import { logger } from "../lib/logger";
import { protectedProcedure } from "../lib/orpc";
import { getMerchantFromVendor } from "./merchants";

// Helper functions
const withErrorHandling = <T>(
  operation: () => Promise<T>,
  errorContext: string,
  userId?: string,
): Promise<T> => {
  return operation().catch((error) => {
    logger.error(`${errorContext}${userId ? ` for user ${userId}` : ""}:`, {
      error,
    });
    if (error instanceof Error) {
      throw new Error(`${errorContext}: ${error.message}`);
    }
    throw new Error(
      `An unexpected error occurred while ${errorContext.toLowerCase()}`,
    );
  });
};

export const getTransactionWithRelations = async (transactionId: string) => {
  return await db.query.transaction.findFirst({
    where: eq(transaction.id, transactionId),
    with: {
      merchant: true,
      category: {
        with: {
          parentCategory: true,
        },
      },
      suggestedCategory: true,
      suggestedMerchant: true,
    },
  });
};

export const validateTransactionOwnership = async (
  transactionId: string,
  userId: string,
) => {
  const currentTransaction = await db.query.transaction.findFirst({
    where: eq(transaction.id, transactionId),
  });

  if (!currentTransaction) {
    throw new Error("Transaction not found");
  }

  if (currentTransaction.userId !== userId) {
    throw new Error("Unauthorized to update this transaction");
  }

  return currentTransaction;
};

export const updateTransactionField = async (
  transactionId: string,
  updates: Record<string, unknown>,
  _errorContext: string,
  userId: string,
) => {
  const updatedTransaction = await db
    .update(transaction)
    .set({
      ...updates,
      updatedAt: new Date(),
    })
    .where(
      and(eq(transaction.id, transactionId), eq(transaction.userId, userId)),
    )
    .returning();

  if (!updatedTransaction || updatedTransaction.length === 0) {
    logger.error(
      `Transaction ${transactionId} not found or update failed for user ${userId}`,
    );
    throw new Error("Transaction not found or update failed");
  }

  return updatedTransaction[0];
};

export const handleKeywordRemoval = async (
  currentTransaction: { transactionDetails: string },
  currentMerchantId: string,
  _transactionId: string,
) => {
  if (!currentMerchantId) return;

  const currentMerchant = await db.query.merchant.findFirst({
    where: eq(merchant.id, currentMerchantId),
    with: { keywords: true },
  });

  if (!currentMerchant) return;

  // Look for keywords that match the transaction details (case-insensitive)
  const matchingKeywords = currentMerchant.keywords.filter(
    (keyword) =>
      keyword.keyword.toLowerCase() ===
      currentTransaction.transactionDetails.toLowerCase(),
  );

  for (const matchingKeyword of matchingKeywords) {
    logger.info(
      `Removing keyword "${matchingKeyword.keyword}" from merchant ${currentMerchant.name}`,
      { keyword: matchingKeyword.keyword, merchantId: currentMerchant.id },
    );

    await db
      .delete(merchantKeyword)
      .where(eq(merchantKeyword.id, matchingKeyword.id));
  }
};

export const MAX_BULK_TRANSACTION_IDS = 100;

export type BulkTransactionFailure = {
  id: string;
  message: string;
};

export type BulkTransactionResult = {
  succeededIds: string[];
  failed: BulkTransactionFailure[];
};

const bulkTransactionIdsSchema = z
  .array(z.string().trim().min(1, "Transaction id is required"))
  .min(1, "Select at least one transaction")
  .max(
    MAX_BULK_TRANSACTION_IDS,
    `Select at most ${MAX_BULK_TRANSACTION_IDS} transactions at once`,
  )
  .transform((ids) => Array.from(new Set(ids)));

async function assertOwnedCategory(userId: string, categoryId: string) {
  const categoryRecord = await db.query.category.findFirst({
    where: and(eq(category.id, categoryId), eq(category.userId, userId)),
  });
  if (!categoryRecord) {
    throw new Error("Category not found");
  }
  return categoryRecord;
}

async function assertOwnedMerchant(userId: string, merchantId: string) {
  const merchantRecord = await db.query.merchant.findFirst({
    where: and(eq(merchant.id, merchantId), eq(merchant.userId, userId)),
  });
  if (!merchantRecord) {
    throw new Error("Merchant not found");
  }
  return merchantRecord;
}

function getReviewAssignmentError(currentTransaction: {
  merchantId: string | null;
  categoryId: string | null;
}) {
  if (!currentTransaction.merchantId && !currentTransaction.categoryId) {
    return "Assign a category and merchant before reviewing";
  }
  if (!currentTransaction.categoryId) {
    return "Assign a category before reviewing";
  }
  if (!currentTransaction.merchantId) {
    return "Assign a merchant before reviewing";
  }
  return null;
}

const applyCategoryAssignment = async (
  userId: string,
  transactionId: string,
  categoryId: string | null,
) => {
  await validateTransactionOwnership(transactionId, userId);
  return updateTransactionField(
    transactionId,
    { categoryId },
    "updating transaction category",
    userId,
  );
};

/**
 * Single-action category update, shared with bulk category assignment. The
 * target category must belong to the same user as the transaction.
 */
export const updateTransactionCategoryForUser = async (
  userId: string,
  transactionId: string,
  categoryId: string | null,
) => {
  if (categoryId) {
    await assertOwnedCategory(userId, categoryId);
  }
  return applyCategoryAssignment(userId, transactionId, categoryId);
};

const applyMerchantAssignment = async (
  userId: string,
  transactionId: string,
  merchantId: string | null,
  currentTransaction?: Awaited<ReturnType<typeof validateTransactionOwnership>>,
) => {
  const current =
    currentTransaction ??
    (await validateTransactionOwnership(transactionId, userId));

  // Handle keyword removal from old merchant.
  if (current.merchantId && current.merchantId !== merchantId) {
    await handleKeywordRemoval(current, current.merchantId, transactionId);
  }

  const newMerchantRecord = merchantId
    ? await db.query.merchant.findFirst({
        where: and(eq(merchant.id, merchantId), eq(merchant.userId, userId)),
        with: { keywords: true },
      })
    : null;

  const updatedTransaction = await updateTransactionField(
    transactionId,
    {
      merchantId,
      categoryId: newMerchantRecord?.recommendedCategoryId ?? null,
    },
    "updating transaction merchant",
    userId,
  );

  if (merchantId) {
    await handleKeywordAddition(current, merchantId, userId);
  }

  return updatedTransaction;
};

/**
 * Single-action merchant update, shared with bulk merchant assignment. Keeps
 * the recommended-category and keyword learn/forget side effects identical.
 */
export const updateTransactionMerchantForUser = async (
  userId: string,
  transactionId: string,
  merchantId: string | null,
) => {
  if (merchantId) {
    await assertOwnedMerchant(userId, merchantId);
  }
  return applyMerchantAssignment(userId, transactionId, merchantId);
};

const setTransactionReviewedForUser = async (
  userId: string,
  transactionId: string,
  reviewed: boolean,
  currentTransaction?: Awaited<ReturnType<typeof validateTransactionOwnership>>,
) => {
  const current =
    currentTransaction ??
    (await validateTransactionOwnership(transactionId, userId));
  if (reviewed) {
    const error = getReviewAssignmentError(current);
    if (error) throw new Error(error);
  }
  return updateTransactionField(
    transactionId,
    { reviewed },
    "updating transaction reviewed status",
    userId,
  );
};

async function setBulkTransactionReview(
  userId: string,
  ids: string[],
  reviewed: boolean,
): Promise<BulkTransactionResult> {
  const updated = await db
    .update(transaction)
    .set({ reviewed, updatedAt: new Date() })
    .where(
      and(
        eq(transaction.userId, userId),
        inArray(transaction.id, ids),
        // SQL's comparisons also exclude NULL assignments. Check at the point
        // of the write so a concurrent edit can't leave a newly reviewed row incomplete.
        reviewed
          ? sql`${transaction.categoryId} <> '' AND ${transaction.merchantId} <> ''`
          : undefined,
      ),
    )
    .returning({ id: transaction.id });

  const updatedIds = new Set(updated.map(({ id }) => id));
  const succeededIds = ids.filter((id) => updatedIds.has(id));
  const skippedIds = ids.filter((id) => !updatedIds.has(id));
  if (skippedIds.length === 0) return { succeededIds, failed: [] };

  const skippedRows = await db.query.transaction.findMany({
    where: inArray(transaction.id, skippedIds),
    columns: { id: true, userId: true, categoryId: true, merchantId: true },
  });
  const skippedById = new Map(skippedRows.map((row) => [row.id, row]));
  const failed = skippedIds.map((id) => {
    const row = skippedById.get(id);
    if (!row) return { id, message: "Transaction not found" };
    if (row.userId !== userId) {
      return { id, message: "Unauthorized to update this transaction" };
    }
    return {
      id,
      message:
        (reviewed && getReviewAssignmentError(row)) ||
        "Transaction not found or update failed",
    };
  });
  return { succeededIds, failed };
}

async function runBulkTransactionAction(
  ids: string[],
  action: (id: string) => Promise<unknown>,
): Promise<BulkTransactionResult> {
  const succeededIds: string[] = [];
  const failed: BulkTransactionFailure[] = [];
  for (const id of ids) {
    try {
      await action(id);
      succeededIds.push(id);
    } catch (error) {
      failed.push({
        id,
        message:
          error instanceof Error
            ? error.message
            : "Unable to update transaction",
      });
    }
  }
  return { succeededIds, failed };
}

export const handleKeywordAddition = async (
  currentTransaction: { transactionDetails: string },
  newMerchantId: string,
  userId: string,
) => {
  if (!newMerchantId) return;

  const newMerchantRecord = await db.query.merchant.findFirst({
    where: eq(merchant.id, newMerchantId),
    with: { keywords: true },
  });

  if (!newMerchantRecord) return;

  const description = currentTransaction.transactionDetails.toLowerCase();
  const keywordMatchFound = newMerchantRecord.keywords.some((keyword) =>
    description.includes(keyword.keyword.toLowerCase()),
  );

  if (!keywordMatchFound) {
    try {
      await db.insert(merchantKeyword).values({
        keyword: currentTransaction.transactionDetails,
        merchantId: newMerchantRecord.id,
        userId,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      logger.info(
        `Added new keyword "${currentTransaction.transactionDetails}" for merchant ${newMerchantRecord.name}`,
        {
          newKeyword: currentTransaction.transactionDetails,
          merchantId: newMerchantRecord.id,
        },
      );
    } catch (error) {
      logger.warn(
        `Failed to add keyword "${currentTransaction.transactionDetails}" for merchant ${newMerchantRecord.name}`,
        {
          error,
          keyword: currentTransaction.transactionDetails,
          merchantId: newMerchantRecord.id,
        },
      );
    }
  }
};

type TransactionSummary = {
  totalCount: number;
  totalAmount: number;
  averageAmount: number;
  monthlyAverage?: number;
};

export type TransactionSummaryAggregate = {
  totalCount: number;
  totalAmount: number;
  incomeAmount: number;
  expenseAmount: number;
  minDate: string | null;
  maxDate: string | null;
};

export type FilteredTransactionSummary = TransactionSummary & {
  /**
   * Signed sum of income-side rows. A reversal on the income side reduces it.
   */
  incomeAmount: number;
  /**
   * Positive outflow magnitude of expense-side rows. Refunds on the expense
   * side reduce it, so it is net spending rather than gross outflow.
   */
  expenseAmount: number;
  /** incomeAmount - expenseAmount. Transfers are excluded from all three. */
  netAmount: number;
};

function shouldCalculateMonthlyAverage(
  filter: Pick<TransactionViewFilter, "categories" | "merchants">,
) {
  return filter.categories?.length === 1 || filter.merchants?.length === 1;
}

function inclusiveMonthSpan(minDate: string, maxDate: string) {
  const min = new Date(`${minDate.slice(0, 10)}T00:00:00Z`);
  const max = new Date(`${maxDate.slice(0, 10)}T00:00:00Z`);
  return (
    (max.getUTCFullYear() - min.getUTCFullYear()) * 12 +
    (max.getUTCMonth() - min.getUTCMonth()) +
    1
  );
}

/**
 * Aggregates a filtered set of transactions. `monthlyAverage` is only defined
 * when exactly one category or exactly one merchant is selected, matching the
 * historical report behaviour.
 */
export const computeTransactionSummary = (
  rows: { amount: number; date: string }[],
  filter: Pick<TransactionViewFilter, "categories" | "merchants">,
): TransactionSummary => {
  const totalCount = rows.length;
  const totalAmount = rows.reduce((sum, row) => sum + Number(row.amount), 0);
  const averageAmount = totalCount > 0 ? totalAmount / totalCount : 0;

  let monthlyAverage: number | undefined;

  if (shouldCalculateMonthlyAverage(filter) && rows.length > 0) {
    const dates = rows.map((row) => new Date(row.date));
    const minDate = new Date(Math.min(...dates.map((d) => d.getTime())));
    const maxDate = new Date(Math.max(...dates.map((d) => d.getTime())));

    const monthsDiff =
      (maxDate.getFullYear() - minDate.getFullYear()) * 12 +
      (maxDate.getMonth() - minDate.getMonth()) +
      1;

    monthlyAverage = totalAmount / monthsDiff;
  }

  return { totalCount, totalAmount, averageAmount, monthlyAverage };
};

/**
 * Builds the API summary from SQL aggregate output. Existing fields keep their
 * historical meaning (totalAmount includes every filtered row, transfers
 * included); income/expense/net add the effective-side breakdown.
 */
export const computeTransactionSummaryFromAggregate = (
  aggregate: TransactionSummaryAggregate,
  filter: Pick<TransactionViewFilter, "categories" | "merchants">,
): FilteredTransactionSummary => {
  const totalCount = aggregate.totalCount;
  const totalAmount = aggregate.totalAmount;
  const averageAmount = totalCount > 0 ? totalAmount / totalCount : 0;
  const incomeAmount = aggregate.incomeAmount;
  const expenseAmount = aggregate.expenseAmount;
  const netAmount = incomeAmount - expenseAmount;

  let monthlyAverage: number | undefined;
  if (
    shouldCalculateMonthlyAverage(filter) &&
    totalCount > 0 &&
    aggregate.minDate &&
    aggregate.maxDate
  ) {
    monthlyAverage =
      totalAmount / inclusiveMonthSpan(aggregate.minDate, aggregate.maxDate);
  }

  return {
    totalCount,
    totalAmount,
    averageAmount,
    monthlyAverage,
    incomeAmount,
    expenseAmount,
    netAmount,
  };
};

export const transactionsRouter = {
  createTransaction: protectedProcedure
    .input(
      z.object({
        amount: z.number().int(),
        date: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format"),
        transactionDetails: z
          .string()
          .min(1, "Transaction details are required"),
        merchantId: z.string().optional(),
        categoryId: z.string().optional(),
        notes: z.string().optional(),
      }),
    )
    .handler(async ({ input, context }) => {
      return withErrorHandling(
        async () => {
          const merchantRecord = await getMerchantFromVendor(
            input.transactionDetails,
            context.session?.user?.id,
          );

          const newTransaction = await db
            .insert(transaction)
            .values({
              userId: context.session?.user?.id,
              amount: input.amount,
              date: input.date,
              transactionDetails: input.transactionDetails,
              merchantId: input.merchantId || merchantRecord?.id,
              categoryId:
                input.categoryId || merchantRecord?.recommendedCategoryId,
              notes: input.notes,
            })
            .returning();

          if (!newTransaction || newTransaction.length === 0) {
            throw new Error("Failed to create transaction");
          }

          // Queue an AI category suggestion when nothing was assigned. Advisory
          // only; the worker stores it as metadata for the UI to offer. Never
          // blocks the create.
          if (!newTransaction[0].categoryId) {
            try {
              await enqueueSuggestionJobs(
                [newTransaction[0].id],
                context.session.user.id,
              );
            } catch (error) {
              logger.warn("Failed to enqueue Jev suggestion job:", { error });
            }
          }

          const createdTransaction = await getTransactionWithRelations(
            newTransaction[0].id,
          );
          return { transaction: createdTransaction };
        },
        "Error creating transaction",
        context.session?.user?.id,
      );
    }),

  getView: protectedProcedure
    .input(transactionViewSchema)
    .handler(async ({ input, context }) => {
      return withErrorHandling(
        async () => {
          const userId = context.session.user.id;
          const { ruleId, ...viewInput } = input;
          let where = buildTransactionWhere(userId, viewInput);
          if (ruleId) {
            const matchedIds = await getRuleMatchedTransactionIds(
              userId,
              ruleId,
            );
            if (matchedIds.length === 0) {
              return {
                transactions: [],
                pagination: {
                  total: 0,
                  page: input.page,
                  pageSize: input.pageSize,
                  totalPages: 0,
                },
              };
            }
            const ruleWhere = and(where, inArray(transaction.id, matchedIds));
            if (ruleWhere) where = ruleWhere;
          }
          const offset = (input.page - 1) * input.pageSize;
          const orderBy = [
            ...buildTransactionOrderBy(input.sort),
            asc(transaction.id),
          ];

          // Page over the transaction table first so skipped rows never need
          // to load their merchants, categories, or suggestions.
          const pageIds = db
            .select({ id: transaction.id })
            .from(transaction)
            .where(where)
            .orderBy(...orderBy)
            .limit(input.pageSize)
            .offset(offset);

          const [[{ count }], viewTransactions] = await Promise.all([
            db
              .select({ count: sql<number>`count(*)` })
              .from(transaction)
              .where(where),
            db.query.transaction.findMany({
              where: inArray(transaction.id, pageIds),
              orderBy,
              with: {
                merchant: true,
                category: { with: { parentCategory: true } },
                suggestedCategory: true,
                suggestedMerchant: true,
              },
            }),
          ]);

          const total = Number(count);
          return {
            transactions: viewTransactions,
            pagination: {
              total,
              page: input.page,
              pageSize: input.pageSize,
              totalPages: Math.ceil(total / input.pageSize),
            },
          };
        },
        "Error fetching transaction view",
        context.session?.user?.id,
      );
    }),

  getViewSummary: protectedProcedure
    .input(transactionViewFilterSchema)
    .handler(async ({ input, context }) => {
      return withErrorHandling(
        async () => {
          const userId = context.session.user.id;
          const { ruleId, ...filterInput } = input;
          let where = buildTransactionWhere(userId, filterInput, category);
          if (ruleId) {
            const matchedIds = await getRuleMatchedTransactionIds(
              userId,
              ruleId,
            );
            if (matchedIds.length === 0) {
              return computeTransactionSummaryFromAggregate(
                {
                  totalCount: 0,
                  totalAmount: 0,
                  incomeAmount: 0,
                  expenseAmount: 0,
                  minDate: null,
                  maxDate: null,
                },
                filterInput,
              );
            }
            const ruleWhere = and(where, inArray(transaction.id, matchedIds));
            if (ruleWhere) where = ruleWhere;
          }

          // Aggregate in SQL over the full filtered set; never page rows into JS.
          const [row] = await db
            .select(buildTransactionSummarySelection(category.treatAsIncome))
            .from(transaction)
            .leftJoin(category, eq(transaction.categoryId, category.id))
            .where(where);

          return computeTransactionSummaryFromAggregate(
            {
              totalCount: Number(row?.totalCount ?? 0),
              totalAmount: Number(row?.totalAmount ?? 0),
              incomeAmount: Number(row?.incomeAmount ?? 0),
              expenseAmount: Number(row?.expenseAmount ?? 0),
              minDate: row?.minDate ?? null,
              maxDate: row?.maxDate ?? null,
            },
            filterInput,
          );
        },
        "Error fetching transaction view summary",
        context.session?.user?.id,
      );
    }),

  updateTransactionCategory: protectedProcedure
    .input(z.object({ id: z.string(), categoryId: z.string().nullable() }))
    .handler(async ({ input, context }) => {
      return withErrorHandling(
        async () => {
          const updatedTransaction = await updateTransactionCategoryForUser(
            context.session?.user?.id,
            input.id,
            input.categoryId,
          );
          return { transaction: updatedTransaction };
        },
        "Error updating transaction category",
        context.session?.user?.id,
      );
    }),

  updateTransactionMerchant: protectedProcedure
    .input(z.object({ id: z.string(), merchantId: z.string().nullable() }))
    .handler(async ({ input, context }) => {
      return withErrorHandling(
        async () => {
          const updatedTransaction = await updateTransactionMerchantForUser(
            context.session?.user?.id,
            input.id,
            input.merchantId,
          );
          return { transaction: updatedTransaction };
        },
        "Error updating transaction merchant",
        context.session?.user?.id,
      );
    }),

  toggleTransactionReviewed: protectedProcedure
    .input(z.object({ id: z.string() }))
    .handler(async ({ input, context }) => {
      return withErrorHandling(
        async () => {
          const userId = context.session?.user?.id;
          const currentTransaction = await validateTransactionOwnership(
            input.id,
            userId,
          );

          const updatedTransaction = await setTransactionReviewedForUser(
            userId,
            input.id,
            !currentTransaction.reviewed,
            currentTransaction,
          );

          return { transaction: updatedTransaction };
        },
        "Error toggling reviewed status",
        context.session?.user?.id,
      );
    }),

  updateTransactionNotes: protectedProcedure
    .input(z.object({ id: z.string(), notes: z.string().nullable() }))
    .handler(async ({ input, context }) => {
      return withErrorHandling(
        async () => {
          const updatedTransaction = await updateTransactionField(
            input.id,
            { notes: input.notes },
            "updating transaction notes",
            context.session?.user?.id,
          );
          return { transaction: updatedTransaction };
        },
        "Error updating transaction notes",
        context.session?.user?.id,
      );
    }),

  deleteTransaction: protectedProcedure
    .input(z.object({ id: z.string() }))
    .handler(async ({ input, context }) => {
      return withErrorHandling(async () => {
        const deletedTransaction = await db
          .delete(transaction)
          .where(
            and(
              eq(transaction.id, input.id),
              eq(transaction.userId, context.session?.user?.id),
            ),
          )
          .returning();

        if (!deletedTransaction || deletedTransaction.length === 0) {
          throw new Error("Transaction not found");
        }

        return { success: true };
      }, "Error deleting transaction");
    }),

  bulkUpdateTransactionReviewed: protectedProcedure
    .input(
      z.object({
        ids: bulkTransactionIdsSchema,
        reviewed: z.boolean(),
      }),
    )
    .handler(async ({ input, context }) => {
      return withErrorHandling(
        () =>
          setBulkTransactionReview(
            context.session.user.id,
            input.ids,
            input.reviewed,
          ),
        "Error updating transaction review state",
        context.session?.user?.id,
      );
    }),

  bulkUpdateTransactionCategory: protectedProcedure
    .input(
      z.object({
        ids: bulkTransactionIdsSchema,
        categoryId: z.string().nullable(),
      }),
    )
    .handler(async ({ input, context }) => {
      return withErrorHandling(
        async () => {
          const userId = context.session.user.id;
          // Validate the target once before touching any row; a foreign or
          // missing category fails the whole batch instead of partially applying.
          if (input.categoryId) {
            await assertOwnedCategory(userId, input.categoryId);
          }
          return runBulkTransactionAction(input.ids, (id) =>
            applyCategoryAssignment(userId, id, input.categoryId),
          );
        },
        "Error updating transaction categories",
        context.session?.user?.id,
      );
    }),

  bulkUpdateTransactionMerchant: protectedProcedure
    .input(
      z.object({
        ids: bulkTransactionIdsSchema,
        merchantId: z.string().nullable(),
      }),
    )
    .handler(async ({ input, context }) => {
      return withErrorHandling(
        async () => {
          const userId = context.session.user.id;
          // Validate the target once before touching any row; a foreign or
          // missing merchant fails the whole batch instead of partially applying.
          if (input.merchantId) {
            await assertOwnedMerchant(userId, input.merchantId);
          }
          return runBulkTransactionAction(input.ids, (id) =>
            applyMerchantAssignment(userId, id, input.merchantId),
          );
        },
        "Error updating transaction merchants",
        context.session?.user?.id,
      );
    }),

  bulkDeleteTransactions: protectedProcedure
    .input(z.object({ ids: bulkTransactionIdsSchema }))
    .handler(async ({ input, context }) => {
      return withErrorHandling(
        async () => {
          const userId = context.session.user.id;
          const deleted = await db
            .delete(transaction)
            .where(
              and(
                eq(transaction.userId, userId),
                inArray(transaction.id, input.ids),
              ),
            )
            .returning({ id: transaction.id });
          const deletedIds = new Set(deleted.map((row) => row.id));
          const succeededIds = input.ids.filter((id) => deletedIds.has(id));
          const failed = input.ids
            .filter((id) => !deletedIds.has(id))
            .map((id) => ({ id, message: "Transaction not found" }));
          return { succeededIds, failed };
        },
        "Error deleting transactions",
        context.session?.user?.id,
      );
    }),

  splitTransaction: protectedProcedure
    .input(
      z.object({
        id: z.string(),
        splits: z
          .array(
            z.object({
              amount: z.number().int(),
              categoryId: z.string().nullable(),
            }),
          )
          .min(2, "At least 2 splits are required"),
      }),
    )
    .handler(async ({ input, context }) => {
      return withErrorHandling(
        async () => {
          const originalTransaction = await validateTransactionOwnership(
            input.id,
            context.session?.user?.id,
          );

          // Check if this is already a split transaction
          if (originalTransaction.splitGroupId) {
            throw new Error(
              "Cannot split a transaction that is already a split",
            );
          }

          // Validate that split amounts sum to original amount
          const totalSplitAmount = input.splits.reduce(
            (sum, split) => sum + split.amount,
            0,
          );
          if (totalSplitAmount !== originalTransaction.amount) {
            throw new Error(
              `Split amounts must sum to the original transaction amount (${originalTransaction.amount}), got ${totalSplitAmount}`,
            );
          }

          // The original row is deleted below, so the split children share a
          // logical group id rather than referencing a parent transaction.
          const splitGroupId = crypto.randomUUID();

          // Delete the original and insert the splits atomically so a failed
          // insert cannot leave the transaction permanently deleted.
          return db.transaction(async (tx) => {
            await tx.delete(transaction).where(eq(transaction.id, input.id));

            // Create new transactions for each split
            const createdTransactions = [];

            for (let i = 0; i < input.splits.length; i++) {
              const split = input.splits[i];
              // First split keeps original external ID, subsequent splits get -split-N suffix
              const splitExternalId =
                i === 0
                  ? originalTransaction.externalId
                  : originalTransaction.externalId
                    ? `${originalTransaction.externalId}-split-${i}`
                    : `${originalTransaction.id}-split-${i}`;

              const [newTransaction] = await tx
                .insert(transaction)
                .values({
                  userId: context.session?.user?.id,
                  merchantId: originalTransaction.merchantId,
                  categoryId: split.categoryId,
                  amount: split.amount,
                  date: originalTransaction.date,
                  transactionDetails: originalTransaction.transactionDetails,
                  notes: originalTransaction.notes,
                  externalId: splitExternalId,
                  reviewed: originalTransaction.reviewed,
                  flow: originalTransaction.flow,
                  excludedFromInsights:
                    originalTransaction.excludedFromInsights,
                  splitGroupId,
                  createdAt: new Date(),
                  updatedAt: new Date(),
                })
                .returning();

              createdTransactions.push(newTransaction);
            }

            return {
              success: true,
              transactions: createdTransactions,
            };
          });
        },
        "Error splitting transaction",
        context.session?.user?.id,
      );
    }),
};
