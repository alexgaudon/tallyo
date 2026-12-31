import { endOfMonth, format, parseISO } from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { CategoryPieChart } from "@/components/dashboard/category-pie-chart";
import {
  DashboardPanel,
  SegmentedControl,
} from "@/components/dashboard/dashboard-controls";
import { IncomeExpenseSankey } from "@/components/dashboard/income-expense-sankey";
import { MerchantStats } from "@/components/dashboard/merchant-stats";
import { MonthlyTrend } from "@/components/dashboard/monthly-trend";
import { PaydayPill } from "@/components/dashboard/payday-pill";
import { SpendCalendar } from "@/components/dashboard/spend-calendar";
import { Stats } from "@/components/dashboard/stats";
import { TransactionStats } from "@/components/dashboard/transaction-stats";
import { UpcomingPanel } from "@/components/dashboard/upcoming-panel";
import { Button } from "@/components/ui/button";
import { ChartFrame } from "@/components/ui/chart-frame";
import type { ComparisonBasis } from "@/lib/period-comparison";
import { shiftMonth } from "@/lib/spend-calendar";
import type { ViewSearch } from "@/lib/transaction-view";
import { orpc } from "@/utils/orpc";

export type CanvasData = Awaited<
  ReturnType<typeof orpc.dashboard.getCanvasOverview.call>
>;
type PeriodComparison = NonNullable<CanvasData["periodComparison"]>;
export type OpenInsightsLens = (
  title: string,
  view: Partial<ViewSearch> & { transaction?: string },
  opts?: { withRange?: boolean },
) => void;
interface Range {
  from?: string;
  to?: string;
}

export function CashFlowPanel({
  data,
  isLoading,
  previousTotals,
  previousRange,
  openInsightsLens,
}: {
  data: CanvasData | undefined;
  isLoading: boolean;
  previousTotals: PeriodComparison["totals"] | null;
  previousRange: PeriodComparison["previousRange"] | null | undefined;
  openInsightsLens: OpenInsightsLens;
}) {
  const [comparisonBasis, setComparisonBasis] =
    useState<ComparisonBasis>("average");
  const stats = data?.stats;
  return (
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
  );
}

export function UpcomingSection({
  payAnchorDate,
  monthProjection,
}: {
  payAnchorDate?: string | null;
  monthProjection: CanvasData["stats"]["stats"]["monthProjection"] | null;
}) {
  const [upcomingDays, setUpcomingDays] = useState<7 | 14 | 30>(14);
  return (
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
          onChange={(value) => setUpcomingDays(Number(value) as 7 | 14 | 30)}
        />
      }
    >
      <div className="space-y-4">
        {payAnchorDate ? <PaydayPill anchorDate={payAnchorDate} /> : null}
        <UpcomingPanel
          key={upcomingDays}
          days={upcomingDays}
          monthProjection={monthProjection}
        />
      </div>
    </DashboardPanel>
  );
}

export function MonthlyTrendSection({
  openInsightsLens,
}: {
  openInsightsLens: OpenInsightsLens;
}) {
  const [trendMonths, setTrendMonths] = useState<6 | 12>(6);
  return (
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
  );
}

export function SpendingBreakdownSection({
  data,
  range,
  stats,
  previousCategories,
  isLoading,
  openInsightsLens,
}: {
  data: CanvasData | undefined;
  range: Range;
  stats: CanvasData["stats"] | undefined;
  previousCategories: PeriodComparison["categories"];
  isLoading: boolean;
  openInsightsLens: OpenInsightsLens;
}) {
  const [showIncome, setShowIncome] = useState(false);
  const [percentMode, setPercentMode] = useState<"income" | "spending">(
    "income",
  );
  const categoryData = showIncome
    ? data?.incomeCategoryData
    : data?.categoryData;
  return (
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
  );
}

export function IncomeFlowPanel({
  data,
  range,
  isLoading,
  openInsightsLens,
}: {
  data: CanvasData | undefined;
  range: Range;
  isLoading: boolean;
  openInsightsLens: OpenInsightsLens;
}) {
  return (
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
              openInsightsLens(label, { categories, side: "expense" })
            }
          />
        ) : null}
      </ChartFrame>
    </DashboardPanel>
  );
}

export function MerchantStatsPanel({
  data,
  range,
  stats,
  previousMerchants,
  isLoading,
  previousLabel,
  openInsightsLens,
}: {
  data: CanvasData | undefined;
  range: Range;
  stats: CanvasData["stats"] | undefined;
  previousMerchants: PeriodComparison["merchants"];
  isLoading: boolean;
  previousLabel: string;
  openInsightsLens: OpenInsightsLens;
}) {
  return (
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
  );
}

export function TransactionStatsPanel({
  data,
  range,
  isLoading,
  openInsightsLens,
}: {
  data: CanvasData | undefined;
  range: Range;
  isLoading: boolean;
  openInsightsLens: OpenInsightsLens;
}) {
  return (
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
  );
}

export function SpendCalendarPanel({
  rangeStartMonth,
  openInsightsLens,
}: {
  rangeStartMonth: string;
  openInsightsLens: OpenInsightsLens;
}) {
  const [calendarMonth, setCalendarMonth] = useState(rangeStartMonth);
  const [homedMonth, setHomedMonth] = useState(rangeStartMonth);
  if (rangeStartMonth !== homedMonth) {
    setHomedMonth(rangeStartMonth);
    setCalendarMonth(rangeStartMonth);
  }
  return (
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
            onClick={() => setCalendarMonth(shiftMonth(calendarMonth, -1))}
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
  );
}
