import { barY, defineChart, group, ruleY } from "@tanstack/charts";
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
  /** Placeholder height so missing months render a restrained dashed stub. */
  displayAmount: number;
  partial: boolean;
  missing: boolean;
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
 * Income-vs-expenses bars over the last N calendar months. Missing months are
 * outlined placeholders rather than zero bars, the current month is marked
 * month-to-date, and clicking a bar opens that month and side in the lens.
 */
export function MonthlyTrend({
  months,
  onMonthSelect,
}: {
  months: 6 | 12;
  onMonthSelect?: (monthKey: string, side: "income" | "expense") => void;
}) {
  const { setContainer, height } = useChartHeight();
  const { data: session } = useSession();
  const isPrivacyMode = session?.settings?.isPrivacyMode ?? false;
  const { data, isLoading } = useQuery(
    orpc.dashboard.getMonthlyTrend.queryOptions({ input: { months } }),
  );

  const monthData = useMemo(() => data?.months ?? [], [data]);
  const rows = useMemo<TrendRow[]>(() => {
    const maxAmount = Math.max(
      0,
      ...monthData.flatMap((m) => [m.income, m.expenses]),
    );
    const placeholder = maxAmount > 0 ? Math.max(maxAmount * 0.018, 1) : 1;
    return monthData.flatMap((m) => [
      {
        monthKey: m.month,
        month: m.label,
        series: "Income" as const,
        amount: m.income,
        displayAmount: m.hasData ? m.income : placeholder,
        partial: m.isPartial,
        missing: !m.hasData,
      },
      {
        monthKey: m.month,
        month: m.label,
        series: "Expenses" as const,
        amount: m.expenses,
        displayAmount: m.hasData ? m.expenses : placeholder,
        partial: m.isPartial,
        missing: !m.hasData,
      },
    ]);
  }, [monthData]);

  const hasPartialMonth = monthData.some((m) => m.isPartial);
  const hasMissingMonth = monthData.some((m) => !m.hasData);
  const isEmpty = !data || monthData.every((m) => !m.hasData);

  const completedExpenseMonths = monthData.filter(
    (m) => !m.isPartial && m.hasExpenseData,
  );
  const avgExpense =
    completedExpenseMonths.length >= 2
      ? Math.round(
          completedExpenseMonths.reduce((sum, m) => sum + m.expenses, 0) /
            completedExpenseMonths.length,
        )
      : null;

  const definition = useMemo(() => {
    if (rows.length === 0) return null;

    // The band domain is fixed so month order survives any row reordering.
    const monthOrder = monthData.map((m) => m.label);

    return defineChart({
      marks: [
        ...(avgExpense
          ? [
              ruleY([avgExpense], {
                stroke: "var(--muted-foreground)",
                strokeOpacity: 0.55,
                strokeWidth: 1,
                strokeDasharray: "4 4",
              }),
            ]
          : []),
        barY(rows, {
          x: "month",
          y: "displayAmount",
          z: "series",
          color: "series",
          fill: (datum) => {
            if (datum.missing) return "transparent";
            const fill = datum.series === "Income" ? incomeFill : expenseFill;
            return datum.partial
              ? `color-mix(in srgb, ${fill} 45%, var(--card))`
              : fill;
          },
          stroke: (datum) => {
            if (datum.missing) return "var(--muted-foreground)";
            if (datum.partial)
              return datum.series === "Income"
                ? "var(--savings)"
                : "var(--foreground)";
            return "transparent";
          },
          strokeOpacity: 1,
          strokeWidth: 1,
          strokeDasharray: (datum) =>
            datum.missing ? "3 3" : datum.partial ? "4 3" : "0",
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
          const month = monthData.find((m) => m.month === point.datum.monthKey);
          const title = format(
            parseISO(`${point.datum.monthKey}-01`),
            "MMMM yyyy",
          );
          if (!month?.hasData) {
            return {
              title: `${title} · No reviewed data`,
              color: "var(--muted-foreground)",
              rows: [
                {
                  label: "Coverage",
                  value: "No reviewed transactions in insights",
                },
              ],
            };
          }
          const completeness = month.isPartial
            ? "Month to date (incomplete)"
            : "Complete month";
          return {
            title: month.isPartial ? `${title} · Month to date` : title,
            color: point.color,
            rows: [
              {
                label: "Income",
                value: `${formatValueWithPrivacy(
                  formatCurrency(month.income),
                  isPrivacyMode,
                )}`,
              },
              {
                label: "Expenses",
                value: `${formatValueWithPrivacy(
                  formatCurrency(month.expenses),
                  isPrivacyMode,
                )}`,
              },
              {
                label: "Net cash flow",
                value: `${formatValueWithPrivacy(
                  formatCurrency(month.income - month.expenses),
                  isPrivacyMode,
                )}`,
              },
              { label: "Period", value: completeness },
            ],
          };
        },
      },
    });
  }, [rows, monthData, avgExpense, isPrivacyMode]);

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
                className="size-2.5 rounded-sm border border-dashed border-foreground/60"
              />
              Month to date
            </span>
          ) : null}
          {hasMissingMonth ? (
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden
                className="size-2.5 rounded-sm border border-dashed border-muted-foreground/70"
              />
              No reviewed data
            </span>
          ) : null}
          {avgExpense ? (
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden
                className="h-0 w-4 border-t border-dashed border-muted-foreground/70"
              />
              Avg monthly spend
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
              className={onMonthSelect ? "cursor-pointer" : undefined}
              onSelect={(point) => {
                if (!point || !onMonthSelect || point.datum.missing) return;
                onMonthSelect(
                  point.datum.monthKey,
                  point.datum.series === "Income" ? "income" : "expense",
                );
              }}
            />
          </div>
        </div>
      ) : null}
    </ChartFrame>
  );
}
