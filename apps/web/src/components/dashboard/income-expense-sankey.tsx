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
      label: "Net cash flow",
      amount: net,
      categories: [],
      color: netColor,
    },
  ];
  const { height, rows } = layoutIncomeFlow(
    destinations,
    Math.max(data.totalIncome, data.totalExpenses),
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
          className="flex flex-col items-center justify-center rounded-l-lg bg-muted px-1.5 text-center text-foreground"
          style={{ height: FLOW_SOURCE_HEIGHT }}
        >
          <span className="text-xs">Income</span>
          <CurrencyAmount
            amount={data.totalIncome}
            className="block max-w-full text-sm font-semibold whitespace-normal [overflow-wrap:anywhere] sm:text-base"
          />
          {net < 0 && (
            <span className="mt-2 flex max-w-full flex-col items-center text-xs text-expense">
              Shortfall
              <CurrencyAmount
                amount={-net}
                className="block max-w-full whitespace-normal [overflow-wrap:anywhere]"
              />
            </span>
          )}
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
                    !highlighted ? 0.48 : highlighted === row.key ? 0.76 : 0.23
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
              "relative grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-1 rounded-r-md border-b border-border/60 px-2 text-left text-xs text-foreground",
              isNet && "font-semibold",
              isNet && net > 0 && "bg-savings/10",
              isNet && net < 0 && "bg-expense/10",
              !isNet &&
                "cursor-pointer hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
            );
            const content = (
              <>
                <span
                  aria-hidden="true"
                  className="absolute inset-y-0 left-0 w-[3px]"
                  style={{
                    backgroundColor: row.color,
                    opacity: active ? 0.95 : 0.55,
                  }}
                />
                <span className="min-w-0 line-clamp-2 text-xs [overflow-wrap:anywhere]">
                  {row.label}
                </span>
                <CurrencyAmount
                  amount={row.amount}
                  className={cn(
                    "justify-end text-xs font-medium sm:text-sm",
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
                (group) => group.categories.length > 1 || tail.includes(group),
              )
              .flatMap((group) =>
                group.categories.map((category) => (
                  <li key={category.id}>
                    <button
                      type="button"
                      className="flex min-h-8 w-full cursor-pointer items-center justify-between gap-2 rounded-sm px-2 text-left hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring"
                      onClick={() =>
                        openCategories([category.id], category.label)
                      }
                    >
                      <span className="text-xs">
                        {category.id === group.id
                          ? category.label
                          : `${group.label} / ${category.label}`}
                      </span>
                      <CurrencyAmount
                        amount={category.amount}
                        className="shrink-0 text-xs"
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
