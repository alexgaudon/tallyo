import {
  ArrowDownRight,
  ArrowUpRight,
  CalendarClock,
  CreditCardIcon,
  Minus,
  TrendingDownIcon,
  TrendingUpIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";
import { Card } from "@/components/ui/card";
import { CurrencyAmount } from "@/components/ui/currency-amount";
import { useSession } from "@/lib/auth-client";
import { cn, formatValueWithPrivacy } from "@/lib/utils";
import type {
  DashboardPeriodComparison,
  DashboardStats,
} from "../../../../server/src/routers";

const DAYS_PER_MONTH = 30;
const INSIGHTS_TABLE_COLUMNS = "grid-cols-[minmax(0,1fr)_130px_110px]";

function percentChange(current: number, expected: number): number | null {
  if (expected === 0) return current > 0 ? 100 : current < 0 ? -100 : 0;
  return Math.round(((current - expected) / Math.abs(expected)) * 100);
}

function ComparisonBadge({
  change,
  invertColor = false,
  isPrivacyMode = false,
}: {
  change: number;
  invertColor?: boolean;
  isPrivacyMode?: boolean;
}) {
  const isPositive = change > 0;
  const isNegative = change < 0;
  const isNeutral = change === 0;
  const good = invertColor ? isNegative : isPositive;
  const colorClasses = isNeutral
    ? "text-muted-foreground"
    : good
      ? "text-income"
      : "text-expense";

  return (
    <span
      className={`inline-flex items-center gap-1 text-xs font-medium tabular-nums ${colorClasses}`}
      title="vs your average"
    >
      {isNeutral && <Minus className="h-3 w-3" />}
      {isPositive && <ArrowUpRight className="h-3 w-3" />}
      {isNegative && <ArrowDownRight className="h-3 w-3" />}
      {change > 0 ? "+" : ""}
      {formatValueWithPrivacy(`${change}%`, isPrivacyMode)}
    </span>
  );
}

function InsightsRow({
  icon,
  label,
  current,
  badge,
  currentClassName,
}: {
  icon: ReactNode;
  label: string;
  current: ReactNode;
  badge: ReactNode;
  currentClassName?: string;
}) {
  return (
    <div className={`grid ${INSIGHTS_TABLE_COLUMNS} items-center gap-2 py-2`}>
      <div className="flex items-center gap-2 min-w-0">
        <span className="shrink-0">{icon}</span>
        <span className="text-sm text-foreground/90 whitespace-nowrap">
          {label}
        </span>
      </div>
      <span
        className={`text-sm font-semibold tabular-nums text-right whitespace-nowrap ${currentClassName ?? ""}`}
      >
        {current}
      </span>
      <span className="text-right whitespace-nowrap">{badge}</span>
    </div>
  );
}

function InsightsHeaderRow() {
  return (
    <div
      className={`grid ${INSIGHTS_TABLE_COLUMNS} items-center gap-2 py-2 text-xs uppercase tracking-wider text-muted-foreground border-b border-border/40`}
    >
      <span>Metric</span>
      <span className="text-right">Current</span>
      <span className="text-right">Change</span>
    </div>
  );
}

function Surface({
  embedded,
  className,
  children,
}: {
  embedded: boolean;
  className?: string;
  children: ReactNode;
}) {
  if (embedded) {
    return <div className={className}>{children}</div>;
  }
  return <Card className={className}>{children}</Card>;
}

export function PeriodInsights({
  data,
  previous,
  embedded = false,
}: {
  data: DashboardStats | undefined;
  previous?: DashboardPeriodComparison["totals"];
  embedded?: boolean;
}) {
  const [basis, setBasis] = useState<"average" | "previous">("average");
  const { data: session } = useSession();
  const isPrivacyMode = session?.settings?.isPrivacyMode ?? false;
  const noticeClassName = cn(
    "rounded-xl p-4 sm:p-5",
    embedded ? "bg-muted/20" : "border-dashed border-border/80 bg-muted/20",
  );

  if (!data?.stats) {
    return (
      <Surface embedded={embedded} className={noticeClassName}>
        <p className="text-sm text-muted-foreground">
          Your comparison to average will appear here once you have enough data.
        </p>
      </Surface>
    );
  }

  const s = data.stats;
  const periodDays = s.periodLengthInDays ?? DAYS_PER_MONTH;
  const scale = periodDays / DAYS_PER_MONTH;

  const hasPrevious = previous != null;
  const usePrevious = hasPrevious && basis === "previous";

  const incomeCur = Number(s.totalIncome) || 0;
  const expensesCur = Math.abs(Number(s.totalExpenses) || 0);

  const scaledMonthlyIncome = (Number(s.avgIncomeAmountPerMonth) || 0) * scale;
  const scaledMonthlyExpense =
    (Number(s.avgExpenseAmountPerMonth) || 0) * scale;
  const avgTxPerMonth =
    (Number(s.avgIncomeTransactionsPerMonth) || 0) +
    (Number(s.avgExpenseTransactionsPerMonth) || 0);
  const scaledMonthlyTx = Math.round(avgTxPerMonth * scale);

  const useWindow =
    s.avgIncomeForWindow != null ||
    s.avgExpenseForWindow != null ||
    s.avgTransactionCountForWindow != null;

  const expected = (
    prev: number | null | undefined,
    windowAvg: number | null,
    fallback: number,
  ): number => {
    if (usePrevious) return Number(prev ?? 0) || 0;
    return windowAvg != null ? Number(windowAvg) : fallback;
  };

  const expectedIncome = expected(
    previous?.totalIncome,
    s.avgIncomeForWindow,
    scaledMonthlyIncome,
  );
  const expectedExpenses = expected(
    previous?.totalExpenses,
    s.avgExpenseForWindow,
    scaledMonthlyExpense,
  );
  const expectedTxScaled = expected(
    previous?.totalTransactions,
    s.avgTransactionCountForWindow,
    scaledMonthlyTx,
  );

  const savingsCur =
    incomeCur === 0
      ? 0
      : Math.max(0, Math.round(((incomeCur - expensesCur) / incomeCur) * 100));
  const expectedSavingsRate =
    expectedIncome === 0
      ? 0
      : Math.max(
          0,
          Math.round(
            ((expectedIncome - expectedExpenses) / expectedIncome) * 100,
          ),
        );

  const incomeChange = percentChange(incomeCur, expectedIncome);
  const expensesChange = percentChange(expensesCur, expectedExpenses);
  const txChange = percentChange(s.totalTransactions, expectedTxScaled);
  const savingsChange = percentChange(savingsCur, expectedSavingsRate);

  // The pace forecast is only computed for the current month-to-date range and
  // only reads cleanly against the average basis, so it is hidden otherwise.
  const projection = s.monthProjection;
  const showProjection = projection != null && !usePrevious;
  const projectionChange =
    projection != null && projection.avgMonthlyExpense > 0
      ? percentChange(projection.projectedExpense, projection.avgMonthlyExpense)
      : null;

  const hasAverages =
    expectedIncome > 0 ||
    expectedExpenses > 0 ||
    expectedTxScaled > 0 ||
    expectedSavingsRate > 0;

  if (!hasAverages) {
    return (
      <Surface embedded={embedded} className={noticeClassName}>
        <p className="text-sm text-muted-foreground">
          Add more history to see how this period compares to your average.
        </p>
      </Surface>
    );
  }

  return (
    <Surface
      embedded={embedded}
      className={embedded ? "" : "border-border bg-card p-4 sm:p-5"}
    >
      <div className="mb-3">
        <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          {usePrevious ? "Vs previous period" : "Vs your average"}
        </h3>
        <p className="text-xs text-muted-foreground mt-1">
          Snapshot for this selected period
        </p>
      </div>

      {hasPrevious && (
        <div className="mb-3 flex w-fit items-center gap-1 rounded-lg bg-muted/60 p-0.5">
          <button
            type="button"
            onClick={() => setBasis("average")}
            className={cn(
              "px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer",
              !usePrevious
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            vs Average
          </button>
          <button
            type="button"
            onClick={() => setBasis("previous")}
            className={cn(
              "px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer",
              usePrevious
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            vs Previous period
          </button>
        </div>
      )}

      <div className="border-y border-border/40">
        <div className="divide-y divide-border/40">
          <InsightsHeaderRow />

          <InsightsRow
            icon={<TrendingUpIcon className="h-3.5 w-3.5 text-income" />}
            label="Income"
            current={
              <CurrencyAmount
                amount={incomeCur}
                className="w-full justify-end tabular-nums"
              />
            }
            badge={
              incomeChange !== null ? (
                <ComparisonBadge
                  change={incomeChange}
                  isPrivacyMode={isPrivacyMode}
                />
              ) : null
            }
            currentClassName="text-income"
          />

          <InsightsRow
            icon={<TrendingDownIcon className="h-3.5 w-3.5 text-expense" />}
            label="Expenses"
            current={
              <CurrencyAmount
                amount={-expensesCur}
                className="w-full justify-end tabular-nums"
              />
            }
            badge={
              expensesChange !== null ? (
                <ComparisonBadge
                  change={expensesChange}
                  invertColor
                  isPrivacyMode={isPrivacyMode}
                />
              ) : null
            }
            currentClassName="text-expense"
          />

          <InsightsRow
            icon={
              <CreditCardIcon className="h-3.5 w-3.5 text-muted-foreground" />
            }
            label="Transactions"
            current={s.totalTransactions}
            badge={
              txChange !== null ? (
                <ComparisonBadge
                  change={txChange}
                  isPrivacyMode={isPrivacyMode}
                />
              ) : null
            }
            currentClassName="text-foreground"
          />

          <InsightsRow
            icon={
              <span className="h-3.5 w-3.5 rounded-full bg-savings/60 inline-block" />
            }
            label="Savings Rate"
            current={formatValueWithPrivacy(`${savingsCur}%`, isPrivacyMode)}
            badge={
              savingsChange !== null ? (
                <ComparisonBadge
                  change={savingsChange}
                  isPrivacyMode={isPrivacyMode}
                />
              ) : null
            }
            currentClassName="text-savings"
          />
        </div>
      </div>

      {showProjection && projection != null ? (
        <div className="mt-2 rounded-lg bg-muted/30 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-1.5 text-sm font-medium text-foreground">
              <CalendarClock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              Projected month spend
            </span>
            {projectionChange !== null ? (
              <ComparisonBadge
                change={projectionChange}
                invertColor
                isPrivacyMode={isPrivacyMode}
              />
            ) : null}
          </div>
          <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              at <CurrencyAmount amount={projection.dailyPace} />
              /day pace
              {projection.committedRemaining ? (
                <>
                  {" + "}
                  <CurrencyAmount amount={projection.committedRemaining} />{" "}
                  recurring
                </>
              ) : null}
            </span>
            <CurrencyAmount
              amount={-projection.projectedExpense}
              className="text-base font-semibold tabular-nums text-expense"
            />
          </div>
        </div>
      ) : null}

      <p className="text-xs text-muted-foreground mt-2">
        {usePrevious
          ? "Based on the previous period."
          : useWindow
            ? "Based on your typical results for a similar window."
            : "Based on your average monthly pace."}
        {showProjection
          ? projection?.committedRemaining
            ? " Projection carries this month's pace plus committed recurring bills to month end."
            : " Projection carries this month's pace to month end."
          : ""}
      </p>
    </Surface>
  );
}
