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
  unit = "%",
}: {
  change: number;
  invertColor?: boolean;
  isPrivacyMode?: boolean;
  title?: string;
  unit?: "%" | " pp";
}) {
  const isPositive = change > 0;
  const isNegative = change < 0;
  const isNeutral = change === 0;
  const good = invertColor ? isNegative : isPositive;
  const direction = isPrivacyMode
    ? "Change hidden"
    : isNeutral
      ? "Unchanged"
      : good
        ? "Favourable change"
        : "Unfavourable change";
  const colorClasses =
    isNeutral || isPrivacyMode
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
      title={`${direction} ${title}`}
    >
      <span className="sr-only">
        {direction} {title}:{" "}
      </span>
      {!isPrivacyMode && isNeutral && <Minus aria-hidden className="h-3 w-3" />}
      {!isPrivacyMode && isPositive && (
        <ArrowUpRight aria-hidden className="h-3 w-3" />
      )}
      {!isPrivacyMode && isNegative && (
        <ArrowDownRight aria-hidden className="h-3 w-3" />
      )}
      {isPrivacyMode
        ? formatValueWithPrivacy("000", true)
        : `${change > 0 ? "+" : ""}${change}`}
      {unit}
    </span>
  );
}
