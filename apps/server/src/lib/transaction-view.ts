import {
  and,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNull,
  lte,
  or,
  type SQL,
  type SQLWrapper,
  sql,
} from "drizzle-orm";
import { z } from "zod";
import { type category, transaction } from "@/db/schema";

/**
 * Transactions dated further in the future than this are filtered out as likely
 * data-entry errors. The external import API allows up to this window.
 */
export const MAX_FUTURE_TRANSACTION_DAYS = 30;

/**
 * `ledger`     — the full record: everything, reviewed or not, income, expense
 *                or transfer, including hidden and uncategorized rows.
 * `insights`   — only rows eligible for aggregation: excludes transactions
 *                flagged `excludedFromInsights`, transfers, and categories
 *                flagged `hideFromInsights`. Callers usually also pass
 *                `reviewState: "reviewed"`.
 */
export const transactionScopeSchema = z.enum(["ledger", "insights"]);

export const transactionReviewStateSchema = z.enum([
  "all",
  "reviewed",
  "unreviewed",
]);

/** Which side of the ledger to return. Derived from `flow`, else the category. */
export const transactionSideSchema = z.enum(["all", "income", "expense"]);

export const transactionSortSchema = z.enum(["date", "amount"]);

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format");

/**
 * The filter half of a transaction view. This is the single contract every
 * surface (ledger, canvas panels, reports) speaks; `buildTransactionWhere`
 * turns it into SQL.
 */
export const transactionViewFilterSchema = z.object({
  scope: transactionScopeSchema.default("ledger"),
  range: z
    .object({ from: isoDate.optional(), to: isoDate.optional() })
    .optional(),
  categories: z.array(z.string()).optional(),
  merchants: z.array(z.string()).optional(),
  ruleId: z.string().trim().min(1).optional(),
  transactionId: z.string().trim().min(1).optional(),
  text: z.string().optional(),
  reviewState: transactionReviewStateSchema.default("all"),
  withoutMerchant: z.boolean().optional(),
  side: transactionSideSchema.default("all"),
  amount: z
    .object({
      min: z.number().int().optional(),
      max: z.number().int().optional(),
    })
    .optional(),
});

export type TransactionViewFilter = z.infer<typeof transactionViewFilterSchema>;

/** A filter plus pagination and ordering. */
export const transactionViewSchema = transactionViewFilterSchema.extend({
  sort: transactionSortSchema.default("date"),
  page: z.number().min(1).default(1),
  pageSize: z.number().min(1).max(100).default(50),
});

export type TransactionView = z.infer<typeof transactionViewSchema>;

/**
 * The single definition of "which side of the ledger is this row". Returns a
 * fresh SQL chunk each call. `flow` wins when set; otherwise the row's category
 * decides; otherwise it falls back to `'expense'`. A `flow` of `'transfer'`
 * yields `'transfer'`, which is neither income nor expense.
 *
 * The category table is referenced with literal (quoted) identifiers rather
 * than the Drizzle `category` object. Inside the relational query builder the
 * `transaction` table is aliased, and embedding the `category` object made
 * Drizzle resolve its columns against that alias (e.g.
 * `"transaction"."treat_as_income"`), producing invalid SQL. Raw identifiers
 * resolve correctly in both the relational and the select builders, while the
 * `transaction` reference stays interpolated so it follows the active alias.
 *
 * Because `flow` and the fallback are honoured here, the ledger's `side` filter
 * and the canvas aggregates derive income/expense identically.
 */
export function effectiveSideExpression(joinedIncomeFlag?: SQLWrapper): SQL {
  const categorySide = (flag: SQLWrapper) =>
    sql`CASE WHEN ${flag} THEN 'income' ELSE 'expense' END`;

  if (joinedIncomeFlag) {
    return sql`COALESCE(${transaction.flow}, ${categorySide(joinedIncomeFlag)})`;
  }

  return sql`COALESCE(
    ${transaction.flow},
    (
      SELECT ${categorySide(sql`"c"."treat_as_income"`)}
      FROM "categories" AS "c"
      WHERE "c"."id" = ${transaction.categoryId}
    ),
    'expense'
  )`;
}

const notHiddenFromInsightsSql = () => sql`NOT EXISTS (
  SELECT 1 FROM "categories" AS "c"
  WHERE "c"."id" = ${transaction.categoryId}
    AND "c"."hide_from_insights" = true
)`;

/**
 * SQL aggregate selection for a filtered transaction summary. It must be used
 * with `buildTransactionWhere` so the summary is computed over the whole
 * filtered set rather than a page.
 *
 * Side semantics match `effectiveSideExpression`:
 * - income is the signed sum of income-side rows (income reversals reduce it);
 * - expenses is the positive outflow magnitude of expense-side rows, so a
 *   refund on an expense-side row reduces expenses;
 * - transfers are neither income nor expenses and are excluded from net, while
 *   remaining counted in totalCount/totalAmount for existing consumers.
 */
export function buildTransactionSummarySelection(
  joinedIncomeFlag?: SQLWrapper,
) {
  const side = effectiveSideExpression(joinedIncomeFlag);
  return {
    totalCount: sql<number>`count(*)::int`,
    totalAmount: sql<number>`COALESCE(SUM(${transaction.amount}), 0)::bigint`,
    incomeAmount: sql<number>`COALESCE(SUM(${transaction.amount}) FILTER (WHERE ${side} = 'income'), 0)::bigint`,
    expenseAmount: sql<number>`COALESCE(-(SUM(${transaction.amount}) FILTER (WHERE ${side} = 'expense')), 0)::bigint`,
    minDate: sql<string | null>`MIN(${transaction.date})::text`,
    maxDate: sql<string | null>`MAX(${transaction.date})::text`,
  };
}

/**
 * Builds the WHERE clause for a transaction view. Pass the category columns
 * when the query already joins them; relational queries can omit the join.
 */
export function buildTransactionWhere(
  userId: string,
  filter: TransactionViewFilter,
  joinedCategory?: Pick<typeof category, "treatAsIncome" | "hideFromInsights">,
): SQL {
  const conditions: SQL[] = [eq(transaction.userId, userId)];

  const maxDate = new Date();
  maxDate.setDate(maxDate.getDate() + MAX_FUTURE_TRANSACTION_DAYS);
  conditions.push(lte(transaction.date, maxDate.toISOString().split("T")[0]));

  if (filter.range?.from) {
    conditions.push(gte(transaction.date, filter.range.from));
  }
  if (filter.range?.to) {
    conditions.push(lte(transaction.date, filter.range.to));
  }

  if (filter.categories && filter.categories.length > 0) {
    conditions.push(inArray(transaction.categoryId, filter.categories));
  }

  if (filter.merchants && filter.merchants.length > 0) {
    conditions.push(inArray(transaction.merchantId, filter.merchants));
  }

  if (filter.transactionId) {
    conditions.push(eq(transaction.id, filter.transactionId));
  }

  if (filter.reviewState === "reviewed") {
    conditions.push(eq(transaction.reviewed, true));
  }
  if (filter.reviewState === "unreviewed") {
    conditions.push(eq(transaction.reviewed, false));
  }

  if (filter.withoutMerchant) {
    conditions.push(
      or(isNull(transaction.merchantId), eq(transaction.merchantId, "")) as SQL,
    );
  }

  if (filter.text) {
    conditions.push(
      or(
        ilike(transaction.transactionDetails, `%${filter.text}%`),
        ilike(transaction.notes, `%${filter.text}%`),
        ilike(transaction.id, `%${filter.text}%`),
      ) as SQL,
    );
  }

  if (filter.amount?.min !== undefined) {
    conditions.push(gte(transaction.amount, filter.amount.min));
  }
  if (filter.amount?.max !== undefined) {
    conditions.push(lte(transaction.amount, filter.amount.max));
  }

  if (filter.side && filter.side !== "all") {
    conditions.push(
      sql`${effectiveSideExpression(joinedCategory?.treatAsIncome)} = ${filter.side}`,
    );
  }

  if (filter.scope === "insights") {
    conditions.push(eq(transaction.excludedFromInsights, false));
    conditions.push(
      sql`(${transaction.flow} IS NULL OR ${transaction.flow} <> 'transfer')`,
    );
    conditions.push(
      joinedCategory
        ? sql`${joinedCategory.hideFromInsights} IS NOT TRUE`
        : notHiddenFromInsightsSql(),
    );
  }

  return and(...conditions) as SQL;
}

/** Ordering for a transaction view. Amount sorting puts largest outflow first. */
export function buildTransactionOrderBy(sort: TransactionView["sort"]): SQL[] {
  return sort === "amount"
    ? [sql`${transaction.amount} ASC`, desc(transaction.date)]
    : [desc(transaction.date), desc(transaction.amount)];
}
