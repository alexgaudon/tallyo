import { useNavigate } from "@tanstack/react-router";
import { CreditCardIcon } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { DashboardTransactionStats } from "../../../../server/src/routers";
import { formatCalendarDate, relativeCalendarLabel } from "@/lib/calendar-date";
import { CardListEmpty } from "../ui/card-list";
import { CurrencyAmount } from "../ui/currency-amount";

export function TransactionStats({
  data,
  from,
  to,
  onTransactionSelect,
  onViewAll,
}: {
  data: DashboardTransactionStats | undefined;
  from?: string;
  to?: string;
  /** When provided, drill-down opens a lens instead of navigating away. */
  onTransactionSelect?: (transactionId: string, title: string) => void;
  onViewAll?: () => void;
}) {
  const navigate = useNavigate();

  if (!data || data.length === 0) {
    return (
      <CardListEmpty
        icon={<CreditCardIcon className="h-10 w-10 text-muted-foreground" />}
        title="No Transaction Data Available"
        description="Largest transactions will appear here once you have reviewed transactions."
      />
    );
  }

  const handleViewAll = () => {
    if (onViewAll) {
      onViewAll();
      return;
    }
    void navigate({
      to: "/transactions",
      search: { side: "expense", sort: "amount", from, to },
    });
  };

  return (
    <div className="space-y-1">
      <div className="divide-y divide-border/65">
        {data.map((transaction) => (
          <button
            type="button"
            key={transaction.id}
            className="block min-h-11 w-full cursor-pointer rounded px-1.5 py-2.5 text-left transition-colors hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring"
            onClick={() => {
              if (onTransactionSelect) {
                onTransactionSelect(
                  transaction.id,
                  transaction.transactionDetails,
                );
                return;
              }
              void navigate({
                to: "/transactions",
                search: {
                  transactionId: transaction.id,
                  from,
                  to,
                },
              });
            }}
            aria-label={`View transaction ${transaction.transactionDetails}`}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2">
                <div className="shrink-0 rounded-md bg-muted p-1.5">
                  <CreditCardIcon className="size-3.5 text-muted-foreground" />
                </div>
                <div className="min-w-0">
                  <p className="wrap-anywhere text-sm font-medium text-foreground">
                    {transaction.transactionDetails}
                    {transaction.splitGroupId ? (
                      <span className="ml-1.5 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                        Split
                      </span>
                    ) : null}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {transaction.merchantName
                      ? transaction.merchantName
                      : "Unknown Merchant"}
                    {transaction.categoryName
                      ? ` • ${transaction.categoryName}`
                      : ""}
                    {transaction.date ? (
                      <>
                        {" • "}
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span className="cursor-default tabular-nums">
                              {formatCalendarDate(
                                transaction.date,
                                "MMM d, yyyy",
                              )}
                            </span>
                          </TooltipTrigger>
                          <TooltipContent>
                            <span>
                              {relativeCalendarLabel(transaction.date)}
                            </span>
                          </TooltipContent>
                        </Tooltip>
                      </>
                    ) : (
                      " • Unknown Date"
                    )}
                  </p>
                  {transaction.notes ? (
                    <p className="truncate text-xs text-muted-foreground">
                      {transaction.notes}
                    </p>
                  ) : null}
                </div>
              </div>
              <div className="shrink-0 text-right">
                <CurrencyAmount
                  amount={Number(transaction.amount)}
                  className="justify-end text-sm font-medium tabular-nums text-foreground"
                />
              </div>
            </div>
          </button>
        ))}
      </div>
      <div className="border-t border-border/65 pt-1">
        <button
          type="button"
          onClick={handleViewAll}
          className="inline-flex min-h-8 cursor-pointer items-center rounded px-1 text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring"
        >
          View all transactions →
        </button>
      </div>
    </div>
  );
}
