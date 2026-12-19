import { format } from "date-fns";
import { CalendarDays } from "lucide-react";
import { getPayCycle } from "@/lib/pay-cycle";
import { cn } from "@/lib/utils";

/**
 * Read-only countdown to the next pay day, derived from the anchor date in
 * settings.
 */
export function PaydayPill({
  anchorDate,
  className,
}: {
  anchorDate: string;
  className?: string;
}) {
  const cycle = getPayCycle(anchorDate);
  if (!cycle) return null;

  return (
    <div
      className={cn(
        "flex min-h-9 flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-primary/25 bg-primary/5 px-3 py-1.5",
        className,
      )}
    >
      <CalendarDays
        aria-hidden
        className="size-4 shrink-0 text-muted-foreground"
      />
      <span className="text-sm font-medium text-foreground">Next payday</span>
      <span className="text-[13px] font-semibold whitespace-nowrap text-foreground sm:text-sm">
        {format(cycle.date, "EEE, MMM d")}
      </span>
      <span className="ml-auto rounded-md bg-primary/10 px-2 py-0.5 text-xs font-medium whitespace-nowrap text-primary">
        {cycle.countdown}
      </span>
    </div>
  );
}
