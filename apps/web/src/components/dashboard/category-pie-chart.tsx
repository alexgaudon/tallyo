import {
  defineChart,
  type ChartInteractionController,
  type ChartRenderContext,
} from "@tanstack/charts";
import { focusGroupAngle, pie, polar, radialArc } from "@tanstack/charts/polar";
import type { PieDatum } from "@tanstack/charts/polar";
import { Chart } from "@tanstack/charts/react";
import { tooltip } from "@tanstack/charts/tooltip";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { CurrencyAmount } from "@/components/ui/currency-amount";
import { useSession } from "@/lib/auth-client";
import { getColorFromCategoryId } from "@/lib/chart-colors";
import { groupExpenseFlows } from "@/lib/income-flow";
import { formatCurrency, formatValueWithPrivacy } from "@/lib/utils";
import type {
  DashboardCategoryData,
  DashboardPeriodComparison,
} from "../../../../server/src/routers";
import { formatCategoryText } from "../categories/category-select";

interface ChartItem {
  id: string;
  value: number;
  label: string;
  color: string;
  count: number;
  categoryIds: string[];
}

const CHART_SIZE = 192;

export function CategoryPieChart({
  data,
  previous,
  from,
  to,
  embedded = false,
  onCategorySelect,
  percentBasis,
}: {
  data: DashboardCategoryData;
  previous?: DashboardPeriodComparison["categories"];
  from?: string;
  to?: string;
  embedded?: boolean;
  /** When provided, drill-down opens a lens instead of navigating away. */
  onCategorySelect?: (categoryIds: string[], label: string) => void;
  /**
   * Alternative legend percent denominator, e.g. period income for a
   * "% of income" reading. When omitted, percentages stay relative to the
   * breakdown total like the dashboard does today.
   */
  percentBasis?: {
    /** Positive denominator; zero or less renders an em dash instead of a %. */
    total: number;
    /** Short suffix after the percent, e.g. "of income". */
    label?: string;
  };
}) {
  const [activeItemId, setActiveItemId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const chartHostRef = useRef<HTMLElement | null>(null);
  const chartInteractionRef = useRef<ChartInteractionController<
    PieDatum<ChartItem>,
    number,
    number
  > | null>(null);
  const navigate = useNavigate();
  const { data: session } = useSession();
  const isPrivacyMode = session?.settings?.isPrivacyMode ?? false;

  const previousMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of previous ?? []) {
      map.set(item.categoryId, item.amount);
    }
    return map;
  }, [previous]);

  // Process all data - no grouping
  const chartData = useMemo<ChartItem[]>(() => {
    if (!data || data.length === 0) {
      return [];
    }

    // Sort by amount descending (largest first)
    const sortedData = [...data].sort(
      (a, b) => Math.abs(Number(b.amount)) - Math.abs(Number(a.amount)),
    );

    // Map to chart items, honoring the server's income/expense selection
    return sortedData
      .filter((item) => !item.category.hideFromInsights)
      .map((item) => ({
        id: item.category.id,
        value: Math.abs(Number(item.amount)),
        label: formatCategoryText(item.category),
        color: getColorFromCategoryId(item.category.id),
        count: item.count,
        categoryIds: [item.category.id],
      }));
  }, [data]);

  const groups = useMemo(() => {
    const leaves = new Map(chartData.map((item) => [item.id, item]));
    return groupExpenseFlows(
      data
        .filter((item) => !item.category.hideFromInsights)
        .map((item) => ({
          amount: Math.abs(Number(item.amount)),
          category: item.category,
        })),
    ).map((group) => ({
      id: `group:${group.id}`,
      label: group.label,
      value: group.amount,
      color: getColorFromCategoryId(group.id),
      categoryIds: group.categories.map(({ id }) => id),
      count: group.categories.reduce(
        (total, { id }) => total + (leaves.get(id)?.count ?? 0),
        0,
      ),
    }));
  }, [data, chartData]);

  const overview = useMemo(() => {
    if (groups.length <= 6) return groups;
    const other = groups.slice(5);
    return [
      ...groups.slice(0, 5),
      {
        id: "other",
        label: "Other",
        value: other.reduce((total, group) => total + group.value, 0),
        categoryIds: other.flatMap((group) => group.categoryIds),
        count: other.reduce((total, group) => total + group.count, 0),
        color: "var(--muted-foreground)",
      },
    ];
  }, [groups]);

  // Calculate total
  const totalAmount = useMemo(
    () => chartData.reduce((sum, item) => sum + item.value, 0),
    [chartData],
  );

  const handleChartRender = useCallback(
    (context: ChartRenderContext<PieDatum<ChartItem>, number, number>) => {
      chartHostRef.current = context.container;
      chartInteractionRef.current = context.interaction;
    },
    [],
  );

  // Clicking a slice pins the chart focus and tooltip. The chart only dismisses
  // a pinned focus through Escape while it owns keyboard focus, so a click
  // anywhere else would leave the slice (and the legend row) stuck selected.
  // Clear the pinned focus on outside clicks and Escape.
  useEffect(() => {
    const clearPinnedFocus = () => {
      chartInteractionRef.current?.setControlledFocus(null);
    };

    const handlePointerDown = (event: PointerEvent) => {
      const host = chartHostRef.current;
      if (host && event.target instanceof Node && host.contains(event.target)) {
        return;
      }
      clearPinnedFocus();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        clearPinnedFocus();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const handleCategoryClick = useCallback(
    (item: ChartItem) => {
      if (onCategorySelect) {
        onCategorySelect(item.categoryIds, item.label);
        return;
      }
      void navigate({
        to: "/transactions",
        search: { categories: item.categoryIds, from, to },
      });
    },
    [navigate, onCategorySelect, from, to],
  );

  // Allocate the chart data into angular slices
  const pieData = useMemo(
    () => pie(overview, { value: (item) => item.value }),
    [overview],
  );

  // Rebuild the definition whenever the active slice changes so the fill
  // accessor can fade non-active slices (radialArc has no declarative states).
  const definition = useMemo(
    () =>
      defineChart({
        // Charts require reserved cartesian scales even when unused.
        scales: { x: null, y: null },
        marks: [
          polar({
            inset: 4,
            radiusRatio: 0.96,
            // A pie carries its own geometry; no cartesian or polar scales.
            scales: { angle: null, radius: null },
            marks: [
              radialArc(pieData, {
                key: (datum) => datum.id,
                innerRadius: ({ radius }) => radius * 0.66,
                cornerRadius: 2,
                stroke: "var(--card)",
                strokeWidth: 2,
                fill: (datum) => {
                  if (activeItemId !== null && activeItemId !== datum.id) {
                    return `color-mix(in srgb, ${datum.color} 22%, transparent)`;
                  }
                  return datum.color;
                },
              }),
            ],
          }),
        ],
        focus: focusGroupAngle,
        tooltip: {
          use: tooltip,
          content: (points) => {
            const point = points[0];
            if (!point) {
              return { rows: [] };
            }
            return {
              title: point.datum.label,
              color: point.color,
              rows: [
                {
                  label: "Amount",
                  value: `${formatValueWithPrivacy(formatCurrency(point.datum.value), isPrivacyMode)}`,
                },
              ],
            };
          },
        },
      }),
    [pieData, activeItemId, isPrivacyMode],
  );

  // Keep the legend in sync with the hovered slice
  const handleFocusChange = useCallback(
    (point: { datum: ChartItem } | null) => {
      setActiveItemId(point?.datum.id ?? null);
    },
    [],
  );

  // Handle item click from pie chart
  const handleItemClick = useCallback(
    (point: { datum: ChartItem } | null) => {
      if (point) {
        // The click drills into transactions, so drop the pinned tooltip and
        // selection instead of leaving every other slice dimmed behind the lens.
        chartInteractionRef.current?.setControlledFocus(null);
        handleCategoryClick(point.datum);
      }
    },
    [handleCategoryClick],
  );

  if (!data || data.length === 0) {
    return (
      <Card>
        <CardContent className="p-6">
          <div className="flex flex-col items-center justify-center py-8 text-center">
            <p className="text-muted-foreground text-sm">
              No transaction data available to display category breakdown.
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  const renderRow = (item: ChartItem, highlight: boolean) => {
    const denominator = percentBasis?.total ?? totalAmount;
    const prior = item.categoryIds.flatMap((id) => {
      const value = previousMap.get(id);
      return value === undefined ? [] : [Math.abs(value)];
    });
    const delta = prior.length
      ? item.value - prior.reduce((a, b) => a + b, 0)
      : 0;
    return (
      <button
        key={item.id}
        type="button"
        className={`grid min-h-9 w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto_minmax(3.3rem,auto)] items-center gap-2 rounded px-1.5 text-left hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring ${activeItemId === item.id ? "bg-muted" : ""}`}
        onClick={() => handleCategoryClick(item)}
        onMouseEnter={highlight ? () => setActiveItemId(item.id) : undefined}
        onMouseLeave={highlight ? () => setActiveItemId(null) : undefined}
        onFocus={highlight ? () => setActiveItemId(item.id) : undefined}
        onBlur={highlight ? () => setActiveItemId(null) : undefined}
        title={`${item.label}: ${item.count} transactions`}
      >
        <span className="flex min-w-0 items-center gap-1.5 py-1 text-xs font-medium text-foreground sm:text-sm">
          <span
            aria-hidden
            className="size-2 shrink-0 rounded-full"
            style={{ backgroundColor: item.color }}
          />
          <span className="wrap-anywhere">{item.label}</span>
          {!!delta && !isPrivacyMode && (
            <span
              className="shrink-0 text-xs text-muted-foreground"
              title={`${delta > 0 ? "Up" : "Down"} ${formatCurrency(Math.abs(delta))} vs previous period`}
            >
              <span aria-hidden>{delta > 0 ? "↗" : "↘"}</span>
              <span className="sr-only">
                {delta > 0 ? " Increases" : " Decreases"} vs previous period
              </span>
            </span>
          )}
        </span>
        <CurrencyAmount
          amount={item.value}
          className="justify-end text-xs font-medium text-foreground"
        />
        <span className="text-right text-xs tabular-nums text-muted-foreground">
          {denominator > 0
            ? formatValueWithPrivacy(
                `${((item.value / denominator) * 100).toFixed(1)}%`,
                isPrivacyMode,
              )
            : "—"}
        </span>
      </button>
    );
  };

  const content = (
    <div className="@container">
      <div className="grid items-center gap-4 @min-[31rem]:grid-cols-[auto_minmax(0,1fr)]">
        {/* Chart Section */}
        <div className="flex-shrink-0 flex items-center justify-center">
          <div
            className="relative"
            style={{ width: CHART_SIZE, height: CHART_SIZE }}
          >
            <Chart
              definition={definition}
              width={CHART_SIZE}
              height={CHART_SIZE}
              ariaLabel="Category breakdown"
              onRender={handleChartRender}
              onFocusChange={handleFocusChange}
              onSelect={handleItemClick}
            />

            {/* Center Text */}
            <div
              className="absolute pointer-events-none"
              style={{
                top: "50%",
                left: "50%",
                transform: "translate(-50%, -50%)",
              }}
            >
              <div className="text-center">
                <div className="text-xl font-semibold leading-tight">
                  <CurrencyAmount
                    amount={totalAmount}
                    className="block max-w-28 whitespace-normal wrap-anywhere text-foreground"
                  />
                </div>
                <div className="mt-1 text-xs text-muted-foreground font-medium">
                  Total
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="min-w-0">
          <div className="flex items-center justify-between border-b border-border/65 px-1.5 pb-1.5 text-xs font-medium text-muted-foreground">
            <span>Category</span>
            <span className="flex gap-3">
              <span>Amount</span>
              <span title={percentBasis?.label}>%</span>
            </span>
          </div>
          <div className="divide-y divide-border/65">
            {(overview.length ? overview : chartData).map((item) =>
              renderRow(item, true),
            )}
          </div>
          {(overview.length < chartData.length ||
            overview.some((item) => item.categoryIds.length > 1)) && (
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
              className="min-h-8 cursor-pointer rounded px-1.5 text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            >
              <span className="text-xs font-medium">
                {expanded ? "Hide category details" : "View all categories"}
              </span>
            </button>
          )}
        </div>
      </div>
      {expanded && (
        <div className="mt-2 divide-y divide-border/65 border-t border-border/65 pt-1">
          {chartData.map((item) => renderRow(item, false))}
        </div>
      )}
    </div>
  );

  if (embedded) {
    return content;
  }

  return (
    <Card>
      <CardContent className="p-4">{content}</CardContent>
    </Card>
  );
}
