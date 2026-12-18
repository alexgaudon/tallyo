import { ArrowUpRight } from "lucide-react";
import { ComparisonBadge } from "@/components/dashboard/comparison-badge";
import { CurrencyAmount } from "@/components/ui/currency-amount";
import { useSession } from "@/lib/auth-client";
import {
  type ComparisonBasis,
  computeKpiComparison,
  percentChange,
  savingsRateOf,
} from "@/lib/period-comparison";
import { cn, formatValueWithPrivacy } from "@/lib/utils";
import type {
  DashboardPeriodComparison,
  DashboardStats,
} from "../../../../server/src/routers";

type MetricSide = "income" | "expense" | "all";
const valueClass =
  "block whitespace-normal [overflow-wrap:anywhere] text-xl font-semibold leading-tight tracking-tight tabular-nums sm:text-[1.75rem] 2xl:text-[2rem]";

export function Stats({
  data,
  previous,
  basis,
  onMetricSelect,
  selectable,
}: {
  data: DashboardStats | undefined;
  previous: DashboardPeriodComparison["totals"];
  basis: ComparisonBasis;
  onMetricSelect: (side: MetricSide, title: string) => void;
  selectable: Record<MetricSide, boolean>;
}) {
  const { data: session } = useSession();
  const isPrivacyMode = session?.settings?.isPrivacyMode ?? false;
  if (!data) return null;

  const income = Math.abs(data.stats.totalIncome);
  const expenses = Math.abs(data.stats.totalExpenses);
  const net = income - expenses;
  const savingsRate = savingsRateOf(income, expenses);
  const expected = computeKpiComparison(data.stats, previous, basis)?.expected;
  const title =
    basis === "previous" && previous ? "vs previous period" : "vs your average";

  const metrics = [
    {
      label: "Income",
      value: income,
      side: "income",
      baseline: expected?.income,
    },
    {
      label: "Expenses",
      value: -expenses,
      side: "expense",
      baseline: expected?.expenses,
    },
    {
      label: "Net cash flow",
      value: net,
      side: "all",
      baseline: expected?.net,
    },
    {
      label: "Savings rate",
      value: savingsRate,
      side: null,
      baseline: expected?.savingsRate,
    },
  ] as const;

  return (
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg bg-border/65 md:grid-cols-4">
      {metrics.map(({ label, value, side, baseline }) => {
        const clickable = side !== null && selectable[side];
        const change =
          baseline === undefined
            ? null
            : side === null
              ? value - baseline
              : percentChange(side === "expense" ? expenses : value, baseline);
        const className =
          "flex min-w-0 flex-col gap-1 bg-card px-2 py-2 text-left text-foreground sm:px-4";
        const content = (
          <>
            <span className="flex w-full items-center justify-between gap-1 text-xs font-medium text-muted-foreground sm:text-sm">
              {label}
              {clickable && (
                <ArrowUpRight aria-hidden className="size-3.5 shrink-0" />
              )}
            </span>
            {side === null ? (
              <span className={cn(valueClass, "font-mono")}>
                {formatValueWithPrivacy(`${value}%`, isPrivacyMode)}
              </span>
            ) : (
              <CurrencyAmount
                amount={value}
                className={cn(
                  valueClass,
                  !isPrivacyMode &&
                    side === "all" &&
                    (net > 0 ? "text-income" : net < 0 ? "text-expense" : ""),
                )}
              />
            )}
            {change !== null && (
              <ComparisonBadge
                change={change}
                title={title}
                unit={side === null ? " pp" : "%"}
                invertColor={side === "expense"}
                isPrivacyMode={isPrivacyMode}
              />
            )}
          </>
        );
        return clickable ? (
          <button
            key={label}
            type="button"
            onClick={() => onMetricSelect(side, label)}
            className={cn(
              className,
              "cursor-pointer hover:bg-muted/50 focus-visible:z-10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
            )}
          >
            {content}
          </button>
        ) : (
          <div key={label} className={className}>
            {content}
          </div>
        );
      })}
    </div>
  );
}
