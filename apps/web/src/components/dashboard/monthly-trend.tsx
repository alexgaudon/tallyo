import { barY, defineChart, group } from "@tanstack/charts";
import { scaleBand } from "@tanstack/charts/scales/band";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { Chart } from "@tanstack/charts/react";
import { tooltip } from "@tanstack/charts/tooltip";
import { useQuery } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { useMemo } from "react";
import { ChartFrame } from "@/components/ui/chart-frame";
import { useSession } from "@/lib/auth-client";
import { formatCurrency, formatValueWithPrivacy } from "@/lib/utils";
import { orpc } from "@/utils/orpc";

/** Long-form row per month and series; grouped bars consume one row each. */
interface TrendRow {
  monthKey: string;
  month: string;
  series: "Income" | "Expenses";
  amount: number;
}

const CHART_HEIGHT = 260;

const compactCurrency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 1,
});

/**
 * Income-vs-expenses bars over the last N calendar months. The current month
 * is month-to-date; its lower bar is expected and the legend says so.
 */
export function MonthlyTrend({ months }: { months: 6 | 12 }) {
  const { data: session } = useSession();
  const isPrivacyMode = session?.settings?.isPrivacyMode ?? false;
  const { data, isLoading } = useQuery(
    orpc.dashboard.getMonthlyTrend.queryOptions({ input: { months } }),
  );

  const rows = useMemo<TrendRow[]>(
    () =>
      (data?.months ?? []).flatMap((m) => [
        {
          monthKey: m.month,
          month: m.label,
          series: "Income" as const,
          amount: m.income,
        },
        {
          monthKey: m.month,
          month: m.label,
          series: "Expenses" as const,
          amount: m.expenses,
        },
      ]),
    [data],
  );

  const hasPartialMonth = data?.months.some((m) => m.isPartial) ?? false;
  const isEmpty =
    !data || data.months.every((m) => m.income === 0 && m.expenses === 0);

  const definition = useMemo(() => {
    if (rows.length === 0) return null;

    // The band domain is fixed so month order survives any row reordering.
    const monthOrder = (data?.months ?? []).map((m) => m.label);

    return defineChart({
      marks: [
        barY(rows, {
          x: "month",
          y: "amount",
          z: "series",
          color: "series",
          layout: group(),
          inset: 1,
          radius: { end: 3 },
          key: (datum) => `${datum.monthKey}:${datum.series}`,
        }),
      ],
      scales: {
        x: {
          scale: () =>
            scaleBand<string>()
              .domain(monthOrder)
              .padding(0.24)
              .paddingOuter(0.08),
        },
        y: {
          scale: scaleLinear,
          nice: true,
          grid: true,
          axis: {
            ticks: {
              format: (value: number) =>
                `${formatValueWithPrivacy(compactCurrency.format(value / 100), isPrivacyMode)}`,
            },
          },
        },
      },
      color: {
        domain: ["Income", "Expenses"],
        range: ["var(--income)", "var(--expense)"],
      },
      tooltip: {
        use: tooltip,
        content: (points) => {
          const point = points[0];
          if (!point) return { rows: [] };
          const title = format(
            parseISO(`${point.datum.monthKey}-01`),
            "MMMM yyyy",
          );
          const rowsForMonth = points.map((p) => ({
            label: p.datum.series,
            value: `${formatValueWithPrivacy(formatCurrency(p.datum.amount), isPrivacyMode)}`,
          }));
          return {
            title,
            color: point.color,
            rows: rowsForMonth,
          };
        },
      },
    });
  }, [rows, data, isPrivacyMode]);

  return (
    <ChartFrame
      isLoading={isLoading}
      isEmpty={isEmpty}
      emptyTitle="No trend data yet"
      emptyDescription="Monthly income and expense bars appear once you have reviewed transactions."
      legend={
        <>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-income" />
            Income
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-expense" />
            Expenses
          </span>
          {hasPartialMonth ? (
            <span className="text-muted-foreground/70">
              The current month is month-to-date
            </span>
          ) : null}
        </>
      }
    >
      {definition ? (
        <Chart
          definition={definition}
          height={CHART_HEIGHT}
          ariaLabel="Monthly income and expenses trend"
        />
      ) : null}
    </ChartFrame>
  );
}
