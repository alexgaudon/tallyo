import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { format, parseISO } from "date-fns";
import { useMemo } from "react";
import { ChartFrame } from "@/components/ui/chart-frame";
import { useSession } from "@/lib/auth-client";
import {
  buildSpendCalendarCells,
  countNoSpendDays,
  type SpendCalendarCell,
  SPEND_CALENDAR_WEEKDAYS,
} from "@/lib/spend-calendar";
import { cn, formatCurrency, formatValueWithPrivacy } from "@/lib/utils";
import { orpc } from "@/utils/orpc";

/**
 * Share of the expense color per intensity level 1–4; level 0 stays a muted
 * neutral so a no-spend day reads as quiet rather than cheap.
 */
const INTENSITY_MIX = [16, 32, 50, 68];

/** Calendar height is driven by aspect-square cells; cap the grid width. */
const MAX_GRID_WIDTH = 420;

/**
 * GitHub-style heatmap of one month's daily spending, with a no-spend-day
 * count and per-day drill-down into the ledger. Scoped to its own month,
 * browsed with the header arrows; the dashboard homes it to the month the
 * canvas range starts in whenever the date range changes.
 */
export function SpendCalendar({ month }: { month: string }) {
  const navigate = useNavigate();
  const { data: session } = useSession();
  const isPrivacyMode = session?.settings?.isPrivacyMode ?? false;

  const { data, isLoading } = useQuery(
    orpc.dashboard.getSpendCalendar.queryOptions({ input: { month } }),
  );

  const days = useMemo(() => data?.days ?? [], [data]);
  const weeks = useMemo(
    () => buildSpendCalendarCells(month, days),
    [month, days],
  );
  const noSpendDays = useMemo(
    () => countNoSpendDays(month, days),
    [month, days],
  );

  const monthLabel = format(parseISO(`${month}-01`), "MMMM yyyy");
  const isEmpty = !isLoading && days.length === 0;

  const openDay = (date: string) => {
    void navigate({ to: "/transactions", search: { from: date, to: date } });
  };

  /** Native tooltip text for a day cell; privacy-aware for the amount. */
  const cellTitle = (cell: SpendCalendarCell): string => {
    const dayLabel = cell.date ? format(parseISO(cell.date), "EEE, MMM d") : "";
    if (cell.count === 0) return `${dayLabel} · no spend`;
    return `${dayLabel}: ${formatValueWithPrivacy(
      formatCurrency(cell.amount),
      isPrivacyMode,
    )} · ${cell.count} ${cell.count === 1 ? "transaction" : "transactions"}`;
  };

  return (
    <ChartFrame
      isLoading={isLoading}
      isEmpty={isEmpty}
      emptyTitle={`No activity in ${monthLabel}`}
      emptyDescription="Days with reviewed expenses will color in as the month fills up."
      legend={
        <>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-savings" />
            {noSpendDays} no-spend {noSpendDays === 1 ? "day" : "days"}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="text-muted-foreground/70">Less</span>
            {INTENSITY_MIX.map((mix) => (
              <span
                key={mix}
                className="inline-block h-2.5 w-2.5 rounded-[4px]"
                style={{
                  backgroundColor: `color-mix(in srgb, var(--expense) ${mix}%, transparent)`,
                }}
              />
            ))}
            <span className="text-muted-foreground/70">More</span>
          </span>
        </>
      }
    >
      <div
        className="mx-auto w-full"
        style={{ maxWidth: MAX_GRID_WIDTH }}
        role="grid"
        aria-label={`Daily spending in ${monthLabel}`}
      >
        <div className="grid grid-cols-7 gap-1 pb-1.5">
          {SPEND_CALENDAR_WEEKDAYS.map((weekday, index) => (
            <span
              key={`${weekday}-${index}`}
              className="text-center text-[10px] font-medium text-muted-foreground/70"
            >
              {weekday}
            </span>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1">
          {weeks.flat().map((cell, index) =>
            cell.date ? (
              <button
                key={cell.date}
                type="button"
                role="gridcell"
                disabled={cell.isFuture || cell.count === 0}
                onClick={() => openDay(cell.date as string)}
                title={cellTitle(cell)}
                aria-label={cellTitle(cell)}
                className={cn(
                  "relative aspect-square rounded-lg text-xs font-medium tabular-nums",
                  "flex items-center justify-center transition-transform",
                  cell.count > 0 && "cursor-pointer hover:scale-[1.06]",
                  cell.isToday && "ring-1 ring-foreground/40",
                  cell.isFuture && "bg-muted/10 text-muted-foreground/30",
                  !cell.isFuture &&
                    cell.intensity === 0 &&
                    "bg-muted/50 text-muted-foreground/80",
                  cell.intensity >= 3 && "text-background/90",
                  cell.intensity > 0 &&
                    cell.intensity < 3 &&
                    "text-foreground/90",
                )}
                style={
                  cell.intensity > 0
                    ? {
                        backgroundColor: `color-mix(in srgb, var(--expense) ${INTENSITY_MIX[cell.intensity - 1]}%, transparent)`,
                      }
                    : undefined
                }
              >
                {cell.day}
              </button>
            ) : (
              <span key={`pad-${index}`} aria-hidden="true" />
            ),
          )}
        </div>
      </div>
    </ChartFrame>
  );
}
