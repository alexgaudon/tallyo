import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { format, parseISO } from "date-fns";
import { useState } from "react";
import { ComparisonBadge } from "@/components/dashboard/comparison-badge";
import { CurrencyAmount } from "@/components/ui/currency-amount";
import { useSession } from "@/lib/auth-client";
import { percentChange } from "@/lib/period-comparison";
import { cadenceLabel, type RecurringRule } from "@/lib/recurring";
import { cn, formatCurrency, formatValueWithPrivacy } from "@/lib/utils";
import { orpc } from "@/utils/orpc";
import type { MonthProjection } from "../../../../server/src/routers/dashboard";

const INITIAL_ROWS = 3;
const statusOrder = { overdue: 0, projected: 1, recorded: 2, dropped: 3 };

type UpcomingItem = {
  key: string;
  ruleId: string;
  name: string;
  date: string;
  amount: number;
  status: "overdue" | "projected" | "recorded" | "dropped";
  unit: RecurringRule["unit"];
  interval: number;
  isAmountEstimated: boolean;
  matchedTransactionId: string | null;
};

function getOccurrenceStatusLabel(item: UpcomingItem): string {
  if (item.status === "overdue") return "Overdue";
  if (item.status === "recorded") {
    return item.matchedTransactionId
      ? "Recorded"
      : "Recorded · multiple matches";
  }
  return "Upcoming";
}

function getOccurrenceStatusClass(item: UpcomingItem): string {
  if (item.status === "overdue") return "bg-warning/10 text-warning";
  if (item.status === "recorded") return "bg-muted text-muted-foreground";
  return "bg-primary/10 text-primary";
}

function getUpcomingEmptyLabel(
  isLoading: boolean,
  isError: boolean,
  days: number,
) {
  if (isLoading) return "Loading upcoming…";
  if (isError) return "Couldn't load upcoming transactions.";
  return `Nothing scheduled for the next ${days} days.`;
}

function UpcomingSummary({
  summary,
  isPrivacyMode,
}: {
  summary:
    | {
        income: number;
        outgoing: number;
        net: number;
        estimated?: boolean;
      }
    | undefined;
  isPrivacyMode: boolean;
}) {
  return (
    <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-lg bg-border/65">
      <div className="min-w-0 bg-card px-2 py-2 sm:px-3">
        <dt className="text-[11px] font-medium text-muted-foreground">
          Expected income
        </dt>
        <dd className="mt-0.5">
          <CurrencyAmount
            amount={summary?.income ?? 0}
            className="text-sm font-semibold text-foreground sm:text-base"
          />
        </dd>
      </div>
      <div className="min-w-0 bg-card px-2 py-2 sm:px-3">
        <dt className="text-[11px] font-medium text-muted-foreground">
          Expected expenses
        </dt>
        <dd className="mt-0.5">
          <CurrencyAmount
            amount={summary?.outgoing ?? 0}
            className="text-sm font-semibold text-foreground sm:text-base"
          />
        </dd>
      </div>
      <div className="min-w-0 bg-card px-2 py-2 sm:px-3">
        <dt className="text-[11px] font-medium text-muted-foreground">
          Projected net
        </dt>
        <dd className="mt-0.5">
          <CurrencyAmount
            amount={summary?.net ?? 0}
            showColor={!isPrivacyMode}
            className="text-sm font-semibold sm:text-base"
          />
        </dd>
      </div>
    </dl>
  );
}

function UpcomingOccurrence({ item }: { item: UpcomingItem }) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-2">
      <div className="min-w-0">
        <Link
          to="/recurring"
          search={{ rule: item.ruleId }}
          className="inline-flex min-h-11 items-center text-sm font-medium wrap-anywhere text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground focus-visible:outline-2 focus-visible:outline-ring sm:min-h-0"
        >
          {item.name}
          {item.isAmountEstimated ? " ≈" : ""}
        </Link>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
          <time dateTime={item.date}>
            {format(parseISO(item.date), "MMM d")}
          </time>
          <span>{cadenceLabel(item.unit, item.interval)}</span>
          <span
            className={cn(
              "rounded px-1.5 py-0.5",
              getOccurrenceStatusClass(item),
            )}
          >
            {getOccurrenceStatusLabel(item)}
          </span>
          {item.status === "projected" ? (
            <span
              className="rounded bg-muted/70 px-1.5 py-0.5 text-[11px]"
              title="No matching recorded transaction yet"
            >
              Unmatched
            </span>
          ) : null}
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
  );
}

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
    (a, b) =>
      statusOrder[a.status] - statusOrder[b.status] ||
      a.date.localeCompare(b.date) ||
      a.key.localeCompare(b.key),
  );
  const summary = data?.summary;
  const hasForecast = items.length > 0 || (summary?.net ?? 0) !== 0;

  return (
    <div className="space-y-4">
      <section aria-label="Recurring forecast" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
          <h3 className="text-xs font-semibold text-muted-foreground">
            Recurring · next {days} days
          </h3>
          {summary?.estimated ? (
            <span className="text-xs text-muted-foreground">
              ≈ includes estimated amounts
            </span>
          ) : null}
        </div>

        {hasForecast ? (
          <UpcomingSummary summary={summary} isPrivacyMode={isPrivacyMode} />
        ) : null}

        <p className="text-xs text-muted-foreground">
          Unpaid occurrences from today through the next {days} days. Recorded
          and overdue items are shown separately and excluded from these totals.
        </p>

        {items.length ? (
          <ul className="divide-y divide-border/65">
            {(expanded ? items : items.slice(0, INITIAL_ROWS)).map((item) => (
              <UpcomingOccurrence key={item.key} item={item as UpcomingItem} />
            ))}
          </ul>
        ) : (
          <p className="py-1 text-sm text-muted-foreground">
            {getUpcomingEmptyLabel(isLoading, isError, days)}
          </p>
        )}
      </section>

      {monthProjection ? (
        <MonthEndForecast
          projection={monthProjection}
          isPrivacyMode={isPrivacyMode}
        />
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-x-3 border-t border-border/65 pt-1">
        {items.length > INITIAL_ROWS ? (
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
        ) : null}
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

function MonthEndForecast({
  projection,
  isPrivacyMode,
}: {
  projection: MonthProjection;
  isPrivacyMode: boolean;
}) {
  const pct =
    projection.projectedExpense > 0
      ? Math.min(
          100,
          Math.max(
            0,
            Math.round(
              (projection.actualExpense / projection.projectedExpense) * 100,
            ),
          ),
        )
      : 0;

  return (
    <section
      aria-label="Month-end spending forecast"
      className="space-y-3 rounded-lg border border-border/80 bg-muted/25 p-3"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
        <h3 className="text-xs font-semibold text-muted-foreground">
          Month-end spending
        </h3>
        <span className="text-xs text-muted-foreground">
          Projected from day {projection.daysElapsed} of{" "}
          {projection.daysInMonth}
        </span>
      </div>

      <dl className="grid grid-cols-3 gap-2">
        <div className="min-w-0">
          <dt className="text-[11px] font-medium text-muted-foreground">
            Projected total
          </dt>
          <dd className="mt-0.5">
            <CurrencyAmount
              amount={projection.projectedExpense}
              className="text-base font-semibold text-foreground sm:text-lg"
            />
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[11px] font-medium text-muted-foreground">
            Actual to date
          </dt>
          <dd className="mt-0.5">
            <CurrencyAmount
              amount={projection.actualExpense}
              className="text-base font-semibold text-foreground sm:text-lg"
            />
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[11px] font-medium text-muted-foreground">
            Projected remaining
          </dt>
          <dd className="mt-0.5">
            <CurrencyAmount
              amount={projection.projectedRemaining}
              className="text-base font-semibold text-foreground sm:text-lg"
            />
          </dd>
        </div>
      </dl>

      <div className="space-y-1">
        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
          <span>Actual vs projected</span>
          <span className="tabular-nums">
            {formatValueWithPrivacy(`${pct}%`, isPrivacyMode)}
          </span>
        </div>
        <div
          role="progressbar"
          aria-label={
            isPrivacyMode
              ? "Month-end spending progress hidden"
              : `Actual spending is ${pct}% of projected month-end spending`
          }
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={isPrivacyMode ? undefined : pct}
          className="h-2 overflow-hidden rounded-full bg-muted"
        >
          <div
            className="h-full rounded-full bg-primary transition-[width] duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      <div className="space-y-1 text-xs text-muted-foreground">
        {projection.avgMonthlyExpense > 0 ? (
          <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
            <span>
              vs{" "}
              {projection.benchmarkMonths > 0
                ? `${projection.benchmarkMonths}-mo avg`
                : "historical avg"}
            </span>
            <ComparisonBadge
              change={percentChange(
                projection.projectedExpense,
                projection.avgMonthlyExpense,
              )}
              invertColor
              isPrivacyMode={isPrivacyMode}
              title={`Estimate vs completed-month average · baseline ${
                isPrivacyMode
                  ? formatValueWithPrivacy(
                      formatCurrency(projection.avgMonthlyExpense),
                      true,
                    )
                  : formatCurrency(projection.avgMonthlyExpense)
              }`}
            />
          </p>
        ) : null}
        <p className="flex flex-wrap items-center gap-x-1">
          <span>Pace</span>
          <span className="flex flex-wrap items-center">
            <CurrencyAmount amount={projection.dailyPace} />
            <span>
              /day for {projection.daysRemaining}{" "}
              {projection.daysRemaining === 1 ? "more day" : "more days"}
              {projection.committedRemaining
                ? ` · ${formatValueWithPrivacy(formatCurrency(projection.committedRemaining), isPrivacyMode)} committed (${projection.committedCount})`
                : ""}
            </span>
          </span>
        </p>
        <p className="text-[11px] text-muted-foreground/80">Estimate only.</p>
      </div>
    </section>
  );
}
