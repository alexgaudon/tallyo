import { useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { CurrencyAmount } from "@/components/ui/currency-amount";
import { getColorFromCategoryId } from "@/lib/chart-colors";
import {
  FLOW_SOURCE_HEIGHT,
  groupExpenseFlows,
  layoutIncomeFlow,
} from "@/lib/income-flow";
import { cn } from "@/lib/utils";
import type { DashboardSankeyData } from "../../../../server/src/routers";

const MAX_VISIBLE_GROUPS = 6;

export function IncomeExpenseSankey({
  data,
  from,
  to,
  onCategorySelect,
}: {
  data: DashboardSankeyData;
  from?: string;
  to?: string;
  onCategorySelect?: (categoryIds: string[], label: string) => void;
}) {
  const navigate = useNavigate();
  const [hovered, setHovered] = useState<string>();
  const [focused, setFocused] = useState<string>();
  const highlighted = focused ?? hovered;
  const groups = useMemo(
    () => groupExpenseFlows(data.expensesByCategory),
    [data.expensesByCategory],
  );
  const visible =
    groups.length > MAX_VISIBLE_GROUPS
      ? groups.slice(0, MAX_VISIBLE_GROUPS - 1)
      : groups;
  const tail = groups.slice(visible.length);
  const tailGroups = new Set(tail);
  const net = data.totalIncome - data.totalExpenses;
  const netColor = net < 0 ? "var(--expense)" : "var(--savings)";

  const destinations = [
    ...visible.map((group) => ({
      ...group,
      key: `category:${group.id}`,
      color: getColorFromCategoryId(group.id),
    })),
    ...(tail.length
      ? [
          {
            key: "other",
            label: "Other",
            amount: tail.reduce((total, group) => total + group.amount, 0),
            categories: tail.flatMap((group) => group.categories),
            color: "var(--muted-foreground)",
          },
        ]
      : []),
    {
      key: "net",
      label: net < 0 ? "Net cash flow (shortfall)" : "Net cash flow",
      amount: net,
      categories: [],
      color: netColor,
    },
  ];
  const totalFlow = Math.max(data.totalIncome, data.totalExpenses);
  const { height, rows, source } = layoutIncomeFlow(
    destinations,
    totalFlow,
    data.totalIncome,
  );

  const openCategories = (ids: string[], label: string) => {
    if (onCategorySelect) {
      onCategorySelect(ids, label);
    } else {
      void navigate({
        to: "/transactions",
        search: { categories: ids, from, to },
      });
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-[minmax(4.75rem,23%)_minmax(0.75rem,1fr)_minmax(9rem,48%)] items-center">
        <div
          className="relative overflow-hidden rounded-l-lg bg-muted text-foreground"
          style={{ height: FLOW_SOURCE_HEIGHT }}
        >
          <div
            className="absolute inset-x-0 top-0 flex flex-col items-center justify-center overflow-hidden px-1.5 text-center"
            style={{ height: source.incomeHeight }}
          >
            <span className="text-[11px] text-muted-foreground">Income</span>
            <CurrencyAmount
              amount={data.totalIncome}
              className="block max-w-full text-sm font-semibold whitespace-nowrap [overflow-wrap:anywhere] sm:text-base"
            />
          </div>
          {source.shortfallHeight > 0 ? (
            <div
              className="absolute inset-x-0 bottom-0 flex flex-col items-center justify-center overflow-hidden border-t border-expense/40 bg-expense/10 px-1.5 text-center"
              style={{ height: source.shortfallHeight }}
            >
              {source.shortfallHeight >= 34 ? (
                <>
                  <span className="text-[10px] font-medium text-expense">
                    Shortfall
                  </span>
                  <CurrencyAmount
                    amount={Math.abs(net)}
                    className="block max-w-full text-xs font-semibold text-expense whitespace-nowrap [overflow-wrap:anywhere]"
                  />
                </>
              ) : null}
            </div>
          ) : null}
        </div>
        <svg
          aria-hidden="true"
          viewBox={`0 0 100 ${height}`}
          preserveAspectRatio="none"
          className="pointer-events-none block w-full"
          style={{ height }}
        >
          {rows.map(
            (row) =>
              row.width > 0 && (
                <path
                  key={row.key}
                  d={row.path}
                  fill={row.color}
                  fillOpacity={
                    !highlighted ? 0.58 : highlighted === row.key ? 0.85 : 0.28
                  }
                  className="motion-safe:transition-[fill-opacity]"
                />
              ),
          )}
        </svg>
        <div className="grid gap-1">
          {rows.map((row) => {
            const isNet = row.key === "net";
            const active = highlighted === row.key;
            const className = cn(
              "relative grid w-full grid-cols-[minmax(0,1fr)_minmax(4.5rem,auto)] items-center gap-2 px-2 text-left text-xs text-foreground",
              isNet
                ? cn(
                    "my-0.5 rounded-md border px-2.5 font-semibold",
                    net > 0 && "border-savings/35 bg-savings/10",
                    net < 0 && "border-expense/35 bg-expense/10",
                    net === 0 && "border-border/70 bg-muted/40",
                  )
                : "border-b border-border/60 cursor-pointer transition-colors hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
            );
            const content = (
              <>
                <span
                  aria-hidden="true"
                  className="absolute inset-y-0 left-0 w-[3px]"
                  style={{
                    backgroundColor: row.color,
                    opacity: active ? 0.95 : 0.6,
                  }}
                />
                <span className="min-w-0 line-clamp-2 pl-1 text-xs [overflow-wrap:anywhere]">
                  {row.label}
                </span>
                <CurrencyAmount
                  amount={row.amount}
                  className={cn(
                    "justify-end text-xs font-medium tabular-nums sm:text-sm",
                    isNet && net > 0 && "text-savings",
                    isNet && net < 0 && "text-expense",
                  )}
                />
              </>
            );
            const style = { height: row.rowHeight };
            return isNet ? (
              <div key={row.key} className={className} style={style}>
                {content}
              </div>
            ) : (
              <button
                key={row.key}
                type="button"
                className={className}
                style={style}
                title={row.label}
                onMouseEnter={() => setHovered(row.key)}
                onMouseLeave={() => setHovered(undefined)}
                onFocus={() => setFocused(row.key)}
                onBlur={() => setFocused(undefined)}
                onClick={() =>
                  openCategories(
                    row.categories.map(({ id }) => id),
                    row.label,
                  )
                }
              >
                {content}
              </button>
            );
          })}
        </div>
      </div>

      {groups.some((group) => group.categories.length > 1) ||
      tail.length > 0 ? (
        <details className="text-xs text-muted-foreground">
          <summary className="min-h-6 w-fit cursor-pointer content-center rounded-sm focus-visible:outline-2 focus-visible:outline-ring">
            Category details
          </summary>
          <ul className="mt-1 divide-y divide-border/60">
            {groups
              .filter(
                (group) => group.categories.length > 1 || tailGroups.has(group),
              )
              .flatMap((group) =>
                group.categories.map((category) => (
                  <li key={category.id}>
                    <button
                      type="button"
                      className="flex min-h-8 w-full cursor-pointer items-center justify-between gap-2 rounded-sm px-2 text-left transition-colors hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring"
                      onClick={() =>
                        openCategories([category.id], category.label)
                      }
                    >
                      <span className="flex min-w-0 items-center gap-1.5 text-xs">
                        <span
                          aria-hidden
                          className="size-2 shrink-0 rounded-full"
                          style={{
                            backgroundColor: getColorFromCategoryId(
                              category.id,
                            ),
                          }}
                        />
                        <span className="wrap-anywhere">
                          {category.id === group.id
                            ? category.label
                            : `${group.label} / ${category.label}`}
                        </span>
                      </span>
                      <CurrencyAmount
                        amount={category.amount}
                        className="shrink-0 text-xs tabular-nums"
                      />
                    </button>
                  </li>
                )),
              )}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
