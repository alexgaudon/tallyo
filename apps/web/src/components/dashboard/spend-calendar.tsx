import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { format, parseISO } from "date-fns";
import { useMemo } from "react";
import { ChartFrame } from "@/components/ui/chart-frame";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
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
 * Share of the primary hue per intensity level 1–4; level 0 stays a muted
 * neutral so a no-spend day reads as quiet without implying error.
 */
const INTENSITY_MIX = [14, 28, 42, 56];

/** Calendar height is driven by aspect-square cells; cap the grid width. */
const MAX_GRID_WIDTH = 420;

/**
 * Heatmap of one month's daily spending, with a no-spend-day count and
 * per-day drill-down into the shared transaction lens. Scoped to its own
 * month, browsed with the header arrows; the dashboard homes it to the month
 * the canvas range starts in whenever the date range changes.
 */
export function SpendCalendar({
  month,
  onDateSelect,
}: {
  month: string;
  onDateSelect?: (date: string) => void;
}) {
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
    if (onDateSelect) {
      onDateSelect(date);
      return;
    }
    void navigate({ to: "/transactions", search: { from: date, to: date } });
  };

  /** Tooltip text for a day cell; privacy-aware for the amount. */
  const cellTitle = (cell: SpendCalendarCell): string => {
    const dayLabel = cell.date ? format(parseISO(cell.date), "EEE, MMM d") : "";
    if (cell.isFuture) return `${dayLabel} · future date`;
    if (cell.count === 0)
      return `${dayLabel}: ${formatValueWithPrivacy(formatCurrency(0), isPrivacyMode)} · 0 transactions`;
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
            <span className="inline-block size-2.5 rounded-[3px] border border-border/70 bg-muted/50" />
            {noSpendDays} no-spend {noSpendDays === 1 ? "day" : "days"}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="text-muted-foreground/70">Less</span>
            {INTENSITY_MIX.map((mix) => (
              <span
                key={mix}
                className="inline-block size-2.5 rounded-[3px]"
                style={{
                  backgroundColor: `color-mix(in srgb, var(--primary) ${mix}%, var(--card))`,
                }}
              />
            ))}
            <span className="text-muted-foreground/70">More</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block size-2.5 rounded-[3px] border border-dashed border-border bg-transparent" />
            Future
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
        <div className="grid grid-cols-7 gap-1 pb-1.5" role="row">
          {SPEND_CALENDAR_WEEKDAYS.map((weekday, index) => (
            <span
              key={`${weekday}-${index}`}
              role="columnheader"
              className="text-center text-[10px] font-medium text-muted-foreground/70"
            >
              {weekday}
            </span>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1" role="rowgroup">
          {weeks.flat().map((cell, index) => {
            if (!cell.date) {
              return (
                <span
                  key={`pad-${index}`}
                  aria-hidden="true"
                  className="aspect-square rounded-lg border border-border/25 bg-muted/10"
                />
              );
            }
            const interactive = !cell.isFuture && cell.count > 0;
            const sharedClassName = cn(
              "relative flex aspect-square items-center justify-center rounded-lg text-xs font-medium tabular-nums transition-[transform,background-color,box-shadow]",
              interactive &&
                "cursor-pointer hover:scale-[1.06] hover:ring-2 hover:ring-primary/30",
              cell.isToday &&
                "ring-2 ring-primary/70 ring-offset-1 ring-offset-card",
              cell.isFuture &&
                "border border-dashed border-border/80 bg-transparent text-muted-foreground/35",
              !cell.isFuture &&
                cell.intensity === 0 &&
                "border border-border/60 bg-muted/45 text-muted-foreground/80",
              cell.intensity > 0 && "text-foreground",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
            );
            const style =
              cell.intensity > 0
                ? {
                    backgroundColor: `color-mix(in srgb, var(--primary) ${INTENSITY_MIX[cell.intensity - 1]}%, var(--card))`,
                  }
                : undefined;
            const title = cellTitle(cell);
            return (
              <Tooltip key={cell.date}>
                <TooltipTrigger asChild>
                  {interactive ? (
                    <button
                      type="button"
                      role="gridcell"
                      onClick={() => openDay(cell.date as string)}
                      aria-label={title}
                      className={sharedClassName}
                      style={style}
                    >
                      {cell.day}
                    </button>
                  ) : (
                    <span
                      role="gridcell"
                      tabIndex={0}
                      aria-label={title}
                      className={sharedClassName}
                      style={style}
                    >
                      {cell.day}
                    </span>
                  )}
                </TooltipTrigger>
                <TooltipContent>
                  <p>{title}</p>
                </TooltipContent>
              </Tooltip>
            );
          })}
        </div>
      </div>
    </ChartFrame>
  );
}
