import type { ReactNode } from "react";
import { CurrencyAmount } from "@/components/ui/currency-amount";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export interface TransactionSummaryTotals {
  totalCount: number;
  incomeAmount: number;
  expenseAmount: number;
  netAmount: number;
}

interface TransactionSummaryStripProps {
  summary: TransactionSummaryTotals | undefined;
  isLoading?: boolean;
  className?: string;
}

/**
 * Compact full-filter totals for the ledger. The values come from the server's
 * aggregate summary (not a sum of the visible page) and every amount goes
 * through CurrencyAmount so privacy mode masks it.
 */
export function TransactionSummaryStrip({
  summary,
  isLoading = false,
  className,
}: TransactionSummaryStripProps) {
  const showSkeleton = isLoading || !summary;
  const count = summary?.totalCount ?? 0;

  return (
    <section
      aria-label="Filtered transaction totals across all matching transactions"
      aria-busy={showSkeleton || undefined}
      data-slot="ledger-summary"
      className={cn(
        "glass-surface flex min-w-0 flex-wrap items-center gap-x-5 gap-y-2 rounded-xl px-4 py-2.5 text-xs",
        className,
      )}
    >
      <span
        data-slot="ledger-summary-count"
        className="font-medium text-muted-foreground"
      >
        {showSkeleton ? (
          <Skeleton className="h-4 w-28" />
        ) : (
          <>
            <span className="tabular-nums text-foreground">{count}</span>{" "}
            matching {count === 1 ? "transaction" : "transactions"}
          </>
        )}
      </span>
      {showSkeleton ? (
        <span className="flex items-center gap-5" aria-hidden="true">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-4 w-24" />
        </span>
      ) : (
        <dl className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-1">
          <SummaryValue label="Income">
            <CurrencyAmount
              amount={summary.incomeAmount}
              className="text-xs font-semibold text-foreground"
            />
          </SummaryValue>
          <SummaryValue label="Expenses">
            <CurrencyAmount
              amount={summary.expenseAmount}
              className="text-xs font-semibold text-foreground"
            />
          </SummaryValue>
          <SummaryValue label="Net">
            <CurrencyAmount
              amount={summary.netAmount}
              showColor
              className="text-xs font-semibold"
            />
          </SummaryValue>
        </dl>
      )}
    </section>
  );
}

function SummaryValue({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-baseline gap-1.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}
