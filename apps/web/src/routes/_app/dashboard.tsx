import { useQuery } from "@tanstack/react-query";
import {
  createFileRoute,
  useNavigate,
  useRouter,
  useSearch,
} from "@tanstack/react-router";
import { endOfMonth, format, parseISO, startOfMonth } from "date-fns";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { DateRange } from "react-day-picker";
import { z } from "zod";
import { CategoryPieChart } from "@/components/dashboard/category-pie-chart";
import { IncomeExpenseSankey } from "@/components/dashboard/income-expense-sankey";
import { MerchantStats } from "@/components/dashboard/merchant-stats";
import { MonthlyTrend } from "@/components/dashboard/monthly-trend";
import { PaydayPill } from "@/components/dashboard/payday-pill";
import { SpendCalendar } from "@/components/dashboard/spend-calendar";
import { Stats } from "@/components/dashboard/stats";
import { TransactionStats } from "@/components/dashboard/transaction-stats";
import { UnreviewedTransactionsBanner } from "@/components/dashboard/unreviewed-transactions-banner";
import { UpcomingPanel } from "@/components/dashboard/upcoming-panel";
import DateRangePicker from "@/components/date-picker/date-range-picker";
import { TransactionsLens } from "@/components/layout/lens";
import { pageContentWidth, PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { ChartFrame } from "@/components/ui/chart-frame";
import { Panel, type PanelProps } from "@/components/ui/panel";
import { useSession } from "@/lib/auth-client";
import { canvasOverviewQueryOptions } from "@/lib/canvas";
import { type ComparisonBasis } from "@/lib/period-comparison";
import { type ViewSearch, viewSearchSchema } from "@/lib/transaction-view";
import { cn, dateRangeToApiFormat } from "@/lib/utils";
import { shiftMonth } from "@/lib/spend-calendar";

const lensFilterSchema = {
  categories: z.array(z.string()).optional(),
  merchants: z.array(z.string()).optional(),
  transactionId: z.string().optional(),
  q: z.string().optional(),
  review: z.enum(["all", "reviewed", "unreviewed"]).optional(),
  noMerchant: z.boolean().optional(),
  side: z.enum(["all", "income", "expense"]).optional(),
  min: z.coerce.number().optional(),
  max: z.coerce.number().optional(),
  sort: z.enum(["date", "amount"]).optional(),
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
};

const searchSchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
  // A drill-down lens lives in the URL so it can be shared, and so the browser
  // Back button dismisses it.
  lens: z.enum(["transactions"]).optional(),
  lensTitle: z.string().optional(),
  lensScope: z.literal("insights").optional(),
  // Detail drawer record; UI-only, so the canvas loader ignores it.
  transaction: z
    .union([z.string(), z.number()])
    .transform((value) => String(value))
    .optional(),
  ...lensFilterSchema,
});

type SearchParams = z.infer<typeof searchSchema>;

/**
 * The canvas range is URL-owned: an explicit `from` + `to` pair when present,
 * otherwise the current month-to-date — the classic dashboard default.
 */
function toDateRange(search: SearchParams): DateRange {
  if (search.from && search.to) {
    return { from: parseISO(search.from), to: parseISO(search.to) };
  }
  return { from: startOfMonth(new Date()), to: new Date() };
}

function formatRangeLabel(range: {
  from?: string | null;
  to?: string | null;
}): string | null {
  if (!range.from || !range.to) return null;
  const from = parseISO(range.from);
  const to = parseISO(range.to);
  if (range.from === range.to) return format(from, "MMM d, yyyy");
  const sameYear = from.getFullYear() === to.getFullYear();
  return `${format(from, sameYear ? "MMM d" : "MMM d, yyyy")} – ${format(to, "MMM d, yyyy")}`;
}

export const Route = createFileRoute("/_app/dashboard")({
  validateSearch: searchSchema,
  // Only the range feeds the canvas query; lens params must not refetch it.
  loaderDeps: ({ search }) => ({ from: search.from, to: search.to }),
  loader: ({ context: { queryClient }, deps }) =>
    queryClient.ensureQueryData(
      canvasOverviewQueryOptions(dateRangeToApiFormat(toDateRange(deps))),
    ),
  component: RouteComponent,
});

function RouteComponent() {
  const { data: session } = useSession();
  const navigate = useNavigate();
  const router = useRouter();
  const search = useSearch({ from: "/_app/dashboard" });
  const [showIncome, setShowIncome] = useState(false);
  // Legend percent denominator for the spending breakdown, expenses mode.
  const [percentMode, setPercentMode] = useState<"income" | "spending">(
    "income",
  );
  // Window length for the monthly trend panel.
  const [trendMonths, setTrendMonths] = useState<6 | 12>(6);
  // Horizon for the upcoming recurring panel; independent of the canvas range.
  const [upcomingDays, setUpcomingDays] = useState<7 | 14 | 30>(14);
  // Baseline the cash-flow KPIs compare against, as the old period-insights
  // widget did: typical results, or the immediately preceding period.
  const [comparisonBasis, setComparisonBasis] =
    useState<ComparisonBasis>("average");
  // The spend calendar browses its own months, but it is anchored to the
  // month the canvas range starts in: changing the date range re-homes the
  // calendar there. Adjusting state during render (per the React docs,
  // instead of an effect) so the re-home never flashes the previous month.
  const rangeStartMonth = format(
    search.from ? parseISO(search.from) : new Date(),
    "yyyy-MM",
  );
  const [calendarMonth, setCalendarMonth] = useState(rangeStartMonth);
  const [homedMonth, setHomedMonth] = useState(rangeStartMonth);
  if (rangeStartMonth !== homedMonth) {
    setHomedMonth(rangeStartMonth);
    setCalendarMonth(rangeStartMonth);
  }

  const dateRange = useMemo(
    () => toDateRange(search),
    [search.from, search.to],
  );
  const range = useMemo(() => dateRangeToApiFormat(dateRange), [dateRange]);

  // The loader primes this exact key, so the first render is already warm.
  const { data, isLoading } = useQuery(canvasOverviewQueryOptions(range));

  useEffect(() => {
    // Warm only the route code after the dashboard has had time to paint.
    // Touch navigation gets this head start without running the ledger loader.
    let idleCallback: number | undefined;
    const preload = () => {
      void router
        .loadRouteChunk(router.routesById["/_app/transactions"])
        ?.catch(() => {
          // Navigation still handles a failed chunk load through the route boundary.
        });
    };
    const delay = window.setTimeout(() => {
      if (window.requestIdleCallback) {
        idleCallback = window.requestIdleCallback(preload);
      } else {
        preload();
      }
    }, 500);
    return () => {
      window.clearTimeout(delay);
      if (idleCallback !== undefined) window.cancelIdleCallback(idleCallback);
    };
  }, [router]);

  const stats = data?.stats;
  const categoryData = showIncome
    ? data?.incomeCategoryData
    : data?.categoryData;
  const previousCategories = data?.periodComparison?.categories ?? [];
  const previousMerchants = data?.periodComparison?.merchants ?? [];
  const previousTotals = data?.periodComparison?.totals ?? null;
  const previousRange = data?.periodComparison?.previousRange ?? null;
  const previousLabel =
    formatRangeLabel(previousRange ?? {}) ?? "previous period";

  /**
   * Drill-downs open a lens over the canvas. The lens is URL state — opening,
   * filtering, and paging all write search params — so it is deep-linkable and
   * Back dismisses it. The view is scoped to the canvas range by default.
   */
  const openTransactionsLens = (
    title: string,
    view: Partial<ViewSearch> & { transaction?: string },
    opts?: { withRange?: boolean; scope?: "insights" },
  ) => {
    const withRange = opts?.withRange ?? true;
    void navigate({
      to: "/dashboard",
      search: {
        from: withRange ? range.from : undefined,
        to: withRange ? range.to : undefined,
        lens: "transactions" as const,
        lensTitle: title,
        lensScope: opts?.scope,
        ...view,
      },
      // The lens overlays the canvas; the page behind must not move.
      resetScroll: false,
    });
  };

  /** Widget drill-downs all use the same reviewed-insights scope as the canvas. */
  const openInsightsLens = (
    title: string,
    view: Partial<ViewSearch> & { transaction?: string },
    opts?: { withRange?: boolean },
  ) =>
    openTransactionsLens(
      title,
      { review: "reviewed", ...view },
      { withRange: opts?.withRange, scope: "insights" },
    );

  const closeLens = () => {
    navigate({
      to: "/dashboard",
      search: { from: search.from, to: search.to },
      replace: true,
      resetScroll: false,
    });
  };

  const handleLensViewChange = (next: ViewSearch) => {
    return navigate({
      to: "/dashboard",
      search: (prev) => ({
        ...prev,
        categories: next.categories,
        merchants: next.merchants,
        transactionId: next.transactionId,
        q: next.q,
        review: next.review,
        noMerchant: next.noMerchant,
        side: next.side,
        min: next.min,
        max: next.max,
        sort: next.sort,
        page: next.page,
        pageSize: next.pageSize,
      }),
      replace: true,
      resetScroll: false,
    });
  };

  const lensView: ViewSearch = viewSearchSchema.parse({
    from: search.from,
    to: search.to,
    categories: search.categories,
    merchants: search.merchants,
    transactionId: search.transactionId,
    q: search.q,
    review: search.review,
    noMerchant: search.noMerchant,
    side: search.side,
    min: search.min,
    max: search.max,
    sort: search.sort,
    page: search.page,
    pageSize: search.pageSize,
  });

  const handleDateRangeChange = (newDateRange: DateRange | undefined) => {
    navigate({
      to: "/dashboard",
      search: {
        from: newDateRange?.from
          ? format(newDateRange.from, "yyyy-MM-dd")
          : undefined,
        to: newDateRange?.to
          ? format(newDateRange.to, "yyyy-MM-dd")
          : undefined,
      } as SearchParams,
      // Changing the range swaps the canvas in place without moving the reader.
      resetScroll: false,
    });
  };

  return (
    <div className="min-h-full overflow-x-clip">
      <PageHeader
        title="Dashboard"
        stackOnMobile
        sticky
        actions={
          <div className="flex w-full flex-col items-stretch gap-2 sm:w-auto sm:flex-row sm:items-center">
            <div className="w-full sm:w-auto">
              <DateRangePicker
                value={dateRange}
                onRangeChange={handleDateRangeChange}
                className="w-full"
              />
            </div>
            <Button
              onClick={() =>
                navigate({ to: "/transactions", search: { create: true } })
              }
              className="w-full shrink-0 sm:w-auto"
            >
              <Plus className="w-4 h-4 sm:mr-1.5" />
              <span>Add transaction</span>
            </Button>
          </div>
        }
      />

      <div
        className={cn(pageContentWidth, "space-y-4 py-5 sm:space-y-6 sm:py-6")}
      >
        <UnreviewedTransactionsBanner
          count={session?.meta?.unreviewedTransactionCount ?? 0}
          onReviewClick={() =>
            openTransactionsLens(
              "Transactions to review",
              { review: "unreviewed" },
              { withRange: false },
            )
          }
        />

        {/* Row 1 — how the period reads at a glance. The standalone period
            insights widget is gone: every KPI carries its own comparison
            badge, so each number sits next to its context. */}
        <DashboardPanel
          title="Cash flow overview"
          className="gap-2 py-3 sm:py-3"
          actions={
            previousTotals ? (
              <SegmentedControl
                value={comparisonBasis}
                options={[
                  { value: "average", label: "vs Average" },
                  { value: "previous", label: "vs Previous period" },
                ]}
                onChange={setComparisonBasis}
              />
            ) : undefined
          }
        >
          <ChartFrame
            isLoading={isLoading}
            isEmpty={!stats?.stats.totalTransactions}
            emptyTitle="No activity yet"
            emptyDescription="Add transactions to see your income and spending."
          >
            <Stats
              data={stats}
              previous={previousTotals}
              previousRange={previousRange}
              basis={comparisonBasis}
              onMetricSelect={(side, title) => {
                const categories = [
                  ...new Set(
                    [
                      ...(side !== "expense"
                        ? (data?.incomeCategoryData ?? [])
                        : []),
                      ...(side !== "income" ? (data?.categoryData ?? []) : []),
                    ].map(({ category }) => category.id),
                  ),
                ];
                if (categories.length)
                  openInsightsLens(title, { side, categories });
              }}
              selectable={{
                income: !!data?.incomeCategoryData.length,
                expense: !!data?.categoryData.length,
                all: !!(
                  data?.incomeCategoryData.length || data?.categoryData.length
                ),
              }}
            />
          </ChartFrame>
        </DashboardPanel>

        {/* Row 2 — performance and forecasting. The trend claims ~60% and
            the upcoming forecast ~40%. Upcoming leads the DOM so the mobile
            stack keeps it above the trend; the explicit column starts swap
            them back at lg. */}
        <div className="grid grid-cols-1 gap-4 sm:gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <DashboardPanel
            title="Upcoming"
            description={`Recurring forecast from today, next ${upcomingDays} days`}
            className="xl:col-start-2 xl:row-start-1"
            actions={
              <SegmentedControl
                value={String(upcomingDays)}
                options={[
                  { value: "7", label: "7 days" },
                  { value: "14", label: "14 days" },
                  { value: "30", label: "30 days" },
                ]}
                onChange={(value) =>
                  setUpcomingDays(Number(value) as 7 | 14 | 30)
                }
              />
            }
          >
            <div className="space-y-4">
              {session?.settings?.payAnchorDate ? (
                <PaydayPill anchorDate={session.settings.payAnchorDate} />
              ) : null}
              <UpcomingPanel
                key={upcomingDays}
                days={upcomingDays}
                monthProjection={stats?.stats.monthProjection ?? null}
              />
            </div>
          </DashboardPanel>

          <DashboardPanel
            title="Monthly trend"
            description={`Last ${trendMonths} months through ${format(new Date(), "MMM d, yyyy")}`}
            className="xl:col-start-1 xl:row-start-1"
            actions={
              <SegmentedControl
                value={String(trendMonths)}
                options={[
                  { value: "6", label: "6 months" },
                  { value: "12", label: "12 months" },
                ]}
                onChange={(value) => setTrendMonths(Number(value) as 6 | 12)}
              />
            }
          >
            <MonthlyTrend
              months={trendMonths}
              onMonthSelect={(monthKey, side) => {
                const start = parseISO(`${monthKey}-01`);
                const end = endOfMonth(start);
                const today = new Date();
                const cappedEnd = end > today ? today : end;
                openInsightsLens(
                  `${format(start, "MMMM yyyy")} ${side}`,
                  {
                    from: format(start, "yyyy-MM-dd"),
                    to: format(cappedEnd, "yyyy-MM-dd"),
                    side,
                  },
                  { withRange: false },
                );
              }}
            />
          </DashboardPanel>
        </div>

        {/* Row 3 — where the money went: two complementary breakdowns of the
            same period, side by side. */}
        <div className="grid grid-cols-1 gap-4 sm:gap-6 xl:grid-cols-2">
          <DashboardPanel
            title="Spending breakdown"
            actions={
              <>
                <SegmentedControl
                  value={showIncome ? "income" : "expenses"}
                  options={[
                    { value: "expenses", label: "Expenses" },
                    { value: "income", label: "Income" },
                  ]}
                  onChange={(value) => setShowIncome(value === "income")}
                />
                {!showIncome && (
                  <SegmentedControl
                    value={percentMode}
                    options={[
                      { value: "income", label: "% of income" },
                      { value: "spending", label: "% of spending" },
                    ]}
                    onChange={setPercentMode}
                  />
                )}
              </>
            }
          >
            <ChartFrame
              isLoading={isLoading}
              isEmpty={!categoryData?.length}
              className="h-full"
              emptyTitle={showIncome ? "No income data" : "No category data"}
              emptyDescription={
                showIncome
                  ? "Add income transactions to see an income breakdown."
                  : "Add transactions to see a spending breakdown."
              }
            >
              {categoryData ? (
                <CategoryPieChart
                  data={categoryData}
                  previous={showIncome ? undefined : previousCategories}
                  from={range.from}
                  to={range.to}
                  embedded
                  percentBasis={
                    !showIncome && percentMode === "income"
                      ? {
                          total: stats?.stats.totalIncome ?? 0,
                          label: "of income",
                        }
                      : undefined
                  }
                  onCategorySelect={(categories, label) =>
                    openInsightsLens(label, {
                      categories,
                      side: showIncome ? "income" : "expense",
                    })
                  }
                />
              ) : null}
            </ChartFrame>
          </DashboardPanel>

          <DashboardPanel title="Income flow">
            <ChartFrame
              isLoading={isLoading}
              isEmpty={!data?.sankeyData.totalIncome}
              emptyTitle="No income data"
              emptyDescription="Add income transactions to see your income flow."
            >
              {data ? (
                <IncomeExpenseSankey
                  data={data.sankeyData}
                  from={range.from}
                  to={range.to}
                  onCategorySelect={(categories, label) =>
                    openInsightsLens(label, {
                      categories,
                      side: "expense",
                    })
                  }
                />
              ) : null}
            </ChartFrame>
          </DashboardPanel>
        </div>

        {/* Row 4 — transaction-level insights. Equal thirds at xl; at md the
            two lists pair up and the spend calendar spans the row (its grid
            caps its own width and centers, so the wide cell is breathing
            room, not a stretched chart). */}
        <div className="grid grid-cols-1 gap-4 sm:gap-6 md:grid-cols-2 xl:grid-cols-3">
          <DashboardPanel title="Top merchants">
            <ChartFrame
              isLoading={isLoading}
              isEmpty={!data?.merchantStats.length}
              emptyTitle="No merchant data"
              emptyDescription="Merchant breakdown will appear once you have transactions with merchants."
            >
              <MerchantStats
                data={data?.merchantStats}
                previous={previousMerchants}
                totalSpending={Math.abs(stats?.stats.totalExpenses ?? 0)}
                from={range.from}
                to={range.to}
                comparisonLabel={`vs ${previousLabel}`}
                onMerchantSelect={(merchantId, title) =>
                  openInsightsLens(title, {
                    merchants: [merchantId],
                    side: "expense",
                  })
                }
                onViewAll={() =>
                  openInsightsLens("Merchant spending", {
                    side: "expense",
                    sort: "amount",
                  })
                }
              />
            </ChartFrame>
          </DashboardPanel>

          <DashboardPanel title="Largest transactions">
            <ChartFrame
              isLoading={isLoading}
              isEmpty={!data?.transactionStats.length}
              emptyTitle="No transaction data"
              emptyDescription="Largest transactions will appear once you have reviewed transactions."
            >
              <TransactionStats
                data={data?.transactionStats}
                from={range.from}
                to={range.to}
                onTransactionSelect={(transactionId, title) =>
                  openInsightsLens(title, {
                    transactionId,
                    transaction: transactionId,
                  })
                }
                onViewAll={() =>
                  openInsightsLens("Largest transactions", {
                    side: "expense",
                    sort: "amount",
                  })
                }
              />
            </ChartFrame>
          </DashboardPanel>

          <DashboardPanel
            title="Spend calendar"
            className="md:col-span-2 xl:col-span-1"
            actions={
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-11 sm:size-8"
                  aria-label="Previous month"
                  onClick={() =>
                    setCalendarMonth(shiftMonth(calendarMonth, -1))
                  }
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <span className="min-w-24 text-center text-sm font-medium whitespace-nowrap">
                  {format(parseISO(`${calendarMonth}-01`), "MMMM yyyy")}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-11 sm:size-8"
                  aria-label="Next month"
                  onClick={() => setCalendarMonth(shiftMonth(calendarMonth, 1))}
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            }
          >
            <SpendCalendar
              month={calendarMonth}
              onDateSelect={(date) =>
                openInsightsLens(
                  format(parseISO(date), "MMM d, yyyy"),
                  { from: date, to: date, side: "expense" },
                  { withRange: false },
                )
              }
            />
          </DashboardPanel>
        </div>
      </div>

      {search.lens === "transactions" ? (
        <TransactionsLens
          title={search.lensTitle ?? "Transactions"}
          view={lensView}
          scope={search.lensScope}
          description={
            search.lensScope === "insights"
              ? "Transactions included in the dashboard’s cash flow."
              : undefined
          }
          onViewChange={handleLensViewChange}
          onClose={closeLens}
        />
      ) : null}
    </div>
  );
}

function DashboardPanel(props: PanelProps) {
  return <Panel {...props} variant="dashboard" />;
}

/**
 * Small pill-style toggle used by the dashboard panel headers. Mirrors the
 * visual language of the Expenses/Income switch on the spending breakdown.
 */
function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex w-fit flex-wrap items-center gap-0.5 rounded-lg border border-border/70 bg-muted/40 p-0.5">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            "min-h-8 px-2.5 rounded-md cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-ring",
            value === option.value
              ? "bg-card text-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          <span className="text-xs font-medium">{option.label}</span>
        </button>
      ))}
    </div>
  );
}
