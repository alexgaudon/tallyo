import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { format, parseISO } from "date-fns";
import { AlertTriangleIcon, CheckIcon, RepeatIcon } from "lucide-react";
import { CurrencyAmount } from "@/components/ui/currency-amount";
import { EmptyState } from "@/components/ui/empty-state";
import { cadenceLabel, occurrenceCountdown } from "@/lib/recurring";
import { cn } from "@/lib/utils";
import { orpc } from "@/utils/orpc";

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
 * stretches the left rail.
 */
export function UpcomingPanel({ days }: { days: 7 | 14 | 30 }) {
  const { data, isLoading } = useQuery(
    orpc.recurring.upcoming.queryOptions({ input: { days } }),
  );

  const items = data?.items ?? [];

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

      <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/40 pt-3">
        <span className="text-xs whitespace-nowrap text-muted-foreground">
          {items.length} in the next {days} days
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
