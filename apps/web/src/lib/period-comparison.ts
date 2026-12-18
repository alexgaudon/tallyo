/**
 * Comparison math for the dashboard's cash-flow KPIs.
 *
 * Every KPI reads against an "expected" baseline for the selected period.
 * Two bases are supported, matching the old period-insights widget:
 *
 * - "average": your typical results for a window of this shape — the
 *   same-day-of-month window average when the range is a same-month span,
 *   otherwise the all-time monthly pace scaled to the period length.
 * - "previous": the immediately preceding period of the same length.
 */

const DAYS_PER_MONTH = 30;

export type ComparisonBasis = "average" | "previous";

/** Period figures normalized to magnitudes, plus the derived net and rate. */
export interface KpiFigures {
  /** Total income, positive. */
  income: number;
  /** Total expenses, positive magnitude. */
  expenses: number;
  /** Income minus expenses, signed. */
  net: number;
  /** Savings rate in percent. */
  savingsRate: number;
}

/**
 * Structural subset of the dashboard stats the comparison reads. Kept local
 * so the helper stays unit-testable without importing the server contract.
 */
export interface KpiStatsInput {
  totalIncome: number;
  /** Signed expense total, negative in the API. */
  totalExpenses: number;
  periodLengthInDays?: number;
  avgIncomeAmountPerMonth: number;
  avgExpenseAmountPerMonth: number;
  avgIncomeForWindow: number | null;
  avgExpenseForWindow: number | null;
}

/** Previous-period totals, as returned by the period comparison. */
export interface PreviousTotals {
  totalIncome: number;
  totalExpenses: number;
}

export interface KpiComparison {
  current: KpiFigures;
  expected: KpiFigures;
}

/** Savings rate as the dashboard has always computed it, clamped at zero. */
export function savingsRateOf(income: number, expenses: number): number {
  if (income === 0) return 0;
  return Math.max(0, Math.round(((income - expenses) / income) * 100));
}

/** Percent change from an expected baseline. A zero baseline saturates. */
export function percentChange(current: number, expected: number): number {
  if (expected === 0) return current > 0 ? 100 : current < 0 ? -100 : 0;
  return Math.round(((current - expected) / Math.abs(expected)) * 100);
}

/**
 * Derives the expected baseline for every KPI. Returns null when there is
 * nothing meaningful to compare against (no history, empty previous period),
 * so the caller can hide the comparison badges instead of showing noise.
 */
export function computeKpiComparison(
  stats: KpiStatsInput,
  previous: PreviousTotals | null | undefined,
  basis: ComparisonBasis,
): KpiComparison | null {
  const income = Math.abs(Number(stats.totalIncome) || 0);
  const expenses = Math.abs(Number(stats.totalExpenses) || 0);
  const periodDays = stats.periodLengthInDays ?? DAYS_PER_MONTH;
  const scale = periodDays / DAYS_PER_MONTH;

  const usePrevious = previous != null && basis === "previous";

  // Window averages win per metric; a missing one falls back to the
  // all-time monthly pace scaled to the period length.
  const expectedIncome = usePrevious
    ? Math.abs(Number(previous.totalIncome) || 0)
    : stats.avgIncomeForWindow != null
      ? Number(stats.avgIncomeForWindow)
      : Math.abs(Number(stats.avgIncomeAmountPerMonth) || 0) * scale;

  const expectedExpenses = usePrevious
    ? Math.abs(Number(previous.totalExpenses) || 0)
    : stats.avgExpenseForWindow != null
      ? Number(stats.avgExpenseForWindow)
      : Math.abs(Number(stats.avgExpenseAmountPerMonth) || 0) * scale;

  const current: KpiFigures = {
    income,
    expenses,
    net: income - expenses,
    savingsRate: savingsRateOf(income, expenses),
  };

  const expected: KpiFigures = {
    income: Math.round(expectedIncome),
    expenses: Math.round(expectedExpenses),
    net: Math.round(expectedIncome - expectedExpenses),
    savingsRate: savingsRateOf(
      Math.round(expectedIncome),
      Math.round(expectedExpenses),
    ),
  };

  if (
    expected.income === 0 &&
    expected.expenses === 0 &&
    expected.savingsRate === 0
  ) {
    return null;
  }

  return { current, expected };
}
