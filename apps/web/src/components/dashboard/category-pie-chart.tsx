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
import { ChevronDown } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { CurrencyAmount } from "@/components/ui/currency-amount";
import { useSession } from "@/lib/auth-client";
import { getColorFromCategoryId } from "@/lib/chart-colors";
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
  categoryId: string;
}

/** Pie diameter used when the card is not stretched by the dashboard grid. */
const DEFAULT_CHART_SIZE = 220;
/** Cap so the slice geometry stays readable next to the legend columns. */
const MAX_CHART_SIZE = 300;
/**
 * Share of the card width the pie may claim before the legend columns get too
 * narrow to read. The pie never shrinks below its default size.
 */
const MAX_CHART_WIDTH_RATIO = 0.32;
/**
 * ResizeObserver can report sub-pixel changes on every frame, so ignore small
 * deltas. Without the threshold the pie would creep upward indefinitely.
 */
const SIZE_CHANGE_THRESHOLD = 4;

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
  onCategorySelect?: (categoryId: string, label: string) => void;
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
  const [hasLegendOverflow, setHasLegendOverflow] = useState(false);
  const [isScrolledToBottom, setIsScrolledToBottom] = useState(false);
  const [chartSize, setChartSize] = useState(DEFAULT_CHART_SIZE);
  const [legendMaxHeight, setLegendMaxHeight] = useState(DEFAULT_CHART_SIZE);
  const [contentNode, setContentNode] = useState<HTMLDivElement | null>(null);
  const legendRef = useRef<HTMLDivElement>(null);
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
        categoryId: item.category.id,
      }));
  }, [data]);

  // Calculate total
  const totalAmount = useMemo(
    () => chartData.reduce((sum, item) => sum + item.value, 0),
    [chartData],
  );

  const updateLegendOverflowState = useCallback(() => {
    if (legendRef.current) {
      const { scrollTop, scrollHeight, clientHeight } = legendRef.current;
      const hasOverflow = scrollHeight > clientHeight + 2;
      const isAtBottom = scrollTop + clientHeight >= scrollHeight - 2;
      setHasLegendOverflow(hasOverflow);
      setIsScrolledToBottom(!hasOverflow || isAtBottom);
    }
  }, []);

  // Handle scroll to detect when at bottom
  const handleScroll = useCallback(() => {
    updateLegendOverflowState();
  }, [updateLegendOverflowState]);

  useEffect(() => {
    updateLegendOverflowState();

    const node = legendRef.current;
    if (!node) return;

    const resizeObserver = new ResizeObserver(() => {
      updateLegendOverflowState();
    });
    resizeObserver.observe(node);

    return () => {
      resizeObserver.disconnect();
    };
  }, [updateLegendOverflowState]);

  // The dashboard stretches this card to match the cash flow panel, so let the
  // pie grow into the extra height instead of leaving dead space below it. The
  // stacked (mobile) layout sizes itself from content and keeps the default.
  useEffect(() => {
    const node = contentNode;
    if (!node) return;

    const updateSize = () => {
      const isSideBySide = getComputedStyle(node).flexDirection === "row";
      const available = node.clientHeight;
      const nextLegendMax =
        isSideBySide && available > 0 ? available : DEFAULT_CHART_SIZE;
      setLegendMaxHeight((current) =>
        Math.abs(current - nextLegendMax) > SIZE_CHANGE_THRESHOLD
          ? nextLegendMax
          : current,
      );

      const nextChart =
        isSideBySide && available > 0
          ? Math.floor(
              Math.min(
                Math.max(available, DEFAULT_CHART_SIZE),
                MAX_CHART_SIZE,
                // Keep the legend columns wide enough to read category names.
                Math.max(
                  DEFAULT_CHART_SIZE,
                  node.clientWidth * MAX_CHART_WIDTH_RATIO,
                ),
              ),
            )
          : DEFAULT_CHART_SIZE;
      setChartSize((current) =>
        Math.abs(current - nextChart) > SIZE_CHANGE_THRESHOLD
          ? nextChart
          : current,
      );
    };

    updateSize();
    const resizeObserver = new ResizeObserver(updateSize);
    resizeObserver.observe(node);

    return () => {
      resizeObserver.disconnect();
    };
  }, [contentNode]);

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
    (categoryId: string) => {
      if (onCategorySelect) {
        const label =
          chartData.find((item) => item.categoryId === categoryId)?.label ??
          "Transactions";
        onCategorySelect(categoryId, label);
        return;
      }
      navigate({
        to: "/transactions",
        search: { categories: [categoryId], from, to },
      });
    },
    [navigate, onCategorySelect, chartData, from, to],
  );

  // Allocate the chart data into angular slices
  const pieData = useMemo(
    () => pie(chartData, { value: (item) => item.value }),
    [chartData],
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
                key: (datum) => datum.categoryId,
                innerRadius: ({ radius }) => radius * 0.55,
                cornerRadius: 2,
                stroke: "var(--card)",
                strokeWidth: 2,
                fill: (datum) => {
                  if (
                    activeItemId !== null &&
                    activeItemId !== datum.categoryId
                  ) {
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
      setActiveItemId(point?.datum.categoryId ?? null);
    },
    [],
  );

  // Handle item click from pie chart
  const handleItemClick = useCallback(
    (point: { datum: ChartItem } | null) => {
      const categoryId = point?.datum.categoryId;
      if (categoryId) {
        // The click drills into transactions, so drop the pinned tooltip and
        // selection instead of leaving every other slice dimmed behind the lens.
        chartInteractionRef.current?.setControlledFocus(null);
        handleCategoryClick(categoryId);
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

  const content = (
    <div
      ref={setContentNode}
      className="flex h-full flex-col sm:flex-row sm:items-center gap-4"
    >
      {/* Chart Section */}
      <div className="flex-shrink-0 flex items-center justify-center">
        <div
          className="relative"
          style={{ width: chartSize, height: chartSize }}
        >
          <Chart
            definition={definition}
            width={chartSize}
            height={chartSize}
            ariaLabel="Category spending breakdown"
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
              <div className="text-base font-semibold leading-tight whitespace-nowrap">
                <CurrencyAmount animate amount={totalAmount} />
              </div>
              <div className="mt-1 text-xs text-muted-foreground font-medium tracking-wide uppercase whitespace-nowrap">
                Total
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Custom Legend - Scrollable if many items */}
      <div className="flex-1 min-h-0 relative">
        <div
          ref={legendRef}
          onScroll={handleScroll}
          className="grid grid-cols-2 lg:grid-cols-3 gap-x-3 gap-y-2 content-start overflow-y-auto pr-1"
          style={{
            maxHeight: legendMaxHeight,
            scrollbarWidth: "thin",
            scrollbarColor: "var(--muted-foreground) transparent",
          }}
        >
          {chartData.map((item) => {
            const percentDenominator = percentBasis?.total ?? totalAmount;
            const percentage =
              percentDenominator > 0
                ? ((item.value / percentDenominator) * 100).toFixed(1)
                : null;
            const isActive = activeItemId === item.id;
            const prevAmount = previousMap.get(item.categoryId);
            const delta =
              prevAmount === undefined ? null : item.value - prevAmount;
            return (
              <button
                key={item.id}
                type="button"
                className={`flex items-center gap-2 px-2 py-1 rounded-md text-left transition-colors cursor-pointer ${
                  isActive ? "bg-muted" : "hover:bg-muted/50"
                }`}
                onClick={() => handleCategoryClick(item.categoryId)}
                onMouseEnter={() => setActiveItemId(item.id)}
                onMouseLeave={() => setActiveItemId(null)}
                title={`${item.label}: ${item.count} transactions`}
              >
                <div
                  className="h-2.5 w-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: item.color }}
                />
                <div className="flex flex-col min-w-0 flex-1 overflow-hidden">
                  <span className="text-sm font-medium truncate leading-tight">
                    {item.label}
                  </span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    <CurrencyAmount amount={item.value} />
                    {percentage === null
                      ? " (—)"
                      : percentBasis?.label
                        ? ` (${formatValueWithPrivacy(`${percentage}%`, isPrivacyMode)} ${percentBasis.label})`
                        : ` (${formatValueWithPrivacy(`${percentage}%`, isPrivacyMode)})`}
                  </span>
                  {delta !== null && (
                    <span
                      className={`text-[11px] tabular-nums ${
                        delta > 0
                          ? "text-expense"
                          : delta < 0
                            ? "text-income"
                            : "text-muted-foreground"
                      }`}
                    >
                      {delta === 0 ? (
                        "Same as last period"
                      ) : (
                        <>
                          {delta > 0 ? "▲" : "▼"}{" "}
                          <CurrencyAmount amount={Math.abs(delta)} /> vs last
                          period
                        </>
                      )}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Scroll indicator - shown only when legend actually overflows */}
        {hasLegendOverflow && !isScrolledToBottom && (
          <div className="absolute bottom-0 left-0 right-0 h-6 bg-gradient-to-t from-card to-transparent pointer-events-none flex items-end justify-center pb-0.5">
            <ChevronDown className="w-4 h-4 text-muted-foreground" />
          </div>
        )}
      </div>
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
