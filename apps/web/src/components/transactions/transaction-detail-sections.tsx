import { format, parseISO } from "date-fns";
import type { ReactNode, RefObject } from "react";
import { formatCategoryText } from "@/components/categories/format-category";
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
import { Textarea } from "@/components/ui/textarea";
import type { TransactionReviewNavigation } from "@/hooks/use-transaction-review-navigation";
import type {
  LedgerTransaction,
  TransactionMutations,
  TransactionPendingKind,
} from "@/hooks/use-transaction-mutations";
import { cn } from "@/lib/utils";
import {
  CategorySuggestionButton,
  MerchantSuggestionButton,
} from "./suggestion-button";

function formatDrawerDate(dateValue: string | Date) {
  if (dateValue instanceof Date) {
    return format(dateValue, "EEEE, MMMM d, yyyy");
  }
  const match = dateValue.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const date = match
    ? new Date(
        Number.parseInt(match[1], 10),
        Number.parseInt(match[2], 10) - 1,
        Number.parseInt(match[3], 10),
      )
    : parseISO(dateValue);
  if (Number.isNaN(date.getTime())) return "Unknown date";
  return format(date, "EEEE, MMMM d, yyyy");
}

export function ShortcutKey({ children }: { children: ReactNode }) {
  return (
    <kbd
      aria-hidden="true"
      className="ml-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded border border-current px-1 font-mono text-[10px] leading-none opacity-75"
    >
      {children}
    </kbd>
  );
}

export function TransactionDrawerUnavailable({
  isLoading,
  recordId,
}: {
  isLoading: boolean;
  recordId: string | null;
}) {
  if (isLoading) {
    return (
      <p className="text-sm text-muted-foreground">Loading transaction…</p>
    );
  }
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        This transaction isn&apos;t available in the current ledger view. It may
        have been removed, split, or filtered out.
      </p>
      {recordId ? (
        <p className="text-xs text-muted-foreground">
          Transaction ID:{" "}
          <span className="font-mono break-all">{recordId}</span>
        </p>
      ) : null}
    </div>
  );
}

export function TransactionDrawerReviewSection({
  transaction,
  missingAssignment,
  reviewNavigation,
  isReviewBusy,
  currentReviewError,
  currentReviewStatus,
  onNextUnreviewed,
}: {
  transaction: LedgerTransaction;
  missingAssignment: string | null;
  reviewNavigation?: TransactionReviewNavigation;
  isReviewBusy: boolean;
  currentReviewError: { message: string } | null;
  currentReviewStatus: { message: string } | null;
  onNextUnreviewed: () => void;
}) {
  return (
    <section
      aria-label="Amount and review state"
      className="rounded-xl border border-border/70 bg-muted/20 p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted-foreground">Amount</p>
          <CurrencyAmount
            amount={transaction.amount}
            className="mt-1 text-2xl font-semibold text-foreground"
          />
        </div>
        <Badge
          variant={transaction.reviewed ? "secondary" : "warning"}
          className="mt-0.5"
        >
          {transaction.reviewed ? "Reviewed" : "Needs review"}
        </Badge>
      </div>
      <div className="mt-4 flex flex-col gap-2 border-t border-border/60 pt-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-1">
            <p className="text-xs text-muted-foreground">
              {transaction.reviewed
                ? "This transaction has been reviewed."
                : (missingAssignment ??
                  "Review this transaction to finish processing it.")}
            </p>
            {reviewNavigation ? (
              <p className="text-xs text-muted-foreground">
                {transaction.reviewed
                  ? "N next unreviewed · Esc close"
                  : "R mark reviewed · N next unreviewed · Esc close"}
              </p>
            ) : null}
          </div>
          {reviewNavigation ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full sm:w-auto"
              disabled={isReviewBusy}
              aria-keyshortcuts="N"
              onClick={onNextUnreviewed}
            >
              Next unreviewed
              <ShortcutKey>N</ShortcutKey>
            </Button>
          ) : null}
        </div>
        {currentReviewError ? (
          <p role="alert" className="text-xs text-destructive">
            {currentReviewError.message}
          </p>
        ) : null}
        {currentReviewStatus ? (
          <p role="status" className="text-xs text-muted-foreground">
            {currentReviewStatus.message}
          </p>
        ) : null}
      </div>
    </section>
  );
}

export function TransactionDrawerAssignmentSection({
  sectionRef,
  labelId,
  label,
  needsRequired,
  children,
}: {
  sectionRef: RefObject<HTMLElement | null>;
  labelId: string;
  label: string;
  needsRequired: boolean;
  children: ReactNode;
}) {
  return (
    <section
      ref={sectionRef}
      tabIndex={-1}
      aria-labelledby={labelId}
      className={cn(
        "space-y-2 rounded-xl border p-4 focus:outline-2 focus:outline-offset-2 focus:outline-ring",
        needsRequired
          ? "border-warning/40 bg-warning/[0.04]"
          : "border-border/70",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div id={labelId} className="text-sm font-semibold text-foreground">
          {label}
        </div>
        {needsRequired ? (
          <span className="text-xs text-warning">Required for review</span>
        ) : null}
      </div>
      {children}
    </section>
  );
}

export function TransactionDrawerMerchantPicker({
  transaction,
  pendingKind,
  mutations,
  onCreateMerchant,
  onEditMerchant,
}: {
  transaction: LedgerTransaction;
  pendingKind: TransactionPendingKind | null;
  mutations: TransactionMutations;
  onCreateMerchant: () => void;
  onEditMerchant: (merchantId: string) => void;
}) {
  return (
    <>
      <MerchantSuggestionButton
        transaction={transaction}
        disabled={pendingKind === "merchant"}
        className="h-9 text-sm"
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
        className="min-h-11 w-full text-base sm:min-h-10 sm:text-sm"
        allowClear
        allowCreate
        allowEdit
        disabled={pendingKind === "merchant"}
        onCreate={onCreateMerchant}
        onEdit={onEditMerchant}
        transactionDetails={transaction.transactionDetails}
      />
    </>
  );
}

export function TransactionDrawerCategoryPicker({
  transaction,
  pendingKind,
  mutations,
  onCreateCategory,
  onEditCategory,
}: {
  transaction: LedgerTransaction;
  pendingKind: TransactionPendingKind | null;
  mutations: TransactionMutations;
  onCreateCategory: () => void;
  onEditCategory: (categoryId: string) => void;
}) {
  return (
    <>
      <CategorySuggestionButton
        transaction={transaction}
        disabled={pendingKind === "category"}
        className="h-9 text-sm"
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
        className="min-h-11 w-full text-base sm:min-h-10 sm:text-sm"
        allowClear
        allowCreate
        allowEdit
        disabled={pendingKind === "category"}
        onCreate={onCreateCategory}
        onEdit={onEditCategory}
        transactionDetails={transaction.transactionDetails}
      />
    </>
  );
}

export function TransactionDrawerDetails({
  transaction,
  sideLabel,
}: {
  transaction: LedgerTransaction;
  sideLabel: string;
}) {
  return (
    <dl className="grid grid-cols-1 gap-4 rounded-xl border border-border/70 p-4 sm:grid-cols-2">
      <div className="min-w-0">
        <dt className="text-xs font-medium text-muted-foreground">Date</dt>
        <dd className="mt-1 text-sm text-foreground">
          {formatDrawerDate(transaction.date)}
        </dd>
      </div>
      <div className="min-w-0">
        <dt className="text-xs font-medium text-muted-foreground">Side</dt>
        <dd className="mt-1 text-sm text-foreground">{sideLabel}</dd>
      </div>
      <div className="min-w-0 sm:col-span-2">
        <dt className="text-xs font-medium text-muted-foreground">
          Source description
        </dt>
        <dd className="mt-1 text-sm break-words text-foreground [overflow-wrap:anywhere]">
          {transaction.transactionDetails || "No source description"}
        </dd>
      </div>
    </dl>
  );
}

export function TransactionDrawerNotes({
  draft,
  dirty,
  disabled,
  onChange,
}: {
  draft: string;
  dirty: boolean;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <section className="space-y-1.5">
      <label
        htmlFor="transaction-drawer-notes"
        className="text-xs font-medium text-muted-foreground"
      >
        Notes
      </label>
      <Textarea
        id="transaction-drawer-notes"
        value={draft}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Add notes..."
        aria-label="Transaction notes"
        className="min-h-24 resize-y bg-background/60 text-base sm:text-sm"
        disabled={disabled}
      />
      {dirty ? (
        <p className="text-xs text-muted-foreground">
          Unsaved note changes. Use Save notes to apply them.
        </p>
      ) : null}
    </section>
  );
}

export function TransactionDrawerSplitSection({
  transaction,
  splitSiblings,
  actionError,
  isSplitting,
  onQuickSplit,
  onCustomSplit,
  onOpenTransaction,
}: {
  transaction: LedgerTransaction;
  splitSiblings: LedgerTransaction[];
  actionError: { message: string } | null;
  isSplitting: boolean;
  onQuickSplit: () => void;
  onCustomSplit: (transaction: LedgerTransaction) => void;
  onOpenTransaction: (transactionId: string) => void;
}) {
  return (
    <section className="space-y-2 rounded-xl border border-border/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-medium text-muted-foreground">Split</div>
        <Badge variant="outline">
          {transaction.splitGroupId ? "Split transaction" : "Not split"}
        </Badge>
      </div>
      {transaction.splitGroupId ? (
        <>
          <p className="text-xs text-muted-foreground">
            Split group{" "}
            <span className="font-mono break-all">
              {transaction.splitGroupId}
            </span>
          </p>
          {splitSiblings.length > 0 ? (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">
                Related split transactions in this view
              </p>
              <div className="flex flex-col gap-1">
                {splitSiblings.map((sibling) => (
                  <button
                    key={sibling.id}
                    type="button"
                    onClick={() => onOpenTransaction(sibling.id)}
                    className="flex min-h-11 items-center justify-between gap-3 rounded-md border border-border/60 px-3 py-2 text-left text-sm transition-soft hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-foreground">
                        {sibling.category
                          ? formatCategoryText(sibling.category)
                          : "Uncategorized"}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {sibling.notes || sibling.transactionDetails}
                      </span>
                    </span>
                    <CurrencyAmount
                      amount={sibling.amount}
                      className="shrink-0 text-sm font-medium text-foreground"
                    />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              Other split transactions aren&apos;t in the current filtered
              ledger.
            </p>
          )}
        </>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            Split this transaction into multiple parts with their own
            categories.
          </p>
          {actionError ? (
            <p role="alert" className="text-xs text-destructive">
              {actionError.message}
            </p>
          ) : null}
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full sm:w-auto"
              disabled={isSplitting}
              onClick={onQuickSplit}
            >
              {isSplitting ? "Splitting..." : "Split in half"}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full sm:w-auto"
              disabled={isSplitting}
              onClick={() => onCustomSplit(transaction)}
            >
              Custom split...
            </Button>
          </div>
        </>
      )}
    </section>
  );
}

export function TransactionDrawerFooter({
  transaction,
  pendingKind,
  dirty,
  isReviewBusy,
  isReviewDisabled,
  missingAssignment,
  reviewNavigation,
  reviewActionRef,
  onDelete,
  onSaveNotes,
  onReviewAction,
  onClose,
}: {
  transaction: LedgerTransaction | null;
  pendingKind: TransactionPendingKind | null;
  dirty: boolean;
  isReviewBusy: boolean;
  isReviewDisabled: boolean;
  missingAssignment: string | null;
  reviewNavigation?: TransactionReviewNavigation;
  reviewActionRef: RefObject<HTMLButtonElement | null>;
  onDelete: () => void;
  onSaveNotes: () => void;
  onReviewAction: () => void;
  onClose: () => void;
}) {
  if (!transaction) {
    return (
      <Button
        type="button"
        variant="outline"
        onClick={onClose}
        className="w-full sm:w-auto"
      >
        Close
      </Button>
    );
  }
  return (
    <>
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button
            type="button"
            variant="outline"
            className="w-full text-destructive hover:bg-destructive/10 hover:text-destructive sm:w-auto"
            disabled={pendingKind === "remove"}
          >
            Delete transaction
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete transaction</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogDescription>
            Are you sure you want to delete this transaction?
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={onDelete}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
        <Button
          type="button"
          variant="outline"
          onClick={onSaveNotes}
          disabled={!dirty || pendingKind === "notes" || isReviewBusy}
          className="w-full sm:w-auto"
        >
          {pendingKind === "notes" ? "Saving..." : "Save notes"}
        </Button>
        {transaction.reviewed ? (
          <Button
            ref={reviewActionRef}
            type="button"
            variant="outline"
            onClick={onReviewAction}
            disabled={isReviewBusy}
            className="w-full sm:w-auto"
          >
            {isReviewBusy ? "Updating..." : "Mark as unreviewed"}
          </Button>
        ) : (
          <Button
            ref={reviewActionRef}
            type="button"
            onClick={onReviewAction}
            disabled={isReviewDisabled || isReviewBusy}
            title={
              isReviewDisabled ? (missingAssignment ?? undefined) : undefined
            }
            aria-keyshortcuts="R"
            className="w-full sm:w-auto"
          >
            {isReviewBusy
              ? "Reviewing..."
              : reviewNavigation
                ? "Review and continue"
                : "Mark as reviewed"}
            <ShortcutKey>R</ShortcutKey>
          </Button>
        )}
      </div>
    </>
  );
}
