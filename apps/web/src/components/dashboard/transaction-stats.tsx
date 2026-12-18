import { useNavigate } from "@tanstack/react-router";
import { CreditCardIcon } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { DashboardTransactionStats } from "../../../../server/src/routers";
import { CardListEmpty } from "../ui/card-list";
import { CurrencyAmount } from "../ui/currency-amount";

const formatRelativeTime = (dateValue: string | Date) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const transactionDate = new Date(dateValue);
  transactionDate.setHours(0, 0, 0, 0);

  const daysDifference = Math.floor(
    (today.getTime() - transactionDate.getTime()) / (1000 * 60 * 60 * 24),
  );

  if (daysDifference === 0) {
    return "Today";
  } else if (daysDifference === 1) {
    return "Yesterday";
  } else if (daysDifference > 1 && daysDifference < 30) {
    return `${daysDifference} days ago`;
  } else if (daysDifference >= 30 && daysDifference < 365) {
    const months = Math.floor(daysDifference / 30);
    return `${months} ${months === 1 ? "month" : "months"} ago`;
  } else if (daysDifference >= 365) {
    const years = Math.floor(daysDifference / 365);
    return `${years} ${years === 1 ? "year" : "years"} ago`;
  } else if (daysDifference === -1) {
    return "Tomorrow";
  } else if (daysDifference < -1 && daysDifference > -30) {
    return `In ${Math.abs(daysDifference)} days`;
  } else if (daysDifference <= -30 && daysDifference > -365) {
    const months = Math.floor(Math.abs(daysDifference) / 30);
    return `In ${months} ${months === 1 ? "month" : "months"}`;
  } else {
    const years = Math.floor(Math.abs(daysDifference) / 365);
    return `In ${years} ${years === 1 ? "year" : "years"}`;
  }
};

export function TransactionStats({
  data,
  from,
  to,
  onTransactionSelect,
}: {
  data: DashboardTransactionStats | undefined;
  from?: string;
  to?: string;
  /** When provided, drill-down opens a lens instead of navigating away. */
  onTransactionSelect?: (transactionId: string, title: string) => void;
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

  return (
    <div className="divide-y divide-border/65">
      {data.map((transaction) => (
        <button
          type="button"
          key={transaction.id}
          className="block min-h-11 w-full cursor-pointer rounded px-1.5 py-2 text-left transition-colors hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring"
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
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <div className="shrink-0 p-1.5 rounded-md bg-muted">
                <CreditCardIcon className="w-3.5 h-3.5 text-muted-foreground" />
              </div>
              <div className="min-w-0">
                <p className="wrap-anywhere font-medium text-sm text-foreground">
                  {transaction.transactionDetails}
                </p>
                <p className="text-xs text-muted-foreground">
                  {`${
                    transaction.merchantName
                      ? transaction.merchantName
                      : "Unknown Merchant"
                  }${
                    transaction.categoryName
                      ? ` • ${transaction.categoryName}`
                      : ""
                  } • `}
                  {transaction.date ? (
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span className="cursor-default">
                            {new Date(transaction.date).toLocaleDateString(
                              undefined,
                              {
                                year: "numeric",
                                month: "short",
                                day: "numeric",
                              },
                            )}
                          </span>
                        </TooltipTrigger>
                        <TooltipContent>
                          <p>{formatRelativeTime(transaction.date)}</p>
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  ) : (
                    "Unknown Date"
                  )}
                </p>
                {transaction.notes ? (
                  <p className="text-xs text-muted-foreground truncate">
                    {transaction.notes}
                  </p>
                ) : null}
              </div>
            </div>
            <div className="shrink-0 text-right">
              <CurrencyAmount
                amount={Number(transaction.amount)}
                className="text-sm font-medium text-foreground"
              />
            </div>
          </div>
        </button>
      ))}
    </div>
  );
}
