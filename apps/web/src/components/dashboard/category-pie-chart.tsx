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
import { formatCategoryText } from "../categories/format-category";

interface ChartItem {
  id: string;
  value: number;
  label: string;
  color: string;
  count: number;
  categoryIds: string[];
}

const MIN_CHART_SIZE = 208;
const MAX_CHART_SIZE = 280;
const DEFAULT_CHART_SIZE = 236;

function buildCategoryPieDefinition({
  pieData,
  activeItemId,
  isPrivacyMode,
  percentBasis,
  percentFor,
}: {
  pieData: ReturnType<typeof pie<ChartItem>>;
  activeItemId: string | null;
  isPrivacyMode: boolean;
  percentBasis?: { total: number; label?: string };
  percentFor: (value: number) => number | null;
}) {
  return defineChart({
    scales: { x: null, y: null },
    marks: [
      polar({
        inset: 4,
        radiusRatio: 0.96,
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
        const pct = percentFor(point.datum.value);
        const rows = [
          {
            label: "Amount",
            value: `${formatValueWithPrivacy(formatCurrency(point.datum.value), isPrivacyMode)}`,
          },
          {
            label: percentBasis?.label
              ? `Share ${percentBasis.label}`
              : "Share",
            value:
              pct === null
                ? "—"
                : `${formatValueWithPrivacy(`${pct.toFixed(1)}%`, isPrivacyMode)}`,
          },
        ];
        return {
          title: point.datum.label,
          color: point.color,
          rows,
        };
      },
    },
  });
}

function renderCategoryLegendRow({
  item,
  highlight,
  activeItemId,
  isPrivacyMode,
  previousMap,
  percentFor,
  onSelect,
  onActivate,
}: {
  item: ChartItem;
  highlight: boolean;
  activeItemId: string | null;
  isPrivacyMode: boolean;
  previousMap: Map<string, number>;
  percentFor: (value: number) => number | null;
  onSelect: (item: ChartItem) => void;
  onActivate: (id: string | null) => void;
}) {
  const pct = percentFor(item.value);
  const barPct = pct === null ? 0 : Math.min(100, Math.max(0, pct));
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
      className={`grid min-h-10 w-full cursor-pointer grid-cols-[minmax(0,1fr)_6.75rem_3.5rem] items-center gap-x-2 rounded px-1.5 py-1 text-left transition-colors hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring ${activeItemId === item.id ? "bg-muted" : ""}`}
      onClick={() => onSelect(item)}
      onMouseEnter={highlight ? () => onActivate(item.id) : undefined}
      onMouseLeave={highlight ? () => onActivate(null) : undefined}
      onFocus={highlight ? () => onActivate(item.id) : undefined}
      onBlur={highlight ? () => onActivate(null) : undefined}
      title={`${item.label}: ${item.count} transactions`}
    >
      <span className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-foreground sm:text-sm">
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
        {pct === null
          ? "—"
          : formatValueWithPrivacy(`${pct.toFixed(1)}%`, isPrivacyMode)}
      </span>
      <span
        aria-hidden
        className="col-span-3 mt-1 h-1 overflow-hidden rounded-full bg-muted"
      >
        <span
          className="block h-full rounded-full"
          style={{ width: `${barPct}%`, backgroundColor: item.color }}
        />
      </span>
    </button>
  );
}

function CategoryPieCanvas({
  definition,
  chartSize,
  totalAmount,
  centerFontSize,
  onRender,
  onFocusChange,
  onSelect,
}: {
  definition: ReturnType<typeof buildCategoryPieDefinition>;
  chartSize: number;
  totalAmount: number;
  centerFontSize: number;
  onRender: (
    context: ChartRenderContext<PieDatum<ChartItem>, number, number>,
  ) => void;
  onFocusChange: (point: { datum: ChartItem } | null) => void;
  onSelect: (point: { datum: ChartItem } | null) => void;
}) {
  return (
    <div className="flex shrink-0 items-center justify-center">
      <div
        className="relative mx-auto"
        style={{ width: chartSize, height: chartSize }}
      >
        <Chart
          definition={definition}
          width={chartSize}
          height={chartSize}
          ariaLabel="Category breakdown"
          onRender={onRender}
          onFocusChange={onFocusChange}
          onSelect={onSelect}
        />

        {/* Center Text */}
        <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-center">
          <div
            className="font-mono font-semibold tracking-tight tabular-nums whitespace-nowrap text-foreground"
            style={{ fontSize: centerFontSize, lineHeight: 1.1 }}
          >
            <CurrencyAmount
              amount={totalAmount}
              className="block whitespace-nowrap text-foreground"
            />
          </div>
          <div className="mt-1 text-xs font-medium text-muted-foreground">
            Total
          </div>
        </div>
      </div>
    </div>
  );
}

function useResponsiveChartSize() {
  const [chartSize, setChartSize] = useState(DEFAULT_CHART_SIZE);
  const contentRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = contentRef.current;
    if (!container) return;
    const updateSize = (width: number) => {
      const next =
        width < 496
          ? Math.min(MAX_CHART_SIZE, Math.max(MIN_CHART_SIZE, width - 16))
          : Math.min(
              MAX_CHART_SIZE,
              Math.max(MIN_CHART_SIZE, Math.floor(width * 0.4)),
            );
      setChartSize(Math.round(next));
    };
    updateSize(container.clientWidth);
    const observer = new ResizeObserver(([entry]) => {
      if (entry) updateSize(entry.contentRect.width);
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  return { chartSize, contentRef };
}

function usePinnedFocusCleanup(
  chartHostRef: { current: HTMLElement | null },
  chartInteractionRef: {
    current: ChartInteractionController<
      PieDatum<ChartItem>,
      number,
      number
    > | null;
  },
) {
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
      if (event.key === "Escape") clearPinnedFocus();
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [chartHostRef, chartInteractionRef]);
}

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
  const { chartSize, contentRef } = useResponsiveChartSize();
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

  const totalAmount = useMemo(
    () => chartData.reduce((sum, item) => sum + item.value, 0),
    [chartData],
  );
  const denominator = percentBasis?.total ?? totalAmount;

  const percentFor = useCallback(
    (value: number) => (denominator > 0 ? (value / denominator) * 100 : null),
    [denominator],
  );

  const handleChartRender = useCallback(
    (context: ChartRenderContext<PieDatum<ChartItem>, number, number>) => {
      chartHostRef.current = context.container;
      chartInteractionRef.current = context.interaction;
    },
    [],
  );

  // Clicking a slice pins the chart focus and tooltip. Clear it on outside
  // clicks and Escape so a slice (and the legend row) never stays stuck.
  usePinnedFocusCleanup(chartHostRef, chartInteractionRef);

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

  const pieData = useMemo(
    () => pie(overview, { value: (item) => item.value }),
    [overview],
  );

  const definition = useMemo(
    () =>
      buildCategoryPieDefinition({
        pieData,
        activeItemId,
        isPrivacyMode,
        percentBasis,
        percentFor,
      }),
    [pieData, activeItemId, isPrivacyMode, percentBasis, percentFor],
  );

  const handleFocusChange = useCallback(
    (point: { datum: ChartItem } | null) => {
      setActiveItemId(point?.datum.id ?? null);
    },
    [],
  );

  const handleItemClick = useCallback(
    (point: { datum: ChartItem } | null) => {
      if (point) {
        chartInteractionRef.current?.setControlledFocus(null);
        handleCategoryClick(point.datum);
      }
    },
    [handleCategoryClick],
  );

  if (!data || data.length === 0) {
    return <CategoryPieEmpty />;
  }

  const formattedPlaceholder = formatValueWithPrivacy(
    formatCurrency(totalAmount),
    isPrivacyMode,
  );
  const innerLabelWidth = Math.max(64, Math.floor(chartSize * 0.58));
  const centerFontSize = Math.max(
    13,
    Math.min(
      26,
      Math.floor(
        (innerLabelWidth * 0.94) / (String(formattedPlaceholder).length * 0.62),
      ),
    ),
  );
  const rowOptions = {
    activeItemId,
    isPrivacyMode,
    previousMap,
    percentFor,
    onSelect: handleCategoryClick,
    onActivate: setActiveItemId,
  };
  const visibleRows = overview.length ? overview : chartData;
  const canExpand =
    overview.length < chartData.length ||
    overview.some((item) => item.categoryIds.length > 1);

  const content = (
    <div ref={contentRef} className="@container min-w-0">
      <div className="grid items-center gap-4 @min-[31rem]:grid-cols-[auto_minmax(0,1fr)]">
        <CategoryPieCanvas
          definition={definition}
          chartSize={chartSize}
          totalAmount={totalAmount}
          centerFontSize={centerFontSize}
          onRender={handleChartRender}
          onFocusChange={handleFocusChange}
          onSelect={handleItemClick}
        />

        <div className="min-w-0">
          <div className="grid grid-cols-[minmax(0,1fr)_6.75rem_3.5rem] gap-x-2 border-b border-border/65 px-1.5 pb-1.5 text-xs font-medium text-muted-foreground">
            <span>Category</span>
            <span className="text-right">Amount</span>
            <span className="text-right" title={percentBasis?.label}>
              %
            </span>
          </div>
          <div className="divide-y divide-border/65">
            {visibleRows.map((item) =>
              renderCategoryLegendRow({
                ...rowOptions,
                item,
                highlight: true,
              }),
            )}
          </div>
          {canExpand && (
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
          {chartData.map((item) =>
            renderCategoryLegendRow({
              ...rowOptions,
              item,
              highlight: false,
            }),
          )}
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

function CategoryPieEmpty() {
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
