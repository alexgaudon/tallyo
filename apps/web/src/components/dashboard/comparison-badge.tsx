import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { cn, formatValueWithPrivacy } from "@/lib/utils";

/**
 * Inline percent-change badge for KPI tiles, colored by whether the change
 * reads as good. `invertColor` flips the polarity for metrics where down is
 * the better direction (expenses).
 */
export function ComparisonBadge({
  change,
  invertColor = false,
  isPrivacyMode = false,
  title = "vs your average",
}: {
  change: number;
  invertColor?: boolean;
  isPrivacyMode?: boolean;
  title?: string;
}) {
  const isPositive = change > 0;
  const isNegative = change < 0;
  const isNeutral = change === 0;
  const good = invertColor ? isNegative : isPositive;
  const colorClasses = isNeutral
    ? "text-muted-foreground"
    : good
      ? "text-income"
      : "text-expense";

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-xs font-medium tabular-nums",
        colorClasses,
      )}
      title={title}
    >
      {isNeutral && <Minus className="h-3 w-3" />}
      {isPositive && <ArrowUpRight className="h-3 w-3" />}
      {isNegative && <ArrowDownRight className="h-3 w-3" />}
      {change > 0 ? "+" : ""}
      {formatValueWithPrivacy(`${change}%`, isPrivacyMode)}
    </span>
  );
}
