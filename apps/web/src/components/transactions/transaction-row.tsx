import { useNavigate } from "@tanstack/react-router";
import { format, parseISO } from "date-fns";
import { Check, MoreHorizontal, Repeat, Trash } from "lucide-react";
import {
  memo,
  type KeyboardEvent,
  type MouseEvent,
  type SyntheticEvent,
} from "react";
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
import { getMissingAssignment } from "@/lib/transaction-detail";
import { cn } from "@/lib/utils";
import type { MerchantWithKeywordsAndCategory } from "../../../../server/src/routers";
import { SelectionCheckbox } from "./selection-checkbox";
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

/**
 * Keep pointer and keyboard events from row controls (buttons, pickers, notes,
 * menus and dialogs they open) from bubbling into a row-level detail trigger.
 * Portalled menu/dialog events still traverse the React tree, so wrapping the
 * controls catches them too.
 */
function stopRowActivation(event: SyntheticEvent) {
  event.stopPropagation();
}

function TransactionNotesPresence({
  transaction,
}: {
  transaction: LedgerTransaction;
}) {
  const savedNote = transaction.notes ?? "";
  const hasNote = savedNote.length > 0;

  return (
    <span
      className={cn(
        "block min-w-0 truncate px-1 text-xs",
        hasNote ? "text-muted-foreground" : "text-muted-foreground/60",
      )}
      title={hasNote ? savedNote : undefined}
    >
      {hasNote ? savedNote : "—"}
    </span>
  );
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
  onOpenTransaction?: (transactionId: string) => void;
  selected?: boolean;
  /** Bulk checkbox selection, independent from keyboard active row selection. */
  checked?: boolean;
  onToggleChecked?: () => void;
  selectionDisabled?: boolean;
  onRowFocus?: (transactionId: string) => void;
  onNavigateRow?: (transactionId: string, direction: 1 | -1) => void;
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
  onOpenTransaction,
  selected = false,
  checked = false,
  onToggleChecked,
  selectionDisabled = false,
  onRowFocus,
  onNavigateRow,
}: TransactionRowProps) {
  const date = parseTransactionDate(transaction.date);
  const isUpcoming = isUpcomingTransaction(transaction.date);
  const isSplit = Boolean(transaction.splitGroupId);

  const missingAssignment = getMissingAssignment(transaction);
  const isReviewDisabled = !transaction.reviewed && Boolean(missingAssignment);

  const showSuggestedMerchant =
    Boolean(suggestedMerchant) &&
    !transaction.merchant &&
    !transaction.reviewed;

  const statementDetail = transaction.transactionDetails?.trim() ?? "";
  const merchantLabel = transaction.merchant?.name ?? statementDetail;
  const showSecondaryDetail = Boolean(transaction.merchant && statementDetail);

  const handleQuickSplit = () => {
    const absAmount = Math.abs(transaction.amount);
    const sign = transaction.amount < 0 ? -1 : 1;
    const firstHalf = Math.ceil(absAmount / 2);
    const secondHalf = absAmount - firstHalf;
    void mutations.splitTransaction({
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
    void navigate({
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

  const handleRowClick = (event: MouseEvent<HTMLTableRowElement>) => {
    if (!onOpenTransaction) return;
    const target = event.target as HTMLElement | null;
    if (
      target?.closest(
        "button, a, input, textarea, select, [role='button'], [role='combobox'], [role='menu'], [role='menuitem'], [role='dialog'], [role='alertdialog']",
      )
    ) {
      return;
    }
    event.currentTarget.focus({ preventScroll: true });
    onOpenTransaction(transaction.id);
  };

  const hasSelection = Boolean(onToggleChecked);

  const handleRowKeyDown = (event: KeyboardEvent<HTMLTableRowElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!onNavigateRow) return;
      event.preventDefault();
      onNavigateRow(transaction.id, event.key === "ArrowDown" ? 1 : -1);
      return;
    }
    if (!onOpenTransaction) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onOpenTransaction(transaction.id);
    }
  };

  return (
    <ManagementTableRow
      aria-busy={pendingKind ? true : undefined}
      aria-label={
        onOpenTransaction
          ? `Open transaction details for ${merchantLabel || "transaction"}`
          : undefined
      }
      aria-keyshortcuts={onOpenTransaction ? "Enter" : undefined}
      selected={selected && !pendingKind}
      data-bulk-selected={checked ? "true" : undefined}
      data-review-state={transaction.reviewed ? "reviewed" : "unreviewed"}
      tabIndex={onOpenTransaction ? 0 : undefined}
      onClick={onOpenTransaction ? handleRowClick : undefined}
      onFocus={(event) => {
        if (event.target === event.currentTarget) {
          onRowFocus?.(transaction.id);
        }
      }}
      onKeyDown={
        onOpenTransaction || onNavigateRow ? handleRowKeyDown : undefined
      }
      className={cn(
        hasSelection
          ? "grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1.5 px-3 py-2.5 @min-[60rem]:h-12 @min-[60rem]:items-center @min-[60rem]:gap-0 @min-[60rem]:px-0 @min-[60rem]:py-0 @min-[60rem]:[&>td]:py-1"
          : "grid grid-cols-2 items-start gap-x-3 gap-y-1.5 px-3 py-2.5 @min-[60rem]:h-12 @min-[60rem]:items-center @min-[60rem]:gap-0 @min-[60rem]:px-0 @min-[60rem]:py-0 @min-[60rem]:[&>td]:py-1",
        checked && "bg-accent/5",
        !transaction.reviewed &&
          "border-l-2 border-l-warning @min-[60rem]:border-l-0 @min-[60rem]:[&>td:first-child]:border-l-2 @min-[60rem]:[&>td:first-child]:border-l-warning",
        onOpenTransaction &&
          "cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring",
      )}
    >
      {hasSelection ? (
        <ManagementTableCell className="col-start-1 row-start-1 self-start py-0 @min-[60rem]:w-10 @min-[60rem]:px-0 @min-[60rem]:text-center @min-[60rem]:py-1">
          <SelectionCheckbox
            label={`Select transaction ${
              merchantLabel || transaction.transactionDetails || transaction.id
            }`}
            checked={checked}
            disabled={selectionDisabled || Boolean(pendingKind)}
            onChange={() => onToggleChecked?.()}
          />
        </ManagementTableCell>
      ) : null}

      {/* Date */}
      <ManagementTableCell
        label="Date"
        className={
          hasSelection
            ? "col-start-2 row-start-1 self-start @min-[60rem]:col-auto @min-[60rem]:row-auto @min-[60rem]:self-auto"
            : "col-start-1 row-start-1 self-start @min-[60rem]:col-auto @min-[60rem]:row-auto @min-[60rem]:self-auto"
        }
      >
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs tabular-nums text-muted-foreground">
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
              className="h-2 w-2 shrink-0 rounded-full bg-muted-foreground"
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

      {/* Merchant — normalized name first, statement detail second, with the
          raw description as the fallback when no merchant is assigned. */}
      <ManagementTableCell
        label="Merchant"
        className={
          hasSelection
            ? "col-span-3 col-start-1 row-start-2 @min-[60rem]:col-span-1 @min-[60rem]:col-start-auto @min-[60rem]:row-auto"
            : "col-span-2 col-start-1 row-start-2 @min-[60rem]:col-span-1 @min-[60rem]:col-start-auto @min-[60rem]:row-auto"
        }
      >
        <div className="flex min-w-0 flex-col gap-0.5">
          {transaction.reviewed ? (
            <>
              {transaction.merchant ? (
                <div
                  className="min-w-0"
                  onClick={stopRowActivation}
                  onKeyDown={stopRowActivation}
                >
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    title={transaction.merchant.name}
                    className="h-auto max-w-full min-w-0 justify-start px-1 py-0 text-left text-sm font-medium text-foreground transition-soft hover:bg-muted/50"
                    onClick={() =>
                      transaction.merchant &&
                      onMerchantClick?.(transaction.merchant.id)
                    }
                  >
                    <span className="truncate">
                      {transaction.merchant.name}
                    </span>
                  </Button>
                </div>
              ) : (
                <span
                  className="block min-w-0 truncate px-1 text-sm text-foreground"
                  title={merchantLabel}
                >
                  {merchantLabel || "No description"}
                </span>
              )}
              {showSecondaryDetail ? (
                <span
                  className="block min-w-0 truncate px-1 text-xs text-muted-foreground"
                  title={statementDetail}
                >
                  {statementDetail}
                </span>
              ) : null}
            </>
          ) : (
            <div
              className="flex min-w-0 flex-col gap-0.5"
              onClick={stopRowActivation}
              onKeyDown={stopRowActivation}
            >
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
                className="h-auto min-h-10 w-full gap-1 px-2 py-0.5 text-sm @min-[60rem]:min-h-7"
                allowClear
                allowCreate
                allowEdit
                disabled={pendingKind === "merchant"}
                onCreate={onCreateMerchant}
                onEdit={onEditMerchant}
                transactionDetails={transaction.transactionDetails}
              />
              {showSecondaryDetail ? (
                <span
                  className="block min-w-0 truncate px-1 text-xs text-muted-foreground"
                  title={statementDetail}
                >
                  {statementDetail}
                </span>
              ) : null}
              {showSuggestedMerchant && suggestedMerchant ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="h-7 w-full min-w-0 justify-start text-left text-xs font-normal"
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
                    <span className="font-medium">
                      {suggestedMerchant.name}
                    </span>
                  </span>
                </Button>
              ) : null}
              <MerchantSuggestionButton
                transaction={transaction}
                disabled={pendingKind === "merchant"}
                onApply={(merchantId) =>
                  mutations.updateMerchant({ id: transaction.id, merchantId })
                }
              />
            </div>
          )}
          {isDevMode && transaction.externalId ? (
            <span className="mt-0.5 block min-w-0 truncate font-mono text-[10px] text-muted-foreground">
              {transaction.externalId}
            </span>
          ) : null}
        </div>
      </ManagementTableCell>

      {/* Category — keeps the parent context above the child name. */}
      <ManagementTableCell
        label="Category"
        className={
          hasSelection
            ? "col-start-2 row-start-4 min-w-0 @min-[60rem]:col-auto @min-[60rem]:row-auto"
            : "col-start-1 row-start-4 min-w-0 @min-[60rem]:col-auto @min-[60rem]:row-auto"
        }
      >
        {transaction.reviewed ? (
          transaction.category ? (
            <div
              className="min-w-0"
              onClick={stopRowActivation}
              onKeyDown={stopRowActivation}
            >
              <Button
                type="button"
                variant="ghost"
                size="sm"
                title={formatCategoryText(transaction.category)}
                className="h-auto w-full min-w-0 justify-start px-1 py-0 text-left text-muted-foreground transition-soft hover:bg-muted/50 hover:text-foreground"
                onClick={() =>
                  transaction.category &&
                  onCategoryClick?.(transaction.category.id)
                }
              >
                <span className="flex min-w-0 flex-col items-start leading-tight">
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
            </div>
          ) : (
            <span className="block truncate px-1 text-xs text-muted-foreground">
              No category
            </span>
          )
        ) : (
          <div
            className="flex min-w-0 flex-col gap-0.5"
            onClick={stopRowActivation}
            onKeyDown={stopRowActivation}
          >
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
              className="h-auto min-h-10 w-full gap-1 px-2 py-0.5 text-sm @min-[60rem]:min-h-7"
              allowClear
              allowCreate
              allowEdit
              disabled={pendingKind === "category"}
              onCreate={onCreateCategory}
              onEdit={onEditCategory}
            />
            <CategorySuggestionButton
              transaction={transaction}
              disabled={pendingKind === "category"}
              onApply={(categoryId) =>
                mutations.updateCategory({ id: transaction.id, categoryId })
              }
            />
          </div>
        )}
      </ManagementTableCell>

      {/* Notes — presence indicator; editing lives in the detail drawer. */}
      <ManagementTableCell
        label="Notes"
        className={
          hasSelection
            ? "col-start-3 row-start-4 min-w-0 @min-[60rem]:col-auto @min-[60rem]:row-auto"
            : "col-start-2 row-start-4 min-w-0 @min-[60rem]:col-auto @min-[60rem]:row-auto"
        }
      >
        <TransactionNotesPresence transaction={transaction} />
      </ManagementTableCell>

      {/* Amount — kept after Notes so DOM order matches the desktop header
          order; mobile grid placement still pins it beside the date. */}
      <ManagementTableCell
        label="Amount"
        align="right"
        className={
          hasSelection
            ? "col-start-3 row-start-1 justify-self-end self-start @min-[60rem]:col-auto @min-[60rem]:row-auto @min-[60rem]:self-auto"
            : "col-start-2 row-start-1 justify-self-end self-start @min-[60rem]:col-auto @min-[60rem]:row-auto @min-[60rem]:self-auto"
        }
      >
        <div className="flex min-w-0 max-w-full justify-end overflow-hidden">
          <CurrencyAmount
            amount={transaction.amount}
            className="text-xs font-semibold text-foreground sm:text-sm"
          />
        </div>
      </ManagementTableCell>

      {/* Status — the only amber state on the row. */}
      <ManagementTableCell
        className={
          hasSelection
            ? "col-start-2 row-start-3 self-center @min-[60rem]:col-auto @min-[60rem]:row-auto @min-[60rem]:self-auto"
            : "col-start-1 row-start-3 self-center @min-[60rem]:col-auto @min-[60rem]:row-auto @min-[60rem]:self-auto"
        }
      >
        <div
          className="min-w-0"
          onClick={stopRowActivation}
          onKeyDown={stopRowActivation}
        >
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={
              transaction.reviewed ? "Mark as unreviewed" : "Mark as reviewed"
            }
            title={
              isReviewDisabled ? (missingAssignment ?? undefined) : undefined
            }
            disabled={isReviewDisabled || pendingKind === "review"}
            onClick={() => mutations.toggleReviewed({ id: transaction.id })}
            className={cn(
              "h-11 max-w-full justify-start gap-1 px-1 text-xs font-medium @min-[60rem]:h-8 @min-[60rem]:gap-1.5 @min-[60rem]:px-1.5",
              transaction.reviewed
                ? "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                : "text-warning hover:bg-warning/10 hover:text-warning",
            )}
          >
            {transaction.reviewed ? (
              <Check className="size-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <span
                className="size-2 shrink-0 rounded-full bg-warning"
                aria-hidden="true"
              />
            )}
            <span className="truncate">
              {transaction.reviewed ? "Reviewed" : "Needs review"}
            </span>
          </Button>
        </div>
      </ManagementTableCell>

      {/* Actions */}
      <ManagementTableCell
        className={
          hasSelection
            ? "col-start-3 row-start-3 justify-self-end self-center @min-[60rem]:col-auto @min-[60rem]:row-auto @min-[60rem]:self-auto"
            : "col-start-2 row-start-3 justify-self-end self-center @min-[60rem]:col-auto @min-[60rem]:row-auto @min-[60rem]:self-auto"
        }
      >
        <div
          className="flex justify-end"
          onClick={stopRowActivation}
          onKeyDown={stopRowActivation}
        >
          <RowActions className="lg:gap-0.5 @min-[60rem]:gap-1">
            <RowActionMenu
              label="More actions"
              icon={<MoreHorizontal className="size-4" />}
              triggerClassName="lg:size-11 @min-[60rem]:size-9"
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

            <AlertDialog>
              <AlertDialogTrigger asChild>
                <RowActionButton
                  label="Delete transaction"
                  tone="destructive"
                  className="lg:size-11 @min-[60rem]:size-9"
                >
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
        </div>
      </ManagementTableCell>
    </ManagementTableRow>
  );
});
