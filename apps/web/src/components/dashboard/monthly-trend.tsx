import { barY, defineChart, group } from "@tanstack/charts";
import { scaleBand } from "@tanstack/charts/scales/band";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { Chart } from "@tanstack/charts/react";
import { tooltip } from "@tanstack/charts/tooltip";
import { useQuery } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { useEffect, useMemo, useState } from "react";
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
  partial: boolean;
}

const CHART_HEIGHT = 272;
const incomeFill = "color-mix(in srgb, var(--savings) 78%, var(--card))";
const expenseFill = "color-mix(in srgb, var(--foreground) 48%, var(--card))";

function useChartHeight() {
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const [height, setHeight] = useState(CHART_HEIGHT);
  useEffect(() => {
    if (!container) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry)
        setHeight(
          Math.min(
            460,
            Math.max(CHART_HEIGHT, Math.floor(entry.contentRect.height)),
          ),
        );
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [container]);
  return { setContainer, height };
}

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
  const { setContainer, height } = useChartHeight();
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
          partial: m.isPartial,
        },
        {
          monthKey: m.month,
          month: m.label,
          series: "Expenses" as const,
          amount: m.expenses,
          partial: m.isPartial,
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
          fill: (datum) => {
            const fill = datum.series === "Income" ? incomeFill : expenseFill;
            return datum.partial
              ? `color-mix(in srgb, ${fill} 45%, var(--card))`
              : fill;
          },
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
          axis: {
            tickLabels: { fill: "var(--muted-foreground)", fontSize: 11 },
          },
        },
        y: {
          scale: scaleLinear,
          nice: true,
          grid: { stroke: "var(--border)", strokeWidth: 1 },
          axis: {
            tickLabels: { fill: "var(--muted-foreground)", fontSize: 11 },
            ticks: {
              format: (value: number) =>
                `${formatValueWithPrivacy(compactCurrency.format(value / 100), isPrivacyMode)}`,
            },
          },
        },
      },
      color: {
        domain: ["Income", "Expenses"],
        range: [incomeFill, expenseFill],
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
          const rowsForMonth = rows
            .filter((row) => row.monthKey === point.datum.monthKey)
            .map((row) => ({
              label: row.series,
              value: `${formatValueWithPrivacy(formatCurrency(row.amount), isPrivacyMode)}`,
            }));
          return {
            title: point.datum.partial ? `${title} · Month to date` : title,
            color: point.color,
            rows: rowsForMonth,
          };
        },
      },
    });
  }, [rows, data, isPrivacyMode]);

  return (
    <ChartFrame
      className="h-full"
      bodyClassName="flex min-h-0 flex-col"
      isLoading={isLoading}
      isEmpty={isEmpty}
      emptyTitle="No trend data yet"
      emptyDescription="Monthly income and expense bars appear once you have reviewed transactions."
      legend={
        <>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="size-2.5 rounded-sm"
              style={{ background: incomeFill }}
            />
            Income
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="size-2.5 rounded-sm"
              style={{ background: expenseFill }}
            />
            Expenses
          </span>
          {hasPartialMonth ? (
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden
                className="size-2.5 rounded-sm border border-current opacity-70"
              />
              Lighter bars: month to date
            </span>
          ) : null}
        </>
      }
    >
      {definition ? (
        <div
          ref={setContainer}
          className="relative min-h-[272px] max-h-[460px] flex-1"
        >
          <div className="absolute inset-x-0 top-0">
            <Chart
              definition={definition}
              height={height}
              ariaLabel="Monthly income and expenses trend"
            />
          </div>
        </div>
      ) : null}
    </ChartFrame>
  );
}
