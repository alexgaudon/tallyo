import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { format, parseISO } from "date-fns";
import { useState } from "react";
import { ComparisonBadge } from "@/components/dashboard/comparison-badge";
import { CurrencyAmount } from "@/components/ui/currency-amount";
import { useSession } from "@/lib/auth-client";
import { percentChange } from "@/lib/period-comparison";
import { cadenceLabel } from "@/lib/recurring";
import { cn } from "@/lib/utils";
import { orpc } from "@/utils/orpc";
import type { MonthProjection } from "../../../../server/src/routers/dashboard";

const INITIAL_ROWS = 3;
const statusOrder = { overdue: 0, projected: 1, recorded: 2, dropped: 3 };

export function UpcomingPanel({
  days,
  monthProjection,
}: {
  days: 7 | 14 | 30;
  monthProjection?: MonthProjection | null;
}) {
  const [expanded, setExpanded] = useState(false);
  const { data: session } = useSession();
  const isPrivacyMode = session?.settings?.isPrivacyMode ?? false;
  const { data, isLoading, isError } = useQuery(
    orpc.recurring.upcoming.queryOptions({ input: { days } }),
  );
  const items = [...(data?.items ?? [])].sort(
    (a, b) => statusOrder[a.status] - statusOrder[b.status],
  );
  const projectedNet = data?.summary.net ?? 0;

  return (
    <div className="space-y-3">
      {(items.length > 0 || monthProjection) && (
        <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-3 rounded-lg bg-muted/40 px-3 py-2.5">
          {items.length > 0 && (
            <div className="min-w-0">
              <dt className="text-xs font-medium text-muted-foreground">
                Projected recurring net · {days} days
              </dt>
              <dd>
                <CurrencyAmount
                  amount={projectedNet}
                  showColor={!isPrivacyMode}
                  className="text-lg font-semibold"
                />
              </dd>
            </div>
          )}
          {monthProjection && (
            <div className="min-w-0">
              <dt className="text-xs font-medium text-muted-foreground">
                Projected month-end spend
              </dt>
              <dd className="flex flex-wrap items-baseline gap-x-2">
                <CurrencyAmount
                  amount={-monthProjection.projectedExpense}
                  className="text-lg font-semibold text-foreground"
                />
                {monthProjection.avgMonthlyExpense > 0 && (
                  <ComparisonBadge
                    change={percentChange(
                      monthProjection.projectedExpense,
                      monthProjection.avgMonthlyExpense,
                    )}
                    invertColor
                    isPrivacyMode={isPrivacyMode}
                    title="vs your average month"
                  />
                )}
              </dd>
              <dd className="flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground">
                <CurrencyAmount amount={monthProjection.dailyPace} />
                /day pace
                {!!monthProjection.committedRemaining && (
                  <>
                    {" "}
                    +{" "}
                    <CurrencyAmount
                      amount={monthProjection.committedRemaining}
                    />{" "}
                    recurring
                  </>
                )}
              </dd>
            </div>
          )}
        </dl>
      )}

      {items.length ? (
        <ul className="divide-y divide-border/65">
          {(expanded ? items : items.slice(0, INITIAL_ROWS)).map((item) => (
            <li
              key={item.key}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-2"
            >
              <div className="min-w-0">
                <Link
                  to="/recurring"
                  search={{ rule: item.ruleId }}
                  className="inline-flex min-h-11 items-center text-sm font-medium wrap-anywhere text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground focus-visible:outline-2 focus-visible:outline-ring sm:min-h-0"
                >
                  {item.name}
                  {item.isAmountEstimated ? " ≈" : ""}
                </Link>
                <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                  <time dateTime={item.date}>
                    {format(parseISO(item.date), "MMM d")}
                  </time>
                  <span>{cadenceLabel(item.unit, item.interval)}</span>
                  <span
                    className={cn(
                      "rounded px-1.5 py-0.5",
                      item.status === "overdue"
                        ? "bg-warning/10 text-warning"
                        : item.status === "recorded"
                          ? "bg-muted text-muted-foreground"
                          : "bg-muted text-foreground",
                    )}
                  >
                    {item.status === "overdue"
                      ? "Overdue"
                      : item.status === "recorded"
                        ? "Recorded"
                        : "Upcoming"}
                  </span>
                  {item.matchedTransactionId ? (
                    <Link
                      to="/transactions"
                      search={{ transactionId: item.matchedTransactionId }}
                      className="inline-flex min-h-11 items-center underline underline-offset-2 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring sm:min-h-0"
                    >
                      Matched transaction
                    </Link>
                  ) : null}
                </div>
              </div>
              <CurrencyAmount
                amount={item.amount}
                className="text-sm font-medium text-foreground"
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-2 text-sm text-muted-foreground">
          {isLoading
            ? "Loading upcoming…"
            : isError
              ? "Couldn't load upcoming transactions."
              : "Nothing scheduled for this horizon."}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-x-3 border-t border-border/65 pt-1">
        {items.length > INITIAL_ROWS && (
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
            className="min-h-8 cursor-pointer rounded px-1 text-foreground hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring"
          >
            <span className="text-xs font-medium">
              {expanded
                ? "Show fewer"
                : `Show ${items.length - INITIAL_ROWS} more`}
            </span>
          </button>
        )}
        <Link
          to="/recurring"
          className="ml-auto inline-flex min-h-8 items-center text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          Manage recurring rules →
        </Link>
      </div>
    </div>
  );
}
