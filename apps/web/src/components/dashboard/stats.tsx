import {
  Minus,
  PiggyBankIcon,
  Plus,
  TrendingDownIcon,
  TrendingUpIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { ComparisonBadge } from "@/components/dashboard/comparison-badge";
import { Card } from "@/components/ui/card";
import { CurrencyAmount } from "@/components/ui/currency-amount";
import { EmptyState } from "@/components/ui/empty-state";
import { useSession } from "@/lib/auth-client";
import {
  computeKpiComparison,
  type ComparisonBasis,
  percentChange,
  savingsRateOf,
} from "@/lib/period-comparison";
import { cn, formatValueWithPrivacy } from "@/lib/utils";
import type {
  DashboardPeriodComparison,
  DashboardStats,
} from "../../../../server/src/routers";

/**
 * One headline metric: icon + label, value, and its comparison against the
 * selected baseline. `className` carries the grid divider borders, which
 * stay correct in both the mobile 2x2 and the desktop 1x4 arrangement.
 */
function KpiTile({
  icon,
  label,
  value,
  badge,
  className,
}: {
  icon: ReactNode;
  label: string;
  value: ReactNode;
  badge: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <span className="flex items-center gap-1.5 text-xs font-semibold tracking-wider uppercase text-muted-foreground">
        <span className="shrink-0">{icon}</span>
        {label}
      </span>
      {value}
      {badge}
    </div>
  );
}

/**
 * The cash-flow headline row: income, expenses, net, and savings rate for
 * the canvas period, each with its period-over-period comparison. This
 * absorbs the old standalone period-insights widget — the badges replace
 * its table, so the comparison lives with the metric it explains.
 */
export function Stats({
  data,
  previous,
  basis = "average",
  embedded = false,
}: {
  data: DashboardStats | undefined;
  previous?: DashboardPeriodComparison["totals"];
  basis?: ComparisonBasis;
  embedded?: boolean;
}) {
  const { data: session } = useSession();
  const isPrivacyMode = session?.settings?.isPrivacyMode ?? false;

  if (!data) {
    return (
      <EmptyState
        icon={<TrendingUpIcon className="h-10 w-10 text-muted-foreground" />}
        title="No Data Available"
        description="Your dashboard statistics will appear here once you start adding transactions."
        bordered={false}
      />
    );
  }

  // Current figures are always shown; the comparison only exists when there
  // is a baseline to read against.
  const income = Math.abs(Number(data.stats.totalIncome) || 0);
  const expenses = Math.abs(Number(data.stats.totalExpenses) || 0);
  const net = income - expenses;
  const savingsRate = savingsRateOf(income, expenses);

  const comparison = computeKpiComparison(
    {
      totalIncome: Number(data.stats.totalIncome) || 0,
      totalExpenses: Number(data.stats.totalExpenses) || 0,
      periodLengthInDays: data.stats.periodLengthInDays,
      avgIncomeAmountPerMonth: Number(data.stats.avgIncomeAmountPerMonth) || 0,
      avgExpenseAmountPerMonth:
        Number(data.stats.avgExpenseAmountPerMonth) || 0,
      avgIncomeForWindow: data.stats.avgIncomeForWindow,
      avgExpenseForWindow: data.stats.avgExpenseForWindow,
    },
    previous,
    basis,
  );

  const badgeTitle =
    basis === "previous" && previous != null
      ? "vs previous period"
      : "vs your average";

  const body = (
    <div className="grid grid-cols-2 sm:grid-cols-4">
      <KpiTile
        className="max-sm:pb-4"
        icon={<TrendingUpIcon className="h-4 w-4 text-income" />}
        label="Income"
        value={
          <CurrencyAmount
            animate
            amount={income}
            className="text-xl font-bold text-income"
          />
        }
        badge={
          comparison ? (
            <ComparisonBadge
              change={percentChange(income, comparison.expected.income)}
              isPrivacyMode={isPrivacyMode}
              title={badgeTitle}
            />
          ) : (
            <span />
          )
        }
      />

      <KpiTile
        className="border-l border-border/60 pl-4 max-sm:pb-4"
        icon={<TrendingDownIcon className="h-4 w-4 text-expense" />}
        label="Expenses"
        value={
          <CurrencyAmount
            animate
            amount={-expenses}
            className="text-xl font-bold text-expense"
          />
        }
        badge={
          comparison ? (
            <ComparisonBadge
              change={percentChange(expenses, comparison.expected.expenses)}
              invertColor
              isPrivacyMode={isPrivacyMode}
              title={badgeTitle}
            />
          ) : (
            <span />
          )
        }
      />

      <KpiTile
        className="max-sm:border-t max-sm:border-border/60 max-sm:pt-4 sm:border-l sm:border-border/60 sm:pl-4"
        icon={
          net >= 0 ? (
            <Plus className="h-4 w-4 text-income" />
          ) : (
            <Minus className="h-4 w-4 text-expense" />
          )
        }
        label="Net cash flow"
        value={
          <CurrencyAmount
            animate
            amount={net}
            showColor
            className="text-xl font-bold"
          />
        }
        badge={
          comparison ? (
            <ComparisonBadge
              change={percentChange(net, comparison.expected.net)}
              isPrivacyMode={isPrivacyMode}
              title={badgeTitle}
            />
          ) : (
            <span />
          )
        }
      />

      <KpiTile
        className="border-l border-border/60 pl-4 max-sm:border-t max-sm:border-border/60 max-sm:pt-4"
        icon={<PiggyBankIcon className="h-4 w-4 text-savings" />}
        label="Savings rate"
        value={
          <span
            className={cn(
              "text-xl font-bold tabular-nums",
              savingsRate >= 20
                ? "text-savings"
                : savingsRate >= 10
                  ? "text-warning"
                  : "text-muted-foreground",
            )}
          >
            {formatValueWithPrivacy(`${savingsRate}%`, isPrivacyMode)}
          </span>
        }
        badge={
          comparison ? (
            <ComparisonBadge
              change={percentChange(
                savingsRate,
                comparison.expected.savingsRate,
              )}
              isPrivacyMode={isPrivacyMode}
              title={badgeTitle}
            />
          ) : (
            <span />
          )
        }
      />
    </div>
  );

  if (embedded) {
    return body;
  }

  return (
    <Card className="border-border bg-card p-4 sm:p-5 shadow-soft">{body}</Card>
  );
}
