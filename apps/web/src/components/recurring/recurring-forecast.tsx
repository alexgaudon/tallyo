import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { addDays, format, parseISO } from "date-fns";
import { CalendarClock } from "lucide-react";
import { Fragment, useState } from "react";
import {
  OVERDUE_GRACE_DAYS,
  type UpcomingForecast,
} from "../../../../server/src/lib/recurring";
import { CurrencyAmount } from "@/components/ui/currency-amount";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel } from "@/components/ui/panel";
import { useSession } from "@/lib/auth-client";
import {
  cadenceLabel,
  FORECAST_HORIZON_OPTIONS,
  type ForecastHorizonDays,
  groupOccurrencesByDate,
  occurrenceCountdown,
  occurrenceStatusLabel,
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

function HorizonSwitcher({
  days,
  onChange,
}: {
  days: ForecastHorizonDays;
  onChange: (days: ForecastHorizonDays) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Forecast horizon"
      className="grid grid-cols-2 gap-0.5 rounded-lg border border-border bg-muted/40 p-0.5 sm:inline-flex sm:flex-wrap sm:items-center"
    >
      {FORECAST_HORIZON_OPTIONS.map((option) => (
        <button
          key={option}
          type="button"
          onClick={() => onChange(option)}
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
  );
}

function ForecastAmount({
  amount,
  estimated = false,
  showColor = false,
  muted = false,
  showPlus = true,
  amountClassName,
}: {
  amount: number;
  estimated?: boolean;
  showColor?: boolean;
  muted?: boolean;
  showPlus?: boolean;
  amountClassName?: string;
}) {
  const numberClass = cn(
    "text-sm font-medium",
    amountClassName,
    muted && "font-normal text-muted-foreground",
  );
  return (
    <span className="inline-flex items-baseline justify-end gap-1 font-mono tabular-nums">
      {estimated ? (
        <span
          className="text-xs font-normal text-muted-foreground"
          aria-label="Estimated amount"
          title="Estimated amount"
        >
          ≈
        </span>
      ) : null}
      <span
        className={cn(
          "inline-flex items-baseline",
          numberClass,
          showColor && amount > 0 && "text-income",
        )}
      >
        {showPlus && amount > 0 ? <span aria-hidden="true">+</span> : null}
        <CurrencyAmount
          amount={amount}
          showColor={showColor}
          className={numberClass}
        />
      </span>
    </span>
  );
}

function StatusChip({
  status,
}: {
  status: "projected" | "recorded" | "overdue";
}) {
  return (
    <span
      className={cn(
        "rounded px-1.5 py-0.5 text-[11px] font-medium",
        status === "overdue"
          ? "bg-warning/10 text-warning"
          : status === "recorded"
            ? "bg-muted text-muted-foreground"
            : "bg-primary/10 text-primary",
      )}
    >
      {occurrenceStatusLabel(status)}
    </span>
  );
}

function DisplayLimitNote({
  data,
  days,
}: {
  data?: UpcomingForecast;
  days: ForecastHorizonDays;
}) {
  if (!data || data.totalItems <= data.items.length) return null;
  return (
    <p className="text-xs text-muted-foreground">
      Showing the first {data.items.length} of {data.totalItems} occurrences
      (display limit {data.displayLimit}). Totals include the full {days}-day
      window before this cap.
    </p>
  );
}

function RuleLink({
  item,
  muted = false,
}: {
  item: UpcomingForecast["items"][number];
  muted?: boolean;
}) {
  return (
    <Link
      to="/recurring"
      search={{ rule: item.ruleId }}
      className={cn(
        "inline-flex max-w-full items-center text-sm font-medium underline decoration-border underline-offset-4 hover:decoration-foreground focus-visible:outline-2 focus-visible:outline-ring",
        muted ? "text-muted-foreground" : "text-foreground",
      )}
    >
      <span className="wrap-anywhere">{item.name}</span>
    </Link>
  );
}

/**
 * Unpaid forecast for the selected horizon. Occurrences follow a chronological
 * timeline with a Today divider: recorded and overdue items sit muted above it,
 * expected items below drive the period totals. The totals always cover the
 * full window before the response cap.
 */
export function RecurringOccurrences() {
  const [days, setDays] = useState<ForecastHorizonDays>(DEFAULT_FORECAST_DAYS);
  const { data, isPending, isError } = useQuery(
    orpc.recurring.upcoming.queryOptions({ input: { days } }),
  );
  const items = data?.items ?? [];
  const summary = data?.summary;
  const groups = groupOccurrencesByDate(items);
  // The server range starts at today minus the overdue grace window.
  const todayDate = data
    ? addDays(parseISO(data.range.from), OVERDUE_GRACE_DAYS)
    : null;
  const today = todayDate ? format(todayDate, "yyyy-MM-dd") : "";
  const todayLabel = todayDate ? format(todayDate, "EEE, MMM d") : "";
  const firstUpcomingIndex = groups.findIndex((group) => group.date >= today);
  const hasPastContext = groups.some(
    (group) =>
      group.date < today ||
      group.items.some((item) => item.status !== "projected"),
  );

  return (
    <Panel
      variant="dashboard"
      title="Recurring forecast"
      className="gap-4"
      description={`Expected recurring cash flow for the next ${days} days. Rules never create transactions.`}
      actions={<HorizonSwitcher days={days} onChange={setDays} />}
    >
      {summary ? (
        <section
          aria-label="Expected totals"
          className="flex flex-wrap items-end justify-between gap-4 rounded-lg border border-border/70 bg-muted/20 p-4"
        >
          <div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h3 className="text-xs font-semibold text-muted-foreground">
                Expected net · next {days} days
              </h3>
              {summary.estimated ? (
                <span className="text-xs text-muted-foreground">
                  ≈ includes estimated amounts
                </span>
              ) : null}
            </div>
            <div className="mt-1.5">
              <ForecastAmount
                amount={summary.net}
                showColor
                amountClassName="text-3xl font-semibold tracking-tight"
              />
            </div>
          </div>
          <dl className="flex flex-wrap items-end gap-x-6 gap-y-2">
            <div>
              <dt className="text-xs text-muted-foreground">Expected income</dt>
              <dd className="mt-0.5">
                <ForecastAmount
                  amount={summary.income}
                  amountClassName="text-base font-semibold"
                />
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">
                Expected spending
              </dt>
              <dd className="mt-0.5">
                <ForecastAmount
                  amount={-summary.outgoing}
                  amountClassName="text-base font-semibold"
                />
              </dd>
            </div>
          </dl>
        </section>
      ) : null}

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
          <ol className="space-y-0" aria-label="Recurring forecast timeline">
            {groups.map((group, index) => {
              const isPast = group.date < today;
              const showTodayMarker = index === firstUpcomingIndex;
              return (
                <Fragment key={group.date}>
                  {showTodayMarker ? (
                    <li
                      aria-label={`Today, ${todayLabel}`}
                      className="grid grid-cols-[4.75rem_minmax(0,1fr)] gap-x-4"
                    >
                      <div className="pt-2 text-right text-xs font-semibold text-primary">
                        Today
                      </div>
                      <div className="relative border-l border-border/70 py-2 pl-4">
                        <span className="absolute top-1/2 -left-[4.5px] size-2 -translate-y-1/2 rounded-full bg-primary ring-4 ring-card" />
                        <span className="text-[11px] font-medium text-primary">
                          {todayLabel}
                        </span>
                      </div>
                    </li>
                  ) : null}
                  <li
                    aria-labelledby={`occurrences-${days}-${group.date}`}
                    className="grid grid-cols-[4.75rem_minmax(0,1fr)] gap-x-4"
                  >
                    <div className="pt-3 text-right">
                      <time
                        id={`occurrences-${days}-${group.date}`}
                        dateTime={group.date}
                        className={cn(
                          "block text-sm font-semibold tabular-nums",
                          isPast ? "text-muted-foreground" : "text-foreground",
                        )}
                      >
                        {format(parseISO(group.date), "MMM d")}
                      </time>
                      <span className="block text-[11px] text-muted-foreground">
                        {occurrenceCountdown(group.date)}
                      </span>
                    </div>
                    <div className="relative border-l border-border/70 pb-1 pl-4">
                      <span
                        className={cn(
                          "absolute top-[1.1rem] -left-[4.5px] size-2 rounded-full ring-4 ring-card",
                          isPast ? "bg-border" : "bg-primary/70",
                        )}
                      />
                      <ul className="divide-y divide-border/50">
                        {group.items.map((item) => {
                          const excluded = item.status !== "projected";
                          return (
                            <li
                              key={item.key}
                              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 py-2.5"
                            >
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                  <RuleLink item={item} muted={excluded} />
                                  {item.status !== "projected" ? (
                                    <StatusChip status={item.status} />
                                  ) : null}
                                </div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                                  <span>
                                    {cadenceLabel(item.unit, item.interval)}
                                  </span>
                                  {item.matchedTransactionId ? (
                                    <Link
                                      to="/transactions"
                                      search={{
                                        transactionId:
                                          item.matchedTransactionId,
                                      }}
                                      className="underline underline-offset-2 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                                    >
                                      Matched transaction
                                    </Link>
                                  ) : null}
                                </div>
                              </div>
                              <ForecastAmount
                                amount={item.amount}
                                estimated={item.isAmountEstimated}
                                muted={excluded}
                              />
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  </li>
                </Fragment>
              );
            })}
          </ol>

          <p className="text-xs text-muted-foreground">
            {hasPastContext
              ? "Recorded and overdue items above the Today line are shown for context and excluded from the expected net. "
              : "Only expected occurrences count toward the expected net. "}
            ≈ marks an estimated amount.
          </p>
          <DisplayLimitNote data={data} days={days} />
        </div>
      )}
    </Panel>
  );
}
