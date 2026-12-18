import { useQuery } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { CalendarClock } from "lucide-react";
import { CurrencyAmount } from "@/components/ui/currency-amount";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel } from "@/components/ui/panel";
import { useSession } from "@/lib/auth-client";
import { cadenceLabel } from "@/lib/recurring";
import { cn } from "@/lib/utils";
import { orpc } from "@/utils/orpc";

const forecastOptions = () =>
  orpc.recurring.upcoming.queryOptions({ input: { days: 30 } });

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

export function RecurringSummary() {
  const { data, isPending } = useQuery(forecastOptions());
  const { data: session } = useSession();
  const summary = data?.summary;
  const metrics = [
    { label: "Expected income", amount: summary?.income },
    { label: "Expected outgoing", amount: summary?.outgoing },
    { label: "Expected net", amount: summary?.net, net: true },
  ];

  return (
    <Panel
      variant="dashboard"
      title="Recurring cash flow"
      className="gap-2 py-3 sm:py-3"
      actions={
        <span className="rounded-md bg-muted px-2 py-1 text-xs font-medium text-muted-foreground">
          Next 30 days
        </span>
      }
    >
      <dl className="grid gap-px overflow-hidden rounded-md bg-border/65 sm:grid-cols-3">
        {metrics.map(({ label, amount, net }) => (
          <div
            key={label}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-2 bg-card px-1 py-2 sm:block sm:px-3"
          >
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="min-w-0 text-right sm:mt-1 sm:text-left">
              {amount === undefined ? (
                <span aria-label={isPending ? "Loading" : "Unavailable"}>
                  —
                </span>
              ) : (
                <CurrencyAmount
                  amount={amount}
                  showColor={
                    net && !session?.settings?.isPrivacyMode && amount !== 0
                  }
                  className="whitespace-normal wrap-anywhere text-xl font-semibold tabular-nums sm:text-2xl"
                />
              )}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-muted-foreground">
        {summary ? (
          <>
            Still expected; excludes recorded and overdue items.
            {summary.estimated && " Includes estimates."}
          </>
        ) : isPending ? (
          "Loading forecast…"
        ) : (
          "Couldn’t load the forecast."
        )}
      </p>
    </Panel>
  );
}

export function RecurringOccurrences() {
  const { data, isPending, isError } = useQuery(forecastOptions());
  const items = data?.items ?? [];

  return (
    <Panel
      variant="dashboard"
      title="Upcoming transactions"
      className="gap-2"
      description="Forecasts only. Rules never create transactions."
    >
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
          description="No recurring transactions are due in the next 30 days."
          bordered={false}
        />
      ) : (
        <>
          <ul className="divide-y divide-border/65">
            {items.map((item) => (
              <li
                key={item.key}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 py-2 sm:grid-cols-[minmax(0,1fr)_7rem_6rem_minmax(6rem,auto)]"
              >
                <div className="col-start-1 min-w-0">
                  <div className="wrap-anywhere text-sm font-medium text-foreground">
                    {item.name}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {cadenceLabel(item.unit, item.interval)}
                  </div>
                </div>
                <time
                  dateTime={item.date}
                  className="row-start-2 text-xs tabular-nums text-muted-foreground sm:row-auto sm:text-sm"
                >
                  {format(parseISO(item.date), "MMM d, yyyy")}
                </time>
                <span
                  className={cn(
                    "col-start-2 row-start-2 justify-self-end rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground sm:col-auto sm:row-auto sm:justify-self-start",
                    item.status === "overdue" && "bg-warning/10 text-warning",
                  )}
                >
                  {item.status === "overdue"
                    ? "Overdue"
                    : item.status === "recorded"
                      ? "Recorded"
                      : "Expected"}
                </span>
                <div className="col-start-2 row-start-1 flex items-baseline justify-end gap-1 text-foreground sm:col-auto sm:row-auto">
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
              </li>
            ))}
          </ul>
          {data && data.totalItems > items.length && (
            <p className="text-xs text-muted-foreground">
              Showing the first {items.length} of {data.totalItems} occurrences.
              Totals include the full forecast.
            </p>
          )}
        </>
      )}
    </Panel>
  );
}
