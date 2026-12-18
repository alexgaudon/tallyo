import { format, parseISO } from "date-fns";
import { useState } from "react";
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
import { RecordDrawer } from "@/components/ui/record-drawer";
import { Textarea } from "@/components/ui/textarea";
import type {
  LedgerTransaction,
  TransactionMutations,
  TransactionPendingKind,
} from "@/hooks/use-transaction-mutations";
import {
  getMissingAssignment,
  getSplitSiblings,
  getTransactionSide,
  getTransactionSideLabel,
} from "@/lib/transaction-detail";
import {
  CategorySuggestionButton,
  MerchantSuggestionButton,
} from "./suggestion-button";

export interface TransactionDetailDrawerProps {
  open: boolean;
  recordId: string | null;
  transaction: LedgerTransaction | null;
  /** Rows from the currently filtered ledger, used for available split siblings. */
  ledgerTransactions: readonly LedgerTransaction[];
  mutations: TransactionMutations;
  pendingKind?: TransactionPendingKind | null;
  isLoading?: boolean;
  onOpenChange: (open: boolean) => void;
  onClose: (options?: { replace?: boolean; ignoreBlocker?: boolean }) => void;
  onOpenTransaction: (transactionId: string) => void;
  onCustomSplit: (transaction: LedgerTransaction) => void;
  onEditMerchant: (merchantId: string) => void;
  onEditCategory: (categoryId: string) => void;
  onCreateMerchant: () => void;
  onCreateCategory: () => void;
}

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

function formatTransactionDate(dateValue: string | Date) {
  return format(parseTransactionDate(dateValue), "EEEE, MMMM d, yyyy");
}

type NotesDraft = {
  id: string;
  baseNotes: string;
  value: string;
};

/**
 * Detail and supported editing for a single ledger transaction. Amount, date,
 * source description and side are deliberately read-only: there is no general
 * edit mutation in the Transactions router. Merchant, category, notes, review,
 * split and delete reuse the existing ledger mutations and optimistic
 * rollback path.
 */
export function TransactionDetailDrawer({
  open,
  recordId,
  transaction,
  ledgerTransactions,
  mutations,
  pendingKind = null,
  isLoading = false,
  onOpenChange,
  onClose,
  onOpenTransaction,
  onCustomSplit,
  onEditMerchant,
  onEditCategory,
  onCreateMerchant,
  onCreateCategory,
}: TransactionDetailDrawerProps) {
  const [notesDraft, setNotesDraft] = useState<NotesDraft | null>(null);
  const [actionError, setActionError] = useState<{
    id: string;
    message: string;
  } | null>(null);
  const [quickSplittingId, setQuickSplittingId] = useState<string | null>(null);

  const transactionId = transaction?.id ?? null;
  const currentNotes = transaction?.notes ?? "";
  const draft =
    transaction &&
    notesDraft?.id === transaction.id &&
    notesDraft.baseNotes === currentNotes
      ? notesDraft.value
      : currentNotes;
  const dirty = Boolean(transaction && draft !== currentNotes);

  const resetDraft = () => {
    if (!transaction) return;
    setNotesDraft({
      id: transaction.id,
      baseNotes: currentNotes,
      value: currentNotes,
    });
  };

  const updateDraft = (value: string) => {
    if (!transaction) return;
    setNotesDraft({
      id: transaction.id,
      baseNotes: currentNotes,
      value,
    });
  };

  const saveNotes = () => {
    if (!transaction) return;
    const next = draft === "" ? null : draft;
    if ((transaction.notes ?? null) === next) return;
    mutations.updateNotes({ id: transaction.id, notes: next });
  };

  const handleDelete = () => {
    if (!transaction) return;
    resetDraft();
    mutations.deleteTransaction({ id: transaction.id });
    onClose({ ignoreBlocker: true });
  };

  const handleQuickSplit = async () => {
    if (!transaction || transaction.splitGroupId) return;
    setActionError(null);
    setQuickSplittingId(transaction.id);
    const absAmount = Math.abs(transaction.amount);
    const sign = transaction.amount < 0 ? -1 : 1;
    const firstHalf = Math.ceil(absAmount / 2);
    const secondHalf = absAmount - firstHalf;
    try {
      await mutations.splitTransaction({
        id: transaction.id,
        splits: [
          { amount: firstHalf * sign, categoryId: null },
          { amount: secondHalf * sign, categoryId: null },
        ],
      });
      onClose({ ignoreBlocker: true });
    } catch (error) {
      setActionError({
        id: transaction.id,
        message:
          error instanceof Error
            ? error.message
            : "Unable to split this transaction.",
      });
    } finally {
      setQuickSplittingId(null);
    }
  };

  const isSplitting =
    quickSplittingId === transactionId || pendingKind === "split";

  const title = transaction
    ? (transaction.merchant?.name ??
        transaction.transactionDetails?.trim() ??
        "Transaction details") ||
      "Transaction details"
    : isLoading
      ? "Loading transaction"
      : "Transaction unavailable";

  const description = transaction
    ? formatTransactionDate(transaction.date)
    : undefined;

  const footer = transaction ? (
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
            <AlertDialogTitle>Delete Transaction</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogDescription>
            Are you sure you want to delete this transaction?
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Button
        type="button"
        onClick={saveNotes}
        disabled={!dirty || pendingKind === "notes"}
        className="w-full sm:w-auto"
      >
        {pendingKind === "notes" ? "Saving..." : "Save notes"}
      </Button>
    </>
  ) : (
    <Button
      type="button"
      variant="outline"
      onClick={() => onClose()}
      className="w-full sm:w-auto"
    >
      Close
    </Button>
  );

  const missingAssignment = transaction
    ? getMissingAssignment(transaction)
    : null;
  const isReviewDisabled = Boolean(
    transaction &&
    !transaction.reviewed &&
    missingAssignment &&
    missingAssignment.length > 0,
  );
  const sideLabel = transaction
    ? getTransactionSideLabel(getTransactionSide(transaction))
    : "";
  const splitSiblings = transaction
    ? getSplitSiblings(transaction, ledgerTransactions)
    : [];

  return (
    <RecordDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      dirty={dirty}
      onDiscard={resetDraft}
      size="md"
      contentKey={transactionId ?? recordId ?? "unavailable"}
      footer={footer}
      footerClassName="sm:justify-between"
    >
      {!transaction ? (
        isLoading ? (
          <p className="text-sm text-muted-foreground">Loading transaction…</p>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              This transaction isn&apos;t available in the current ledger view.
              It may have been removed, split, or filtered out.
            </p>
            {recordId ? (
              <p className="text-xs text-muted-foreground">
                Transaction ID:{" "}
                <span className="font-mono break-all">{recordId}</span>
              </p>
            ) : null}
          </div>
        )
      ) : (
        <div className="space-y-5">
          <section
            aria-label="Amount and review state"
            className="rounded-xl border border-border/70 bg-muted/20 p-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-muted-foreground">
                  Amount
                </p>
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
            <div className="mt-4 flex flex-col gap-2 border-t border-border/60 pt-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="min-w-0 text-xs text-muted-foreground">
                {transaction.reviewed
                  ? "This transaction has been reviewed."
                  : (missingAssignment ??
                    "Review this transaction to finish processing it.")}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full sm:w-auto"
                disabled={isReviewDisabled || pendingKind === "review"}
                title={
                  isReviewDisabled
                    ? (missingAssignment ?? undefined)
                    : undefined
                }
                onClick={() => mutations.toggleReviewed({ id: transaction.id })}
              >
                {pendingKind === "review"
                  ? "Updating..."
                  : transaction.reviewed
                    ? "Mark as unreviewed"
                    : "Mark as reviewed"}
              </Button>
            </div>
          </section>

          <dl className="grid grid-cols-1 gap-4 rounded-xl border border-border/70 p-4 sm:grid-cols-2">
            <div className="min-w-0">
              <dt className="text-xs font-medium text-muted-foreground">
                Date
              </dt>
              <dd className="mt-1 text-sm text-foreground">
                {formatTransactionDate(transaction.date)}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs font-medium text-muted-foreground">
                Side
              </dt>
              <dd className="mt-1 text-sm text-foreground">{sideLabel}</dd>
            </div>
            <div className="min-w-0 sm:col-span-2">
              <dt className="text-xs font-medium text-muted-foreground">
                Source description
              </dt>
              <dd className="mt-1 text-sm text-foreground break-words [overflow-wrap:anywhere]">
                {transaction.transactionDetails || "No source description"}
              </dd>
            </div>
          </dl>

          <section className="space-y-1.5">
            <div className="text-xs font-medium text-muted-foreground">
              Merchant
            </div>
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
          </section>

          <section className="space-y-1.5">
            <div className="text-xs font-medium text-muted-foreground">
              Category
            </div>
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
              transactionDetails={transaction.transactionDetails}
            />
          </section>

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
              onChange={(event) => updateDraft(event.target.value)}
              placeholder="Add notes..."
              aria-label="Transaction notes"
              className="min-h-24 resize-y bg-background/60 text-base sm:text-sm"
              disabled={pendingKind === "notes"}
            />
            {dirty ? (
              <p className="text-xs text-muted-foreground">
                Unsaved note changes. Use Save notes to apply them.
              </p>
            ) : null}
          </section>

          <section className="space-y-2 rounded-xl border border-border/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-medium text-muted-foreground">
                Split
              </div>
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
                {actionError?.id === transaction.id ? (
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
                    onClick={handleQuickSplit}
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
        </div>
      )}
    </RecordDrawer>
  );
}
