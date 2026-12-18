import { useNavigate } from "@tanstack/react-router";
import { format, parseISO } from "date-fns";
import { Check, MoreHorizontal, Repeat, Split, Trash } from "lucide-react";
import { memo, useEffect, useRef, useState } from "react";
import { formatCategoryText } from "@/components/categories/category-select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CurrencyAmount } from "@/components/ui/currency-amount";
import { EntityPicker } from "@/components/ui/entity-picker";
import {
  ManagementTableCell,
  ManagementTableRow,
} from "@/components/ui/management-table";
import {
  RowActionButton,
  RowActionMenu,
  RowActions,
} from "@/components/ui/row-actions";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type {
  LedgerTransaction,
  TransactionMutations,
  TransactionPendingKind,
} from "@/hooks/use-transaction-mutations";
import type { MerchantWithKeywordsAndCategory } from "../../../../server/src/routers";
import {
  CategorySuggestionButton,
  MerchantSuggestionButton,
} from "./suggestion-button";

function parseTransactionDate(dateValue: string | Date) {
  if (typeof dateValue === "string") {
    const match = dateValue.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) {
      return new Date(
        Number.parseInt(match[1], 10),
        Number.parseInt(match[2], 10) - 1,
        Number.parseInt(match[3], 10),
      );
    }
    const parsed = parseISO(dateValue);
    return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  }
  return new Date(
    dateValue.getFullYear(),
    dateValue.getMonth(),
    dateValue.getDate(),
  );
}

function isUpcomingTransaction(dateValue: string | Date) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const transactionDate = parseTransactionDate(dateValue);
  transactionDate.setHours(0, 0, 0, 0);
  const daysDifference =
    Math.floor(
      (transactionDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24),
    ) + 1;
  return daysDifference >= 2 && daysDifference <= 30;
}

function formatRelativeTime(dateValue: string | Date) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const transactionDate = parseTransactionDate(dateValue);
  transactionDate.setHours(0, 0, 0, 0);
  const daysDifference = Math.floor(
    (today.getTime() - transactionDate.getTime()) / (1000 * 60 * 60 * 24),
  );

  if (daysDifference === 0) return "Today";
  if (daysDifference === 1) return "Yesterday";
  if (daysDifference > 1 && daysDifference < 30)
    return `${daysDifference} days ago`;
  if (daysDifference >= 30 && daysDifference < 365) {
    const months = Math.floor(daysDifference / 30);
    return `${months} ${months === 1 ? "month" : "months"} ago`;
  }
  if (daysDifference >= 365) {
    const years = Math.floor(daysDifference / 365);
    return `${years} ${years === 1 ? "year" : "years"} ago`;
  }
  if (daysDifference === -1) return "Tomorrow";
  if (daysDifference < -1 && daysDifference > -30)
    return `In ${Math.abs(daysDifference)} days`;
  if (daysDifference <= -30 && daysDifference > -365) {
    const months = Math.floor(Math.abs(daysDifference) / 30);
    return `In ${months} ${months === 1 ? "month" : "months"}`;
  }
  const years = Math.floor(Math.abs(daysDifference) / 365);
  return `In ${years} ${years === 1 ? "year" : "years"}`;
}

interface TransactionRowProps {
  transaction: LedgerTransaction;
  suggestedMerchant?: MerchantWithKeywordsAndCategory | null;
  isDevMode?: boolean;
  /** Which action is currently in flight for this row, if any. */
  pendingKind?: TransactionPendingKind | null;
  mutations: TransactionMutations;
  onCustomSplit: (transaction: LedgerTransaction) => void;
  onEditMerchant: (merchantId: string) => void;
  onEditCategory: (categoryId: string) => void;
  onCreateMerchant: () => void;
  onCreateCategory: () => void;
  onMerchantClick?: (merchantId: string) => void;
  onCategoryClick?: (categoryId: string) => void;
}

export const TransactionRow = memo(function TransactionRow({
  transaction,
  suggestedMerchant,
  isDevMode = false,
  pendingKind = null,
  mutations,
  onCustomSplit,
  onEditMerchant,
  onEditCategory,
  onCreateMerchant,
  onCreateCategory,
  onMerchantClick,
  onCategoryClick,
}: TransactionRowProps) {
  const date = parseTransactionDate(transaction.date);
  const isUpcoming = isUpcomingTransaction(transaction.date);
  const isSplit = Boolean(transaction.splitGroupId);

  const [note, setNote] = useState(transaction.notes ?? "");
  const noteFocusedRef = useRef(false);

  useEffect(() => {
    if (!noteFocusedRef.current) {
      setNote(transaction.notes ?? "");
    }
  }, [transaction.notes]);

  const missingAssignment =
    !transaction.category || !transaction.merchant
      ? !transaction.category && !transaction.merchant
        ? "Choose a merchant and category to finish review"
        : !transaction.category
          ? "Choose a category to finish review"
          : "Choose a merchant to finish review"
      : null;
  const isReviewDisabled = !transaction.reviewed && Boolean(missingAssignment);

  const showSuggestedMerchant =
    Boolean(suggestedMerchant) &&
    !transaction.merchant &&
    !transaction.reviewed;

  const handleQuickSplit = () => {
    const absAmount = Math.abs(transaction.amount);
    const sign = transaction.amount < 0 ? -1 : 1;
    const firstHalf = Math.ceil(absAmount / 2);
    const secondHalf = absAmount - firstHalf;
    mutations.splitTransaction({
      id: transaction.id,
      splits: [
        { amount: firstHalf * sign, categoryId: null },
        { amount: secondHalf * sign, categoryId: null },
      ],
    });
  };

  const navigate = useNavigate();

  /**
   * Open the recurring page with the create dialog prefilled from this
   * transaction: a forecast template, never a ledger write.
   */
  const handleMakeRecurring = () => {
    const name = transaction.merchant?.name ?? transaction.transactionDetails;
    const date =
      typeof transaction.date === "string"
        ? transaction.date
        : format(parseTransactionDate(transaction.date), "yyyy-MM-dd");
    navigate({
      to: "/recurring",
      search: {
        newRule: "open",
        name: name.slice(0, 100),
        amount: String(Math.abs(transaction.amount) / 100),
        income: transaction.amount > 0,
        anchor: date,
        merchantId: transaction.merchant?.id,
        categoryId: transaction.category?.id,
      },
    });
  };

  return (
    <ManagementTableRow
      accent={!transaction.reviewed}
      aria-busy={pendingKind ? true : undefined}
      className="grid grid-cols-2 items-start gap-x-3 gap-y-1.5 px-3 py-2.5 @min-[60rem]:h-13 @min-[60rem]:items-center @min-[60rem]:gap-0 @min-[60rem]:px-0 @min-[60rem]:py-0 @min-[60rem]:[&>td]:py-1.5"
    >
      {/* Date */}
      <ManagementTableCell
        label="Date"
        className="col-start-1 row-start-1 self-center @min-[60rem]:col-auto @min-[60rem]:row-auto @min-[60rem]:self-auto"
      >
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="cursor-default whitespace-nowrap">
                {format(date, "MMM d, yyyy")}
              </span>
            </TooltipTrigger>
            <TooltipContent>
              <p>{formatRelativeTime(transaction.date)}</p>
            </TooltipContent>
          </Tooltip>
          {isUpcoming && (
            <span
              className="h-2 w-2 shrink-0 rounded-full bg-accent"
              title="Upcoming transaction"
            />
          )}
          {isSplit && (
            <Badge variant="outline" className="px-1 py-0 text-[10px]">
              Split
            </Badge>
          )}
        </div>
      </ManagementTableCell>

      {/* Merchant */}
      <ManagementTableCell
        label="Merchant"
        className="col-span-2 @min-[60rem]:col-span-1"
      >
        {/* The raw bank descriptor: the thing you actually match a merchant
            against, and the input to keyword matching. */}
        <div
          className="mb-1 truncate text-xs text-muted-foreground @min-[60rem]:mb-0.5"
          title={transaction.transactionDetails}
        >
          {transaction.transactionDetails}
        </div>
        {showSuggestedMerchant && suggestedMerchant ? (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="mb-1 h-7 w-full justify-start text-left text-xs font-normal"
            disabled={pendingKind === "merchant"}
            onClick={() =>
              mutations.updateMerchant({
                id: transaction.id,
                merchantId: suggestedMerchant.id,
              })
            }
          >
            <span className="truncate">
              Use suggested merchant:{" "}
              <span className="font-medium">{suggestedMerchant.name}</span>
            </span>
          </Button>
        ) : null}
        {transaction.reviewed ? (
          transaction.merchant ? (
            <Button
              variant="ghost"
              size="sm"
              className="h-auto max-w-full justify-start p-1 text-muted-foreground transition-soft hover:bg-muted/50 hover:text-foreground @min-[60rem]:py-0.5"
              onClick={() =>
                transaction.merchant &&
                onMerchantClick?.(transaction.merchant.id)
              }
            >
              <span className="truncate">{transaction.merchant.name}</span>
            </Button>
          ) : (
            <span className="text-sm text-muted-foreground">No merchant</span>
          )
        ) : (
          <div className="flex flex-col gap-1">
            <MerchantSuggestionButton
              transaction={transaction}
              disabled={pendingKind === "merchant"}
              onApply={(merchantId) =>
                mutations.updateMerchant({ id: transaction.id, merchantId })
              }
            />
            <EntityPicker
              kind="merchant"
              value={transaction.merchant?.id ?? null}
              onChange={(next) =>
                mutations.updateMerchant({
                  id: transaction.id,
                  merchantId: next as string | null,
                })
              }
              placeholder="Select merchant..."
              className="w-full"
              allowClear
              allowCreate
              allowEdit
              disabled={pendingKind === "merchant"}
              onCreate={onCreateMerchant}
              onEdit={onEditMerchant}
              transactionDetails={transaction.transactionDetails}
            />
          </div>
        )}
        {isDevMode && transaction.externalId ? (
          <span className="mt-0.5 block truncate font-mono text-[10px] text-muted-foreground">
            {transaction.externalId}
          </span>
        ) : null}
      </ManagementTableCell>

      {/* Category */}
      <ManagementTableCell
        label="Category"
        className="col-span-2 @min-[60rem]:col-span-1"
      >
        {transaction.reviewed ? (
          <div className="flex items-center gap-2">
            {transaction.category ? (
              <Button
                variant="ghost"
                size="sm"
                title={formatCategoryText(transaction.category)}
                className="h-auto w-full min-w-0 justify-start p-1 text-muted-foreground transition-soft hover:bg-muted/50 hover:text-foreground"
                onClick={() =>
                  transaction.category &&
                  onCategoryClick?.(transaction.category.id)
                }
              >
                <span className="flex min-w-0 flex-col items-start text-left leading-tight">
                  {transaction.category.parentCategory ? (
                    <span className="max-w-full truncate text-[11px] text-muted-foreground">
                      {transaction.category.parentCategory.name}
                    </span>
                  ) : null}
                  <span className="max-w-full truncate text-sm text-foreground">
                    {transaction.category.name}
                  </span>
                </span>
              </Button>
            ) : (
              <span className="text-sm text-muted-foreground">No category</span>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-1">
            <CategorySuggestionButton
              transaction={transaction}
              disabled={pendingKind === "category"}
              onApply={(categoryId) =>
                mutations.updateCategory({ id: transaction.id, categoryId })
              }
            />
            <EntityPicker
              kind="category"
              value={transaction.category?.id ?? null}
              onChange={(next) =>
                mutations.updateCategory({
                  id: transaction.id,
                  categoryId: next as string | null,
                })
              }
              placeholder="Select category..."
              className="w-full"
              allowClear
              allowCreate
              allowEdit
              disabled={pendingKind === "category"}
              onCreate={onCreateCategory}
              onEdit={onEditCategory}
            />
          </div>
        )}
      </ManagementTableCell>

      {/* Notes */}
      <ManagementTableCell
        label="Notes"
        className="col-span-2 @min-[60rem]:col-span-1"
      >
        <input
          type="text"
          value={note}
          onFocus={() => {
            noteFocusedRef.current = true;
          }}
          onChange={(event) => setNote(event.target.value)}
          onBlur={() => {
            noteFocusedRef.current = false;
            const next = note === "" ? null : note;
            if ((transaction.notes ?? null) !== next) {
              mutations.updateNotes({ id: transaction.id, notes: next });
            }
          }}
          placeholder="Add notes..."
          aria-label="Transaction notes"
          className="h-11 w-full rounded-md border border-input bg-background/80 px-2 text-base transition-soft focus:outline-none focus:ring-2 focus:ring-ring/70 disabled:cursor-not-allowed disabled:opacity-50 @min-[60rem]:h-9 @min-[60rem]:text-sm"
          disabled={pendingKind === "notes"}
        />
      </ManagementTableCell>

      {/* Amount — kept after Notes so DOM order matches the desktop header
          order; mobile grid placement still pins it beside the date. */}
      <ManagementTableCell
        label="Amount"
        align="right"
        className="col-start-2 row-start-1 @min-[60rem]:col-auto @min-[60rem]:row-auto"
      >
        <div className="flex justify-end">
          <CurrencyAmount
            amount={transaction.amount}
            showColor
            className="text-base font-semibold"
          />
        </div>
      </ManagementTableCell>

      {/* Actions */}
      <ManagementTableCell className="col-span-2 @min-[60rem]:col-span-1">
        <RowActions>
          <RowActionButton
            label={
              transaction.reviewed ? "Mark as unreviewed" : "Mark as reviewed"
            }
            tooltip={isReviewDisabled ? missingAssignment : undefined}
            tone={transaction.reviewed ? "positive" : "default"}
            disabled={isReviewDisabled || pendingKind === "review"}
            onClick={() => mutations.toggleReviewed({ id: transaction.id })}
          >
            <Check className="size-4" />
          </RowActionButton>

          {!isSplit ? (
            <RowActionMenu
              label={
                transaction.reviewed ? "More actions" : "Split transaction"
              }
              icon={
                transaction.reviewed ? (
                  <MoreHorizontal className="size-4" />
                ) : (
                  <Split className="size-4" />
                )
              }
              groups={[
                ...(!transaction.reviewed
                  ? [
                      {
                        items: [
                          {
                            id: "split-half",
                            label: "Split in half",
                            onSelect: handleQuickSplit,
                          },
                          {
                            id: "custom-split",
                            label: "Custom split...",
                            onSelect: () => onCustomSplit(transaction),
                          },
                        ],
                      },
                    ]
                  : []),
                {
                  items: [
                    {
                      id: "make-recurring",
                      label: "Make recurring...",
                      icon: <Repeat className="size-4" />,
                      onSelect: handleMakeRecurring,
                    },
                  ],
                },
              ]}
            />
          ) : null}

          <AlertDialog>
            <AlertDialogTrigger asChild>
              <RowActionButton label="Delete transaction" tone="destructive">
                <Trash className="size-4" />
              </RowActionButton>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete Transaction</AlertDialogTitle>
              </AlertDialogHeader>
              <AlertDialogDescription>
                Are you sure you want to delete this transaction?
              </AlertDialogDescription>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() =>
                    mutations.deleteTransaction({ id: transaction.id })
                  }
                >
                  Delete
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </RowActions>
      </ManagementTableCell>
    </ManagementTableRow>
  );
});
