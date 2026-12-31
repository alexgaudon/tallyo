import { useQuery } from "@tanstack/react-query";
import {
  createFileRoute,
  useNavigate,
  useRouter,
  useSearch,
} from "@tanstack/react-router";
import { format, parseISO, startOfMonth } from "date-fns";
import { Plus } from "lucide-react";
import { useEffect, useMemo } from "react";
import type { DateRange } from "react-day-picker";
import { z } from "zod";
import {
  CashFlowPanel,
  IncomeFlowPanel,
  MerchantStatsPanel,
  MonthlyTrendSection,
  SpendCalendarPanel,
  SpendingBreakdownSection,
  TransactionStatsPanel,
  UpcomingSection,
} from "@/components/dashboard/dashboard-sections";
import { UnreviewedTransactionsBanner } from "@/components/dashboard/unreviewed-transactions-banner";
import DateRangePicker from "@/components/date-picker/date-range-picker";
import { TransactionsLens } from "@/components/layout/lens";
import { pageContentWidth, PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { useSession } from "@/lib/auth-client";
import { canvasOverviewQueryOptions } from "@/lib/canvas";
import { type ViewSearch, viewSearchSchema } from "@/lib/transaction-view";
import { cn, dateRangeToApiFormat } from "@/lib/utils";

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

function parseLensView(search: SearchParams): ViewSearch {
  return viewSearchSchema.parse({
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

  const rangeStartMonth = format(
    search.from ? parseISO(search.from) : new Date(),
    "yyyy-MM",
  );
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

  const lensView: ViewSearch = parseLensView(search);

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

        <CashFlowPanel
          data={data}
          isLoading={isLoading}
          previousTotals={previousTotals}
          previousRange={previousRange}
          openInsightsLens={openInsightsLens}
        />

        <div className="grid grid-cols-1 gap-4 sm:gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <UpcomingSection
            payAnchorDate={session?.settings?.payAnchorDate}
            monthProjection={stats?.stats.monthProjection ?? null}
          />
          <MonthlyTrendSection openInsightsLens={openInsightsLens} />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:gap-6 xl:grid-cols-2">
          <SpendingBreakdownSection
            data={data}
            range={range}
            stats={stats}
            previousCategories={previousCategories}
            isLoading={isLoading}
            openInsightsLens={openInsightsLens}
          />
          <IncomeFlowPanel
            data={data}
            range={range}
            isLoading={isLoading}
            openInsightsLens={openInsightsLens}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:gap-6 md:grid-cols-2 xl:grid-cols-3">
          <MerchantStatsPanel
            data={data}
            range={range}
            stats={stats}
            previousMerchants={previousMerchants}
            isLoading={isLoading}
            previousLabel={previousLabel}
            openInsightsLens={openInsightsLens}
          />
          <TransactionStatsPanel
            data={data}
            range={range}
            isLoading={isLoading}
            openInsightsLens={openInsightsLens}
          />
          <SpendCalendarPanel
            rangeStartMonth={rangeStartMonth}
            openInsightsLens={openInsightsLens}
          />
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
