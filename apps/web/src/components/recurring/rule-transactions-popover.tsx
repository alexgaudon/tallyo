import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { format, parseISO } from "date-fns";
import { ArrowUpRightIcon } from "lucide-react";
import { useState } from "react";
import type { RecurringRule } from "@/lib/recurring";
import {
  DEFAULT_VIEW_SEARCH,
  viewToInput,
  type ViewSearch,
} from "@/lib/transaction-view";
import { Button } from "@/components/ui/button";
import { CurrencyAmount } from "@/components/ui/currency-amount";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { orpc } from "@/utils/orpc";

const PAGE_SIZE = 8;

/**
 * The drill-down affordance on a recurring-rule row: a popover listing the
 * transactions the rule matches — the merchant's history when one is linked
 * (the same link the recorded/overdue check uses), the category's otherwise.
 *
 * The popover fetches lazily on open, and its footer deep-links into the full
 * transactions view with the identical filter, where every row action still
 * applies. Pass `showTrigger={false}` with `open`/`onOpenChange` to open it
 * from a row action menu while anchoring it inside the actions cell.
 */
export function RuleTransactionsPopover({
  rule,
  open,
  onOpenChange,
  showTrigger = true,
}: {
  rule: RecurringRule;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  showTrigger?: boolean;
}) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const popoverOpen = open ?? uncontrolledOpen;
  const setPopoverOpen = onOpenChange ?? setUncontrolledOpen;

  const filterByMerchant = Boolean(rule.merchantId);
  const search: ViewSearch = {
    ...DEFAULT_VIEW_SEARCH,
    ...(filterByMerchant
      ? { merchants: [rule.merchantId as string] }
      : { categories: [rule.categoryId as string] }),
    sort: "date",
    page: 1,
    pageSize: PAGE_SIZE,
  };
  const linkSearch = filterByMerchant
    ? { merchants: [rule.merchantId as string] }
    : { categories: [rule.categoryId as string] };

  const { data, isLoading } = useQuery({
    ...orpc.transactions.getView.queryOptions({
      input: viewToInput(search, "ledger"),
    }),
    enabled: popoverOpen,
  });

  const transactions = data?.transactions ?? [];
  const total = data?.pagination.total ?? 0;

  return (
    <Popover open={popoverOpen} onOpenChange={setPopoverOpen}>
      {showTrigger ? (
        <PopoverTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="size-11 text-muted-foreground hover:bg-muted/60 hover:text-foreground lg:size-9"
            aria-label={`Transactions matching ${rule.name}`}
            title="Matching transactions"
          >
            <ArrowUpRightIcon className="size-4" />
          </Button>
        </PopoverTrigger>
      ) : (
        <PopoverAnchor asChild>
          <span aria-hidden="true" className="inline-block size-0" />
        </PopoverAnchor>
      )}
      <PopoverContent
        align="end"
        aria-label={`Transactions matching ${rule.name}`}
        className="w-80 max-w-[calc(100vw-1rem)] p-0"
      >
        <div className="flex items-center justify-between gap-2 border-b border-border/40 px-3 py-2">
          <span className="text-sm font-semibold text-foreground">
            {filterByMerchant ? rule.merchantName : rule.categoryName}{" "}
            transactions
          </span>
          <span className="text-xs text-muted-foreground tabular-nums">
            {total} total
          </span>
        </div>

        {isLoading ? (
          <p className="px-3 py-6 text-center text-xs text-muted-foreground">
            Loading transactions...
          </p>
        ) : transactions.length === 0 ? (
          <p className="px-3 py-6 text-center text-xs text-muted-foreground">
            No transactions match this rule yet.
          </p>
        ) : (
          <div className="max-h-64 divide-y divide-border/40 overflow-y-auto overscroll-contain">
            {transactions.map((tx) => (
              <div
                key={tx.id}
                className="flex items-center gap-2 px-3 py-2 transition-soft hover:bg-muted/40"
              >
                <span className="w-20 shrink-0 text-xs text-muted-foreground tabular-nums">
                  {format(parseISO(tx.date), "MMM d, yyyy")}
                </span>
                <span
                  className="min-w-0 flex-1 truncate text-xs text-foreground/90"
                  title={tx.transactionDetails}
                >
                  {tx.transactionDetails}
                </span>
                <CurrencyAmount
                  amount={tx.amount}
                  showColor
                  className="text-xs font-medium"
                />
              </div>
            ))}
          </div>
        )}

        <div className="border-t border-border/40 px-3 py-2">
          <Link
            to="/transactions"
            search={linkSearch}
            className="text-xs text-muted-foreground underline-offset-4 transition-soft hover:text-foreground hover:underline"
          >
            Open in transactions →
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
