import {
  endOfMonth,
  format,
  getDaysInMonth,
  parseISO,
  startOfMonth,
  subMonths,
} from "date-fns";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  lte,
  or,
  sql,
  sum,
} from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { category, merchant, recurringRule, transaction } from "@/db/schema";
import {
  committedMatchRange,
  computeCommittedRecurring,
} from "@/lib/recurring";
import {
  buildTransactionWhere,
  effectiveSideExpression,
  type TransactionViewFilter,
  transactionViewFilterSchema,
} from "@/lib/transaction-view";
import { protectedProcedure } from "../lib/orpc";
import { measurePhase } from "../lib/request-timings";
import {
  formatCalendarDate,
  inclusiveCalendarDays,
  monthKeyOf,
  parseCalendarDate,
  previousCalendarRange,
} from "@/lib/calendar-date";

const dateRangeSchema = z.object({
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format")
    .optional(),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format")
    .optional(),
});

const categoryDataSchema = dateRangeSchema.extend({
  income: z.boolean().optional(),
});

type StatsDateRange = { from?: string; to?: string };

const joinedSide = effectiveSideExpression(category.treatAsIncome);

/**
 * The dashboard's historical scope: reviewed transactions that count toward
 * insights, split by the shared effective-side expression (`flow`, else the
 * category). Every panel procedure and the consolidated canvas share this shape
 * so a panel is just a view of one filter.
 */
function toInsightsFilter(dateRange: StatsDateRange): TransactionViewFilter {
  return {
    scope: "insights",
    reviewState: "reviewed",
    side: "all",
    range: { from: dateRange.from, to: dateRange.to },
  };
}

/**
 * Canvas default: insights scope, reviewed only. The schema's own defaults
 * (`ledger`/`all`) are pinned here so an omitted or empty input reproduces the
 * classic dashboard, while the remaining filter fields are passed through.
 */
function toCanvasFilter(input?: TransactionViewFilter): TransactionViewFilter {
  return {
    ...input,
    scope: "insights",
    reviewState: "reviewed",
    side: input?.side ?? "all",
  };
}

/** Returns same-month day range (1–31) or null if range spans months or is invalid. */
function getSameMonthDayWindow(
  from: string,
  to: string,
): { fromDay: number; toDay: number } | null {
  const [fromY, fromM, fromD] = from.split("-").map(Number);
  const [toY, toM, toD] = to.split("-").map(Number);
  if (fromY !== toY || fromM !== toM || fromD > toD) return null;
  return { fromDay: fromD, toDay: toD };
}

/** Month-end expense forecast derived from the month-to-date snapshot. */
export interface MonthProjection {
  /** Projected full-month expenses, in cents. */
  projectedExpense: number;
  /** Actual month-to-date expenses, in cents. */
  actualExpense: number;
  /** projectedExpense - actualExpense, in cents. */
  projectedRemaining: number;
  /** Average daily expense for the elapsed part of the month, in cents. */
  dailyPace: number;
  /** Average monthly expenses over completed months, in cents. */
  avgMonthlyExpense: number;
  /** Number of completed months contributing to avgMonthlyExpense. */
  benchmarkMonths: number;
  /** Days of the month elapsed so far, inclusive. */
  daysElapsed: number;
  /** Total days in the month. */
  daysInMonth: number;
  /** Days still to come after today. */
  daysRemaining: number;
  /**
   * Known recurring expenses still due this month, in cents. Used as a floor
   * against the generalized pace so commitments are not counted twice.
   */
  committedRemaining?: number;
  /** How many recurring occurrences make up `committedRemaining`. */
  committedCount?: number;
}

export interface MonthProjectionInput {
  dateRange: StatsDateRange;
  /** Actual expenses recorded in the selected month-to-date range. */
  actualExpense: number;
  /** Average monthly expenses across completed months only. */
  avgMonthlyExpense: number;
  benchmarkMonths?: number;
  committedRemaining?: number;
  committedCount?: number;
  today?: Date;
}

/**
 * Extends the month-to-date snapshot into a forecast: the daily expense pace
 * carried over the remaining days, floored by known recurring commitments so
 * those are not added on top of a pace that already expects spending.
 * Only meaningful for the dashboard's default range — the current calendar
 * month up to today — so every other shape returns null.
 */
export function computeMonthProjection({
  dateRange,
  actualExpense,
  avgMonthlyExpense,
  benchmarkMonths = 0,
  committedRemaining = 0,
  committedCount = 0,
  today = new Date(),
}: MonthProjectionInput): MonthProjection | null {
  if (!dateRange.from || !dateRange.to) return null;
  if (dateRange.from !== formatCalendarDate(startOfMonth(today))) return null;
  if (dateRange.to !== formatCalendarDate(today)) return null;

  const daysInMonth = getDaysInMonth(today);
  const daysElapsed = today.getDate();
  const daysRemaining = Math.max(0, daysInMonth - daysElapsed);
  const paceRemaining = Math.round(
    (actualExpense / daysElapsed) * daysRemaining,
  );
  const committedFloor = Math.max(0, Math.round(committedRemaining));
  const remainingProjection = Math.max(paceRemaining, committedFloor);
  const projectedExpense = Math.round(actualExpense) + remainingProjection;

  // Nothing spent yet and no history either: there is no story to tell.
  if (projectedExpense === 0 && avgMonthlyExpense === 0) return null;

  return {
    projectedExpense,
    actualExpense: Math.round(actualExpense),
    projectedRemaining: remainingProjection,
    dailyPace: Math.round(actualExpense / daysElapsed),
    avgMonthlyExpense: Math.round(avgMonthlyExpense),
    benchmarkMonths,
    daysElapsed,
    daysInMonth,
    daysRemaining,
    ...(committedFloor > 0
      ? { committedRemaining: committedFloor, committedCount }
      : {}),
  };
}

/** Average income/expense/transaction count for day-fromDay-to-day-toDay across completed months. */
async function getWindowAverages(
  userId: string,
  fromDay: number,
  toDay: number,
  options: { excludeMonth?: string; today?: Date } = {},
): Promise<{
  avgIncome: number;
  avgExpense: number;
  avgTxCount: number;
} | null> {
  const today = options.today ?? new Date();
  const dayGte = sql`EXTRACT(DAY FROM ${transaction.date}) >= ${fromDay}`;
  const dayLte = sql`EXTRACT(DAY FROM ${transaction.date}) <= ${toDay}`;
  const baseWhere = and(
    eq(transaction.userId, userId),
    eq(transaction.reviewed, true),
    eq(transaction.excludedFromInsights, false),
    sql`(${transaction.flow} IS NULL OR ${transaction.flow} <> 'transfer')`,
    lte(transaction.date, formatCalendarDate(today)),
    dayGte,
    dayLte,
    ...(options.excludeMonth
      ? [
          sql`TO_CHAR(${transaction.date}, 'YYYY-MM') <> ${options.excludeMonth}`,
        ]
      : []),
  );

  const sideRows = await db
    .select({
      incomeAmount: sql<string>`COALESCE(SUM(${transaction.amount}) FILTER (WHERE ${joinedSide} = 'income'), 0)`,
      expenseAmount: sql<string>`COALESCE(SUM(${transaction.amount}) FILTER (WHERE ${joinedSide} = 'expense'), 0)`,
      incomeCount: sql<number>`COUNT(*) FILTER (WHERE ${joinedSide} = 'income')`,
      expenseCount: sql<number>`COUNT(*) FILTER (WHERE ${joinedSide} = 'expense')`,
      transactionCount: count(),
    })
    .from(transaction)
    .innerJoin(category, eq(transaction.categoryId, category.id))
    .where(and(baseWhere, eq(category.hideFromInsights, false)))
    .groupBy(
      sql`EXTRACT(YEAR FROM ${transaction.date})`,
      sql`EXTRACT(MONTH FROM ${transaction.date})`,
    );

  // Months that contain at least one transaction for each side.
  const incomeMonths = sideRows.filter((r) => Number(r.incomeCount) > 0);
  const expenseMonths = sideRows.filter((r) => Number(r.expenseCount) > 0);

  if (sideRows.length === 0) {
    return null;
  }

  const sumIncome = incomeMonths.reduce(
    (a, r) => a + Math.abs(Number(r.incomeAmount ?? 0)),
    0,
  );
  const sumExpense = expenseMonths.reduce(
    (a, r) => a + Math.abs(Number(r.expenseAmount ?? 0)),
    0,
  );

  return {
    avgIncome: incomeMonths.length > 0 ? sumIncome / incomeMonths.length : 0,
    avgExpense:
      expenseMonths.length > 0 ? sumExpense / expenseMonths.length : 0,
    avgTxCount: Math.round(
      sideRows.reduce((total, row) => total + row.transactionCount, 0) /
        sideRows.length,
    ),
  };
}

async function computeStats(
  userId: string,
  filter: TransactionViewFilter,
  today = new Date(),
): Promise<{
  stats: {
    totalTransactions: number;
    totalExpenses: number;
    totalIncome: number;
    avgIncomeTransactionsPerMonth: number;
    avgExpenseTransactionsPerMonth: number;
    avgIncomeAmountPerMonth: number;
    avgExpenseAmountPerMonth: number;
    completedExpenseMonths: number;
    periodLengthInDays: number;
    avgDailyExpense: number;
    avgExpensePerTransaction: number;
    avgIncomeForWindow: number | null;
    avgExpenseForWindow: number | null;
    avgTransactionCountForWindow: number | null;
    monthProjection: MonthProjection | null;
  };
}> {
  const dateRange = filter.range ?? {};
  const viewWhere = buildTransactionWhere(userId, filter);
  const currentMonth = monthKeyOf(today);

  // One grouped query over all time feeds every monthly average; one ranged
  // aggregate feeds every period total; plus a plain count. Conditional
  // FILTER aggregates replace nine near-identical scans.
  //
  // The count query uses the same insights/reviewed where clause as the
  // aggregates, and the period aggregate keeps its INNER JOIN on category so
  // uncategorized rows never enter the money totals.
  const [transactionCount, periodAgg, monthRows] = await Promise.all([
    db.select({ count: count() }).from(transaction).where(viewWhere),
    db
      .select({
        incomeAmount: sql<string>`COALESCE(SUM(${transaction.amount}) FILTER (WHERE ${joinedSide} = 'income'), 0)`,
        expenseAmount: sql<string>`COALESCE(SUM(${transaction.amount}) FILTER (WHERE ${joinedSide} = 'expense'), 0)`,
        incomeCount: sql<number>`COUNT(*) FILTER (WHERE ${joinedSide} = 'income')`,
        expenseCount: sql<number>`COUNT(*) FILTER (WHERE ${joinedSide} = 'expense')`,
      })
      .from(transaction)
      .innerJoin(category, eq(transaction.categoryId, category.id))
      .where(
        and(
          buildTransactionWhere(userId, filter, category),
          eq(category.hideFromInsights, false),
        ),
      ),
    db
      .select({
        month: sql<string>`TO_CHAR(${transaction.date}, 'YYYY-MM')`,
        incomeAmount: sql<string>`COALESCE(SUM(${transaction.amount}) FILTER (WHERE ${joinedSide} = 'income'), 0)`,
        expenseAmount: sql<string>`COALESCE(SUM(${transaction.amount}) FILTER (WHERE ${joinedSide} = 'expense'), 0)`,
        incomeCount: sql<number>`COUNT(*) FILTER (WHERE ${joinedSide} = 'income')`,
        expenseCount: sql<number>`COUNT(*) FILTER (WHERE ${joinedSide} = 'expense')`,
      })
      .from(transaction)
      .innerJoin(category, eq(transaction.categoryId, category.id))
      .where(
        and(
          // Monthly averages intentionally span all time, so the range is
          // dropped while every other filter still applies.
          buildTransactionWhere(
            userId,
            { ...filter, range: undefined },
            category,
          ),
          eq(category.hideFromInsights, false),
        ),
      )
      .groupBy(
        sql`TO_CHAR(${transaction.date}, 'YYYY-MM')`,
        sql`EXTRACT(YEAR FROM ${transaction.date})`,
        sql`EXTRACT(MONTH FROM ${transaction.date})`,
      ),
  ]);

  const incomeAmount = Number(periodAgg[0]?.incomeAmount ?? 0);
  const expenseAmount = Number(periodAgg[0]?.expenseAmount ?? 0);
  const expenseTxCount = Number(periodAgg[0]?.expenseCount ?? 0);

  // Monthly averages use completed months only; the current month is partial
  // and would otherwise understate the typical month (and the forecast
  // benchmark).
  const completedMonths = monthRows.filter((r) => r.month < currentMonth);
  const incomeMonths = completedMonths.filter((r) => Number(r.incomeCount) > 0);
  const expenseMonths = completedMonths.filter(
    (r) => Number(r.expenseCount) > 0,
  );

  let avgIncomeAmountPerMonth = 0;
  if (incomeMonths.length > 0) {
    avgIncomeAmountPerMonth =
      incomeMonths.reduce(
        (acc, r) => acc + Math.abs(Number(r.incomeAmount ?? 0)),
        0,
      ) / incomeMonths.length;
  }

  let avgExpenseAmountPerMonth = 0;
  if (expenseMonths.length > 0) {
    avgExpenseAmountPerMonth =
      expenseMonths.reduce(
        (acc, r) => acc + Math.abs(Number(r.expenseAmount ?? 0)),
        0,
      ) / expenseMonths.length;
  }

  let avgIncomeTransactions = 0;
  if (incomeMonths.length > 0) {
    avgIncomeTransactions = Math.round(
      incomeMonths.reduce((acc, r) => acc + Number(r.incomeCount), 0) /
        incomeMonths.length,
    );
  }

  let avgExpenseTransactions = 0;
  if (expenseMonths.length > 0) {
    avgExpenseTransactions = Math.round(
      expenseMonths.reduce((acc, r) => acc + Number(r.expenseCount), 0) /
        expenseMonths.length,
    );
  }

  let periodLengthInDays = 30;
  if (dateRange.from && dateRange.to) {
    periodLengthInDays = inclusiveCalendarDays(dateRange.from, dateRange.to);
  }

  let avgIncomeForWindow: number | null = null;
  let avgExpenseForWindow: number | null = null;
  let avgTransactionCountForWindow: number | null = null;
  if (dateRange.from && dateRange.to) {
    const window = getSameMonthDayWindow(dateRange.from, dateRange.to);
    if (window) {
      const selectedMonth = monthKeyOf(parseCalendarDate(dateRange.from));
      const windowAvgs = await getWindowAverages(
        userId,
        window.fromDay,
        window.toDay,
        { excludeMonth: selectedMonth, today },
      );
      if (windowAvgs) {
        avgIncomeForWindow = Math.round(windowAvgs.avgIncome);
        avgExpenseForWindow = Math.round(windowAvgs.avgExpense);
        avgTransactionCountForWindow = windowAvgs.avgTxCount;
      }
    }
  }

  const expenseSum = Math.abs(expenseAmount);
  const avgDailyExpense =
    periodLengthInDays > 0 ? Math.round(expenseSum / periodLengthInDays) : 0;
  const avgExpensePerTransaction =
    expenseTxCount > 0 ? Math.round(expenseSum / expenseTxCount) : 0;

  // The pace forecast only exists for the current month-to-date range; every
  // other shape (custom range, past month, open-ended) yields null.
  let monthProjection = computeMonthProjection({
    dateRange,
    actualExpense: expenseSum,
    avgMonthlyExpense: avgExpenseAmountPerMonth,
    benchmarkMonths: expenseMonths.length,
    today,
  });

  // When the pace forecast is live, known recurring rules sharpen it: bills
  // still due this month are commitments, used as a floor so they are not
  // added on top of a pace that already expects spending. Occurrences already
  // covered by a recorded transaction in the actuals are excluded.
  if (monthProjection) {
    const activeRules = await db
      .select({
        id: recurringRule.id,
        unit: recurringRule.unit,
        interval: recurringRule.interval,
        anchorDate: recurringRule.anchorDate,
        dayOfMonth: recurringRule.dayOfMonth,
        endDate: recurringRule.endDate,
        amount: recurringRule.amount,
        isAmountEstimated: recurringRule.isAmountEstimated,
        isActive: recurringRule.isActive,
        merchantId: recurringRule.merchantId,
        categoryId: recurringRule.categoryId,
      })
      .from(recurringRule)
      .where(
        and(eq(recurringRule.userId, userId), eq(recurringRule.isActive, true)),
      );
    const merchantIds = [
      ...new Set(
        activeRules
          .map((rule) => rule.merchantId)
          .filter((id): id is string => id != null),
      ),
    ];
    const categoryIds = [
      ...new Set(
        activeRules
          .map((rule) => rule.categoryId)
          .filter((id): id is string => id != null),
      ),
    ];
    const identityConditions = [
      ...(merchantIds.length > 0
        ? [inArray(transaction.merchantId, merchantIds)]
        : []),
      ...(categoryIds.length > 0
        ? [inArray(transaction.categoryId, categoryIds)]
        : []),
    ];
    const matchRange = committedMatchRange(today);
    const recordedMatches =
      identityConditions.length > 0
        ? await db
            .select({
              id: transaction.id,
              merchantId: transaction.merchantId,
              categoryId: transaction.categoryId,
              amount: transaction.amount,
              date: transaction.date,
            })
            .from(transaction)
            .where(
              and(
                eq(transaction.userId, userId),
                or(...identityConditions),
                gte(transaction.date, matchRange.from),
                lte(transaction.date, matchRange.to),
              ),
            )
        : [];
    const { committedRemaining, occurrenceCount } = computeCommittedRecurring(
      activeRules,
      today,
      recordedMatches,
    );
    if (committedRemaining > 0) {
      monthProjection = computeMonthProjection({
        dateRange,
        actualExpense: expenseSum,
        avgMonthlyExpense: avgExpenseAmountPerMonth,
        benchmarkMonths: expenseMonths.length,
        committedRemaining,
        committedCount: occurrenceCount,
        today,
      });
    }
  }

  return {
    stats: {
      totalTransactions: transactionCount[0]?.count ?? 0,
      totalExpenses: expenseAmount,
      totalIncome: incomeAmount,
      avgIncomeTransactionsPerMonth: avgIncomeTransactions,
      avgExpenseTransactionsPerMonth: avgExpenseTransactions,
      avgIncomeAmountPerMonth,
      avgExpenseAmountPerMonth,
      completedExpenseMonths: expenseMonths.length,
      periodLengthInDays,
      avgDailyExpense,
      avgExpensePerTransaction,
      avgIncomeForWindow,
      avgExpenseForWindow,
      avgTransactionCountForWindow,
      monthProjection,
    },
  };
}

async function computeCategoryData(
  userId: string,
  filter: TransactionViewFilter,
  income: boolean,
) {
  const treatAsIncome = income;
  const viewWhere = buildTransactionWhere(
    userId,
    { ...filter, side: "all" },
    category,
  );

  const result = await db
    .select({
      amount: sum(transaction.amount),
      transactionCount: count(),
      category: {
        id: category.id,
        name: category.name,
        icon: category.icon,
        parentCategoryId: category.parentCategoryId,
      },
    })
    .from(transaction)
    .innerJoin(category, eq(transaction.categoryId, category.id))
    .where(
      and(
        viewWhere,
        eq(category.hideFromInsights, false),
        sql`${joinedSide} = ${treatAsIncome ? "income" : "expense"}`,
      ),
    )
    .groupBy(
      category.id,
      category.name,
      category.icon,
      category.parentCategoryId,
    )
    .orderBy(desc(sum(transaction.amount)));

  const parentCategoryIds = result
    .map((item) => item.category.parentCategoryId)
    .filter(Boolean) as string[];

  const parentCategories =
    parentCategoryIds.length > 0
      ? await db
          .select({
            id: category.id,
            name: category.name,
            icon: category.icon,
            userId: category.userId,
            parentCategoryId: category.parentCategoryId,
            treatAsIncome: category.treatAsIncome,
            hideFromInsights: category.hideFromInsights,
            createdAt: category.createdAt,
            updatedAt: category.updatedAt,
          })
          .from(category)
          .where(
            and(
              eq(category.userId, userId),
              inArray(category.id, parentCategoryIds),
            ),
          )
      : [];

  const parentCategoryMap = new Map(
    parentCategories.map((parent) => [parent.id, parent]),
  );

  return result
    .map((item) => ({
      amount: treatAsIncome
        ? Number(item.amount ?? 0)
        : -Number(item.amount ?? 0),
      count: Number(item.transactionCount ?? 0),
      category: {
        id: item.category.id,
        name: item.category.name,
        icon: item.category.icon,
        userId,
        parentCategoryId: item.category.parentCategoryId,
        treatAsIncome,
        hideFromInsights: false,
        createdAt: new Date(),
        updatedAt: new Date(),
        parentCategory: item.category.parentCategoryId
          ? (parentCategoryMap.get(item.category.parentCategoryId) ?? null)
          : null,
      },
    }))
    .filter((item) => item.amount > 0);
}

async function computeMerchantStats(
  userId: string,
  filter: TransactionViewFilter,
) {
  return await db
    .select({
      merchantId: merchant.id,
      merchantName: merchant.name,
      totalAmount: sum(transaction.amount),
      count: count(),
    })
    .from(transaction)
    .innerJoin(merchant, eq(transaction.merchantId, merchant.id))
    .innerJoin(category, eq(transaction.categoryId, category.id))
    .where(
      and(
        buildTransactionWhere(userId, { ...filter, side: "all" }, category),
        eq(category.hideFromInsights, false),
        sql`${joinedSide} = 'expense'`,
      ),
    )
    .groupBy(merchant.id, merchant.name)
    .having(sql`SUM(${transaction.amount}) < 0`)
    .orderBy(asc(sum(transaction.amount)))
    .limit(5);
}

async function computeTransactionStats(
  userId: string,
  filter: TransactionViewFilter,
) {
  // Unlike the category aggregates this deliberately keeps uncategorized rows
  // (via the LEFT JOIN + `isNull(category.id)`), treating them as expenses.
  return await db
    .select({
      id: transaction.id,
      amount: transaction.amount,
      date: transaction.date,
      transactionDetails: transaction.transactionDetails,
      notes: transaction.notes,
      merchantName: merchant.name,
      categoryName: category.name,
      splitGroupId: transaction.splitGroupId,
    })
    .from(transaction)
    .leftJoin(merchant, eq(transaction.merchantId, merchant.id))
    .leftJoin(category, eq(transaction.categoryId, category.id))
    .where(
      and(
        buildTransactionWhere(userId, { ...filter, side: "all" }, category),
        and(
          sql`${joinedSide} = 'expense'`,
          or(isNull(category.id), eq(category.hideFromInsights, false)),
        ),
      ),
    )
    .orderBy(sql`${transaction.amount} ASC`)
    .limit(5);
}

async function computeSankeyData(
  userId: string,
  filter: TransactionViewFilter,
) {
  const viewWhere = buildTransactionWhere(
    userId,
    { ...filter, side: "all" },
    category,
  );

  // Get total income
  const incomeResult = await db
    .select({ amount: sum(transaction.amount) })
    .from(transaction)
    .innerJoin(category, eq(transaction.categoryId, category.id))
    .where(
      and(
        viewWhere,
        sql`${joinedSide} = 'income'`,
        eq(category.hideFromInsights, false),
      ),
    );

  const totalIncome = Math.abs(Number(incomeResult[0]?.amount ?? 0));

  // Get expenses by category
  const expenseResult = await db
    .select({
      amount: sum(transaction.amount),
      category: {
        id: category.id,
        name: category.name,
        icon: category.icon,
        parentCategoryId: category.parentCategoryId,
      },
    })
    .from(transaction)
    .innerJoin(category, eq(transaction.categoryId, category.id))
    .where(
      and(
        viewWhere,
        sql`${joinedSide} = 'expense'`,
        eq(category.hideFromInsights, false),
      ),
    )
    .groupBy(
      category.id,
      category.name,
      category.icon,
      category.parentCategoryId,
    );

  // Fetch parent categories for categories that have them
  const parentCategoryIds = expenseResult
    .map((item) => item.category.parentCategoryId)
    .filter(Boolean) as string[];

  const parentCategories =
    parentCategoryIds.length > 0
      ? await db
          .select({
            id: category.id,
            name: category.name,
            icon: category.icon,
            userId: category.userId,
            parentCategoryId: category.parentCategoryId,
            treatAsIncome: category.treatAsIncome,
            hideFromInsights: category.hideFromInsights,
            createdAt: category.createdAt,
            updatedAt: category.updatedAt,
          })
          .from(category)
          .where(
            and(
              eq(category.userId, userId),
              inArray(category.id, parentCategoryIds),
            ),
          )
      : [];

  const parentCategoryMap = new Map(
    parentCategories.map((parent) => [parent.id, parent]),
  );

  // Transform expense data with parent category info
  const expensesByCategory = expenseResult
    .map((item) => ({
      amount: -Number(item.amount ?? 0),
      category: {
        ...item.category,
        userId,
        treatAsIncome: false,
        hideFromInsights: false,
        createdAt: new Date(),
        updatedAt: new Date(),
        parentCategory: item.category.parentCategoryId
          ? (parentCategoryMap.get(item.category.parentCategoryId) ?? null)
          : null,
      },
    }))
    .filter((item) => item.amount > 0);

  // Calculate total expenses
  const totalExpenses = expensesByCategory.reduce(
    (sum, item) => sum + item.amount,
    0,
  );

  // Calculate net cash flow (income - expenses), preserving shortfalls.
  const savedAmount = totalIncome - totalExpenses;

  return {
    totalIncome,
    totalExpenses,
    savedAmount,
    expensesByCategory,
  };
}

async function computePeriodComparison(
  userId: string,
  filter: TransactionViewFilter,
) {
  const dateRange = filter.range ?? {};

  if (!dateRange.from || !dateRange.to) {
    return {
      hasPrevious: false,
      previousRange: null,
      totals: null,
      categories: [] as { categoryId: string; amount: number }[],
      merchants: [] as { merchantId: string; totalAmount: number }[],
    };
  }

  const { from: prevFrom, to: prevTo } = previousCalendarRange(
    dateRange.from,
    dateRange.to,
  );

  const prevWhere = buildTransactionWhere(userId, {
    ...filter,
    side: "all",
    range: { from: prevFrom, to: prevTo },
  });

  const joinedPrevWhere = buildTransactionWhere(
    userId,
    { ...filter, side: "all", range: { from: prevFrom, to: prevTo } },
    category,
  );

  const [totals, txCount, categories, merchants] = await Promise.all([
    db
      .select({
        income: sql<string>`SUM(${transaction.amount}) FILTER (WHERE ${joinedSide} = 'income')`,
        expenses: sql<string>`SUM(${transaction.amount}) FILTER (WHERE ${joinedSide} = 'expense')`,
      })
      .from(transaction)
      .innerJoin(category, eq(transaction.categoryId, category.id))
      .where(and(joinedPrevWhere, eq(category.hideFromInsights, false))),
    db.select({ count: count() }).from(transaction).where(prevWhere),
    db
      .select({
        categoryId: category.id,
        amount: sum(transaction.amount),
      })
      .from(transaction)
      .innerJoin(category, eq(transaction.categoryId, category.id))
      .where(
        and(
          joinedPrevWhere,
          sql`${joinedSide} = 'expense'`,
          eq(category.hideFromInsights, false),
        ),
      )
      .groupBy(category.id),
    db
      .select({
        merchantId: merchant.id,
        totalAmount: sum(transaction.amount),
      })
      .from(transaction)
      .innerJoin(merchant, eq(transaction.merchantId, merchant.id))
      .innerJoin(category, eq(transaction.categoryId, category.id))
      .where(
        and(
          joinedPrevWhere,
          eq(category.hideFromInsights, false),
          sql`${joinedSide} = 'expense'`,
        ),
      )
      .groupBy(merchant.id),
  ]);

  return {
    hasPrevious: true,
    previousRange: { from: prevFrom, to: prevTo },
    totals: {
      totalIncome: Math.abs(Number(totals[0]?.income ?? 0)),
      totalExpenses: Math.abs(Number(totals[0]?.expenses ?? 0)),
      totalTransactions: Number(txCount[0]?.count ?? 0),
    },
    categories: categories.map((row) => ({
      categoryId: row.categoryId,
      amount: Math.abs(Number(row.amount ?? 0)),
    })),
    merchants: merchants.map((row) => ({
      merchantId: row.merchantId,
      totalAmount: Math.abs(Number(row.totalAmount ?? 0)),
    })),
  };
}

/** One calendar month of the income-vs-expenses trend. */
export interface MonthlyTrendMonth {
  /** Calendar month key, e.g. "2026-12". */
  month: string;
  /** Short axis label, e.g. "Dec". */
  label: string;
  /** Income total for the month in cents, absolute. */
  income: number;
  /** Expense total for the month in cents, absolute. */
  expenses: number;
  /** False when the month has no reviewed insights transactions at all. */
  hasData: boolean;
  /** Whether the month had at least one income-side transaction. */
  hasIncomeData: boolean;
  /** Whether the month had at least one expense-side transaction. */
  hasExpenseData: boolean;
  /** True for the current month, which is only partially elapsed. */
  isPartial: boolean;
}

/**
 * Normalizes grouped month rows into a continuous window ending at the
 * current month: every month appears exactly once, months without
 * transactions stay flagged `hasData: false` instead of pretending to be
 * genuine zero-spend months, and the current month is flagged partial.
 */
export function buildMonthlyTrendRows(
  rawRows: {
    month: string;
    income: string | number;
    expenses: string | number;
    incomeCount?: string | number;
    expenseCount?: string | number;
  }[],
  months: number,
  today = new Date(),
): MonthlyTrendMonth[] {
  const byMonth = new Map(rawRows.map((row) => [row.month, row]));
  const currentMonth = format(startOfMonth(today), "yyyy-MM");

  const window: MonthlyTrendMonth[] = [];
  for (let offset = months - 1; offset >= 0; offset--) {
    const monthDate = subMonths(startOfMonth(today), offset);
    const month = format(monthDate, "yyyy-MM");
    const row = byMonth.get(month);
    const hasIncomeData = row
      ? row.incomeCount === undefined
        ? true
        : Number(row.incomeCount) > 0
      : false;
    const hasExpenseData = row
      ? row.expenseCount === undefined
        ? true
        : Number(row.expenseCount) > 0
      : false;
    window.push({
      month,
      label: format(monthDate, "MMM"),
      income: Math.abs(Number(row?.income ?? 0)),
      expenses: Math.abs(Number(row?.expenses ?? 0)),
      hasData: row !== undefined,
      hasIncomeData,
      hasExpenseData,
      isPartial: month === currentMonth,
    });
  }
  return window;
}

async function computeMonthlyTrend(
  userId: string,
  months: number,
  today = new Date(),
) {
  // The window ends today so the current month is month-to-date, matching
  // the dashboard's default range rather than counting future-dated rows.
  const from = format(startOfMonth(subMonths(today, months - 1)), "yyyy-MM-dd");
  const to = formatCalendarDate(today);

  const rows = await db
    .select({
      month: sql<string>`TO_CHAR(${transaction.date}, 'YYYY-MM')`,
      income: sql<string>`COALESCE(SUM(${transaction.amount}) FILTER (WHERE ${joinedSide} = 'income'), 0)`,
      expenses: sql<string>`COALESCE(SUM(${transaction.amount}) FILTER (WHERE ${joinedSide} = 'expense'), 0)`,
      incomeCount: sql<number>`COUNT(*) FILTER (WHERE ${joinedSide} = 'income')`,
      expenseCount: sql<number>`COUNT(*) FILTER (WHERE ${joinedSide} = 'expense')`,
    })
    .from(transaction)
    .innerJoin(category, eq(transaction.categoryId, category.id))
    .where(
      and(
        buildTransactionWhere(
          userId,
          {
            scope: "insights",
            reviewState: "reviewed",
            side: "all",
            range: { from, to },
          },
          category,
        ),
        eq(category.hideFromInsights, false),
      ),
    )
    .groupBy(sql`TO_CHAR(${transaction.date}, 'YYYY-MM')`);

  return { months: buildMonthlyTrendRows(rows, months, today) };
}

const monthlyTrendInputSchema = z.object({
  months: z.number().int().min(1).max(12).optional(),
});

/** Default trend window; the dashboard offers 6 and 12 months. */
const DEFAULT_TREND_MONTHS = 6;

/** One day of expense activity in a spend calendar month. */
export interface SpendCalendarDay {
  /** ISO date, e.g. "2026-12-05". */
  date: string;
  /** Absolute expense total for the day, in cents. */
  amount: number;
  /** Number of expense transactions on the day. */
  count: number;
}

async function computeSpendCalendar(userId: string, month: string) {
  const monthStart = parseISO(`${month}-01`);
  const from = format(monthStart, "yyyy-MM-dd");
  const to = format(endOfMonth(monthStart), "yyyy-MM-dd");

  // Daily spend is about money leaving the account, so uncategorized rows count
  // as expenses here — the same semantics as the largest-transactions panel,
  // and the insights scope still excludes hidden categories and transfers.
  const rows = await db
    .select({
      date: transaction.date,
      amount: sum(transaction.amount),
      count: count(),
    })
    .from(transaction)
    .where(
      buildTransactionWhere(userId, {
        scope: "insights",
        reviewState: "reviewed",
        side: "expense",
        range: { from, to },
      }),
    )
    .groupBy(transaction.date)
    .orderBy(asc(transaction.date));

  const days: SpendCalendarDay[] = rows.map((row) => ({
    date: row.date,
    amount: Math.abs(Number(row.amount ?? 0)),
    count: Number(row.count ?? 0),
  }));

  return { month, days };
}

const spendCalendarInputSchema = z.object({
  month: z
    .string()
    .regex(/^\d{4}-\d{2}$/, "Month must be in YYYY-MM format")
    .optional(),
});

export const dashboardRouter = {
  getMonthlyTrend: protectedProcedure
    .input(monthlyTrendInputSchema.optional())
    .handler(async ({ context, input }) =>
      computeMonthlyTrend(
        context.session.user.id,
        input?.months ?? DEFAULT_TREND_MONTHS,
      ),
    ),
  getSpendCalendar: protectedProcedure
    .input(spendCalendarInputSchema.optional())
    .handler(async ({ context, input }) =>
      computeSpendCalendar(
        context.session.user.id,
        input?.month ?? format(new Date(), "yyyy-MM"),
      ),
    ),
  getMerchantStats: protectedProcedure
    .input(dateRangeSchema.optional())
    .handler(async ({ context, input }) => {
      try {
        return await computeMerchantStats(
          context.session.user.id,
          toInsightsFilter(input || {}),
        );
      } catch (error) {
        console.error("Error fetching merchant stats:", error);
        throw error;
      }
    }),
  getTransactionStats: protectedProcedure
    .input(dateRangeSchema.optional())
    .handler(async ({ context, input }) => {
      try {
        return await computeTransactionStats(
          context.session.user.id,
          toInsightsFilter(input || {}),
        );
      } catch (error) {
        console.error("Error fetching transaction stats:", error);
        throw error;
      }
    }),
  getCategoryData: protectedProcedure
    .input(categoryDataSchema.optional())
    .handler(async ({ context, input }) => {
      return await computeCategoryData(
        context.session.user.id,
        toInsightsFilter(input || {}),
        input?.income ?? false,
      );
    }),
  getSankeyData: protectedProcedure
    .input(dateRangeSchema.optional())
    .handler(async ({ context, input }) => {
      return await computeSankeyData(
        context.session.user.id,
        toInsightsFilter(input || {}),
      );
    }),
  getStatsCounts: protectedProcedure
    .input(dateRangeSchema.optional())
    .handler(async ({ context, input }) => {
      return await computeStats(
        context.session.user.id,
        toInsightsFilter(input || {}),
      );
    }),
  getPeriodComparison: protectedProcedure
    .input(dateRangeSchema.optional())
    .handler(async ({ context, input }) => {
      return await computePeriodComparison(
        context.session.user.id,
        toInsightsFilter(input || {}),
      );
    }),
  getCanvasOverview: protectedProcedure
    .input(transactionViewFilterSchema.optional())
    .handler(async ({ context, input }) => {
      const userId = context.session.user.id;
      const filter = toCanvasFilter(input);

      // Every panel is independent, so compute them concurrently.
      const [
        stats,
        categoryData,
        incomeCategoryData,
        merchantStats,
        transactionStats,
        sankeyData,
        periodComparison,
      ] = await Promise.all([
        measurePhase(context.timings, "stats", () =>
          computeStats(userId, filter),
        ),
        measurePhase(context.timings, "expenseCategories", () =>
          computeCategoryData(userId, filter, false),
        ),
        measurePhase(context.timings, "incomeCategories", () =>
          computeCategoryData(userId, filter, true),
        ),
        measurePhase(context.timings, "merchants", () =>
          computeMerchantStats(userId, filter),
        ),
        measurePhase(context.timings, "transactions", () =>
          computeTransactionStats(userId, filter),
        ),
        measurePhase(context.timings, "sankey", () =>
          computeSankeyData(userId, filter),
        ),
        measurePhase(context.timings, "periodComparison", () =>
          computePeriodComparison(userId, filter),
        ),
      ]);

      return {
        stats,
        categoryData,
        incomeCategoryData,
        merchantStats,
        transactionStats,
        sankeyData,
        periodComparison,
      };
    }),
};
