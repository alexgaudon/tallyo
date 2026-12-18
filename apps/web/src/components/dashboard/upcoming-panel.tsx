import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { format, parseISO } from "date-fns";
import {
  AlertTriangleIcon,
  CalendarClock,
  CheckIcon,
  RepeatIcon,
} from "lucide-react";
import { ComparisonBadge } from "@/components/dashboard/comparison-badge";
import { CurrencyAmount } from "@/components/ui/currency-amount";
import { EmptyState } from "@/components/ui/empty-state";
import { useSession } from "@/lib/auth-client";
import { percentChange } from "@/lib/period-comparison";
import { cadenceLabel, occurrenceCountdown } from "@/lib/recurring";
import { cn } from "@/lib/utils";
import { orpc } from "@/utils/orpc";
import type { MonthProjection } from "../../../../server/src/routers/dashboard";

/**
 * Upcoming recurring occurrences for the dashboard canvas. Forecast-only: the
 * server derives these from rules and marks each one against the real ledger —
 * "overdue" means the due date passed with no matching transaction, and
 * "recorded" means a real transaction already covers a future date.
 *
 * The query is range-independent (it is about the next N days, not the
 * selected canvas period), so it deliberately lives outside the canvas
 * overview key: changing the date range never refetches it. The list caps at
 * about three visible rows and scrolls internally so a busy horizon never
 * stretches the panel.
 *
 * `monthProjection` is the range-owned month-end expense forecast; it only
 * exists while the canvas shows the current month-to-date, and renders as a
 * footer summary so the forecast question has one home.
 */
export function UpcomingPanel({
  days,
  monthProjection,
}: {
  days: 7 | 14 | 30;
  monthProjection?: MonthProjection | null;
}) {
  const { data: session } = useSession();
  const isPrivacyMode = session?.settings?.isPrivacyMode ?? false;
  const { data, isLoading } = useQuery(
    orpc.recurring.upcoming.queryOptions({ input: { days } }),
  );

  const items = data?.items ?? [];

  // Net cash flow committed over the horizon. Recorded occurrences already
  // exist in the ledger, so only projected and overdue ones count — anything
  // else would double-count against the actuals.
  const projectedNet = items
    .filter((item) => item.status !== "recorded")
    .reduce((total, item) => total + item.amount, 0);

  const projectionChange =
    monthProjection != null && monthProjection.avgMonthlyExpense > 0
      ? percentChange(
          monthProjection.projectedExpense,
          monthProjection.avgMonthlyExpense,
        )
      : null;

  if (isLoading) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        Loading upcoming...
      </p>
    );
  }

  if (items.length === 0) {
    return (
      <EmptyState
        icon={<RepeatIcon className="h-10 w-10 text-muted-foreground" />}
        title="Nothing scheduled"
        description={
          days === 7
            ? "No recurring occurrences in the next week."
            : `No recurring occurrences in the next ${days} days.`
        }
        bordered={false}
      />
    );
  }

  return (
    <div>
      {/* The partial fourth row peeks out as the scroll affordance. */}
      <div className="max-h-48 divide-y divide-border/40 overflow-y-auto overscroll-contain">
        {items.map((item) => {
          const date = parseISO(item.date);
          const isOverdue = item.status === "overdue";
          const isRecorded = item.status === "recorded";
          const isIncome = item.amount > 0;

          return (
            <div
              key={item.key}
              className={cn(
                "flex items-center gap-3 py-2.5 transition-soft",
                isOverdue && "border-l-2 border-l-warning pl-2",
                isRecorded && "opacity-60",
              )}
            >
              {/* Date + countdown */}
              <div className="w-20 shrink-0">
                <div className="text-xs font-medium text-foreground">
                  {format(date, "MMM d")}
                </div>
                <div
                  className={cn(
                    "text-[11px]",
                    isOverdue ? "text-warning" : "text-muted-foreground",
                  )}
                >
                  {occurrenceCountdown(item.date)}
                </div>
              </div>

              {/* Name + cadence */}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  {isOverdue ? (
                    <AlertTriangleIcon className="size-3.5 shrink-0 text-warning" />
                  ) : isRecorded ? (
                    <CheckIcon className="size-3.5 shrink-0 text-muted-foreground" />
                  ) : (
                    <RepeatIcon
                      className={cn(
                        "size-3.5 shrink-0",
                        isIncome ? "text-income" : "text-muted-foreground",
                      )}
                    />
                  )}
                  <span className="truncate text-sm text-foreground/90">
                    {item.name}
                    {item.isAmountEstimated ? (
                      <span className="ml-0.5 text-muted-foreground">≈</span>
                    ) : null}
                  </span>
                </div>
                <div className="truncate text-[11px] text-muted-foreground">
                  {cadenceLabel(item.unit, item.interval)}
                  {isOverdue ? " · expected, not seen yet" : ""}
                  {isRecorded ? " · recorded" : ""}
                </div>
              </div>

              {/* Amount */}
              <CurrencyAmount
                amount={item.amount}
                showColor
                className="text-sm font-semibold"
              />
            </div>
          );
        })}
      </div>

      {monthProjection ? (
        <div className="mt-3 rounded-lg bg-muted/30 p-3">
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
                title="vs your average month"
              />
            ) : null}
          </div>
          <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              at <CurrencyAmount amount={monthProjection.dailyPace} />
              /day pace
              {monthProjection.committedRemaining ? (
                <>
                  {" + "}
                  <CurrencyAmount
                    amount={monthProjection.committedRemaining}
                  />{" "}
                  recurring
                </>
              ) : null}
            </span>
            <CurrencyAmount
              amount={-monthProjection.projectedExpense}
              className="text-base font-semibold tabular-nums text-expense"
            />
          </div>
        </div>
      ) : null}

      <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/40 pt-3">
        <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
          <span className="whitespace-nowrap">
            {items.length} in the next {days} days
          </span>
          {items.length > 0 ? (
            <span className="flex items-center gap-1 whitespace-nowrap">
              <span aria-hidden>·</span>
              <span>projected net</span>
              <CurrencyAmount
                amount={projectedNet}
                showColor
                className="text-xs font-semibold"
              />
            </span>
          ) : null}
        </span>
        <Link
          to="/recurring"
          aria-label="Manage recurring rules"
          className="text-xs whitespace-nowrap text-muted-foreground underline-offset-4 transition-soft hover:text-foreground hover:underline"
        >
          Manage recurring rules →
        </Link>
      </div>
    </div>
  );
}
