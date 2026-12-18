import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { format, parseISO } from "date-fns";
import { CalendarClock } from "lucide-react";
import { useState } from "react";
import { CurrencyAmount } from "@/components/ui/currency-amount";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel } from "@/components/ui/panel";
import { useSession } from "@/lib/auth-client";
import {
  cadenceLabel,
  FORECAST_HORIZON_OPTIONS,
  type ForecastHorizonDays,
  groupOccurrencesByDate,
  occurrenceStatusLabel,
  occurrenceTypeLabel,
} from "@/lib/recurring";
import { cn } from "@/lib/utils";
import { orpc } from "@/utils/orpc";

const DEFAULT_FORECAST_DAYS: ForecastHorizonDays = 30;

function RecurringMetricGrid({
  metrics,
  estimated,
}: {
  metrics: Array<{ label: string; amount?: number; net?: boolean }>;
  estimated: boolean;
}) {
  const { data: session } = useSession();

  return (
    <dl className="grid gap-px overflow-hidden rounded-md bg-border/65 sm:grid-cols-3">
      {metrics.map(({ label, amount, net }) => (
        <div
          key={label}
          className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-2 bg-card px-1 py-2 sm:block sm:px-3"
        >
          <dt className="text-sm text-muted-foreground">{label}</dt>
          <dd className="min-w-0 text-right sm:mt-1 sm:text-left">
            {amount === undefined ? (
              <span aria-label="Unavailable">—</span>
            ) : (
              <span className="inline-flex flex-wrap items-baseline justify-end gap-1 sm:justify-start">
                {estimated ? (
                  <span
                    className="text-xs text-muted-foreground"
                    aria-label="Includes estimated amounts"
                  >
                    ≈
                  </span>
                ) : null}
                <CurrencyAmount
                  amount={amount}
                  showColor={
                    net && !session?.settings?.isPrivacyMode && amount !== 0
                  }
                  className="whitespace-normal wrap-anywhere text-xl font-semibold tabular-nums sm:text-2xl"
                />
              </span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Monthly-equivalent overview from active rules, separate from the selected
 * date-range unpaid forecast below. The server computes it with the recurring
 * engine and a documented 12-month averaging window for bounded schedules.
 */
export function RecurringMonthlyOverview() {
  const { data, isPending } = useQuery(orpc.recurring.overview.queryOptions());
  const overview = data?.monthlyEquivalent;
  const metrics = [
    { label: "Monthly income", amount: overview?.income },
    { label: "Monthly outgoing", amount: overview?.outgoing },
    { label: "Monthly net", amount: overview?.net, net: true },
  ];
  const activeRuleCount = data?.activeRuleCount;

  return (
    <Panel
      variant="dashboard"
      title="Monthly equivalent"
      className="gap-2 py-3 sm:py-3"
      description="Estimated average per month from active rules, kept separate from the selected-date forecast."
      actions={
        data ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-md bg-muted px-2 py-1 text-xs font-medium text-muted-foreground">
              {activeRuleCount}{" "}
              {activeRuleCount === 1 ? "active rule" : "active rules"}
            </span>
            {overview?.estimated ? (
              <span
                className="rounded-md bg-primary/10 px-2 py-1 text-xs font-medium text-primary"
                title="At least one contributing rule has a variable amount"
              >
                ≈ Includes estimates
              </span>
            ) : null}
          </div>
        ) : undefined
      }
    >
      <RecurringMetricGrid
        metrics={metrics}
        estimated={overview?.estimated ?? false}
      />
      <p className="text-xs text-muted-foreground">
        {overview ? (
          <>
            Excludes paused and ended rules. Open-ended rules use their cadence
            (weekly 52/12, biweekly 26/12, quarterly 4/12, yearly 1/12);
            future-start or ending rules average occurrences over the next{" "}
            {data?.windowMonths ?? 12} months. Two monthly rules count
            separately.
          </>
        ) : isPending ? (
          "Loading monthly equivalent…"
        ) : (
          "Couldn’t load the monthly equivalent."
        )}
      </p>
    </Panel>
  );
}

/**
 * Unpaid forecast for the selected horizon. Date groups keep occurrences
 * chronological; recorded and overdue rows stay labeled but are excluded from
 * the period totals, which always cover the full window before the response
 * cap.
 */
export function RecurringOccurrences() {
  const [days, setDays] = useState<ForecastHorizonDays>(DEFAULT_FORECAST_DAYS);
  const { data, isPending, isError } = useQuery(
    orpc.recurring.upcoming.queryOptions({ input: { days } }),
  );
  const summary = data?.summary;
  const items = data?.items ?? [];
  const groups = groupOccurrencesByDate(items);
  const metrics = [
    { label: "Period income", amount: summary?.income },
    { label: "Period outgoing", amount: summary?.outgoing },
    { label: "Period net", amount: summary?.net, net: true },
  ];

  return (
    <Panel
      variant="dashboard"
      title="Upcoming transactions"
      className="gap-3"
      description="Unpaid forecast for the selected window. Rules never create transactions."
      actions={
        <div
          role="group"
          aria-label="Forecast horizon"
          className="grid grid-cols-2 gap-0.5 rounded-lg border border-border bg-muted/40 p-0.5 sm:inline-flex sm:flex-wrap sm:items-center"
        >
          {FORECAST_HORIZON_OPTIONS.map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setDays(option)}
              aria-pressed={days === option}
              className={cn(
                "min-h-11 cursor-pointer rounded-md px-3 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-ring sm:min-h-9 sm:min-w-11 sm:px-2.5",
                days === option
                  ? "bg-card text-foreground shadow-soft"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {option} days
            </button>
          ))}
        </div>
      }
    >
      <RecurringMetricGrid
        metrics={metrics}
        estimated={summary?.estimated ?? false}
      />
      <p className="text-xs text-muted-foreground">
        {summary ? (
          <>
            Unpaid expected totals for the next {days} days.
            {summary.estimated && " Includes estimated amounts (≈)."} Recorded
            and overdue items are excluded.
            {data &&
            (data.statusCounts.recorded > 0 ||
              data.statusCounts.overdue > 0) ? (
              <>
                {" "}
                {data.statusCounts.recorded} recorded and{" "}
                {data.statusCounts.overdue} overdue are labeled separately and
                not in the totals.
              </>
            ) : null}
          </>
        ) : isPending ? (
          "Loading forecast…"
        ) : (
          "Couldn’t load the forecast."
        )}
      </p>

      {isPending || isError ? (
        <p className="py-6 text-sm text-muted-foreground">
          {isPending
            ? "Loading upcoming transactions…"
            : "Couldn’t load upcoming transactions."}
        </p>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<CalendarClock className="size-8" />}
          title="Nothing scheduled"
          description={`No recurring transactions are due in the next ${days} days.`}
          bordered={false}
        />
      ) : (
        <div className="space-y-4">
          {groups.map((group) => (
            <section
              key={group.date}
              aria-labelledby={`occurrences-${days}-${group.date}`}
              className="space-y-1"
            >
              <h3
                id={`occurrences-${days}-${group.date}`}
                className="text-xs font-semibold tracking-[0.12em] text-muted-foreground uppercase"
              >
                <time dateTime={group.date}>
                  {format(parseISO(group.date), "EEE, MMM d, yyyy")}
                </time>
              </h3>
              <ul className="divide-y divide-border/65">
                {group.items.map((item) => (
                  <li
                    key={item.key}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1.5 py-2.5 sm:grid-cols-[minmax(0,1fr)_4.5rem_5.5rem_6.5rem] sm:items-center"
                  >
                    <div className="col-start-1 row-start-1 min-w-0">
                      <Link
                        to="/recurring"
                        search={{ rule: item.ruleId }}
                        className="inline-flex min-h-11 max-w-full items-center text-sm font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground focus-visible:outline-2 focus-visible:outline-ring sm:min-h-0"
                      >
                        <span className="wrap-anywhere">{item.name}</span>
                      </Link>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                        <span>{cadenceLabel(item.unit, item.interval)}</span>
                        {item.isAmountEstimated ? (
                          <span aria-label="Estimated amount">≈ Estimated</span>
                        ) : null}
                        {item.matchedTransactionId ? (
                          <Link
                            to="/transactions"
                            search={{
                              transactionId: item.matchedTransactionId,
                            }}
                            className="inline-flex min-h-11 items-center underline underline-offset-2 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring sm:min-h-0"
                          >
                            Matched transaction
                          </Link>
                        ) : null}
                      </div>
                    </div>

                    <div className="col-start-2 row-start-1 flex items-baseline justify-end gap-1 text-foreground sm:col-start-4">
                      {item.isAmountEstimated && (
                        <span
                          className="text-xs text-muted-foreground"
                          aria-label="Estimated"
                        >
                          ≈
                        </span>
                      )}
                      <CurrencyAmount
                        amount={item.amount}
                        className="text-sm font-medium tabular-nums"
                      />
                    </div>

                    <span className="col-start-1 row-start-2 justify-self-start rounded-md bg-muted/60 px-1.5 py-0.5 text-xs text-muted-foreground sm:col-start-2 sm:row-start-1">
                      {occurrenceTypeLabel(item.amount)}
                    </span>

                    <span
                      className={cn(
                        "col-start-2 row-start-2 justify-self-end rounded-md px-1.5 py-0.5 text-xs font-medium sm:col-start-3 sm:row-start-1 sm:justify-self-start",
                        item.status === "overdue"
                          ? "bg-warning/10 text-warning"
                          : item.status === "recorded"
                            ? "bg-muted text-muted-foreground"
                            : "bg-primary/10 text-primary",
                      )}
                    >
                      {occurrenceStatusLabel(item.status)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {data && data.totalItems > items.length && (
            <p className="text-xs text-muted-foreground">
              Showing the first {items.length} of {data.totalItems} occurrences
              (display limit {data.displayLimit}). Period totals include the
              full {days}-day window before this cap.
            </p>
          )}
        </div>
      )}
    </Panel>
  );
}
