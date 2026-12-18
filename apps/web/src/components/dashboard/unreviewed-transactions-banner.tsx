import { Link } from "@tanstack/react-router";
import { AlertCircle, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";

export function UnreviewedTransactionsBanner({
  count,
  onReviewClick,
}: {
  count: number;
  onReviewClick?: () => void;
}) {
  if (!count) return null;
  const content = (
    <>
      <span className="text-xs font-semibold">Review now</span>
      <ArrowRight aria-hidden className="size-3.5" />
    </>
  );
  const actionClass =
    "min-h-8 text-warning hover:bg-warning/10 hover:text-warning";
  return (
    <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 rounded-lg border border-warning/25 bg-warning/5 px-3 py-1">
      <p className="flex items-center gap-2 text-sm font-medium text-foreground">
        <AlertCircle aria-hidden className="size-4 shrink-0 text-warning" />
        <span>
          <span className="tabular-nums">{count}</span>{" "}
          {count === 1 ? "transaction needs" : "transactions need"} review
        </span>
      </p>
      {onReviewClick ? (
        <Button
          variant="ghost"
          size="sm"
          className={actionClass}
          onClick={onReviewClick}
        >
          {content}
        </Button>
      ) : (
        <Button asChild variant="ghost" size="sm" className={actionClass}>
          <Link to="/transactions" search={{ review: "unreviewed" }}>
            {content}
          </Link>
        </Button>
      )}
    </div>
  );
}
