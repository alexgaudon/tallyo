import { useHotkey } from "@tanstack/react-hotkeys";
import { format, parseISO } from "date-fns";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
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
import { RecordDrawer } from "@/components/ui/record-drawer";
import { Textarea } from "@/components/ui/textarea";
import type { TransactionReviewNavigation } from "@/hooks/use-transaction-review-navigation";
import type {
  LedgerTransaction,
  TransactionMutations,
  TransactionPendingKind,
} from "@/hooks/use-transaction-mutations";
import { canUseScopedShortcut } from "@/lib/ledger-keyboard";
import {
  getMissingAssignment,
  getSplitSiblings,
  getTransactionSide,
  getTransactionSideLabel,
} from "@/lib/transaction-detail";
import { cn } from "@/lib/utils";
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
  reviewNavigation?: TransactionReviewNavigation;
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

function ShortcutKey({ children }: { children: ReactNode }) {
  return (
    <kbd
      aria-hidden="true"
      className="ml-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded border border-current px-1 font-mono text-[10px] leading-none opacity-75"
    >
      {children}
    </kbd>
  );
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
  reviewNavigation,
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
  const [reviewInProgress, setReviewInProgress] = useState(false);
  const [reviewError, setReviewError] = useState<{
    id: string;
    message: string;
  } | null>(null);
  const [reviewStatus, setReviewStatus] = useState<{
    id: string;
    message: string;
  } | null>(null);
  const transactionRef = useRef(transaction);
  useEffect(() => {
    transactionRef.current = transaction;
  }, [transaction]);
  const previousTransactionIdRef = useRef(transaction?.id ?? null);
  const previousMerchantIdRef = useRef(transaction?.merchant?.id ?? null);
  const previousCategoryIdRef = useRef(transaction?.category?.id ?? null);
  const reviewActionRef = useRef<HTMLButtonElement>(null);
  const merchantSectionRef = useRef<HTMLElement>(null);
  const categorySectionRef = useRef<HTMLElement>(null);

  const transactionId = transaction?.id ?? null;
  const currentNotes = transaction?.notes ?? "";
  const draft =
    transaction &&
    notesDraft?.id === transaction.id &&
    notesDraft.baseNotes === currentNotes
      ? notesDraft.value
      : currentNotes;
  const dirty = Boolean(transaction && draft !== currentNotes);

  const missingAssignment = transaction
    ? getMissingAssignment(transaction)
    : null;
  const isReviewDisabled = Boolean(
    transaction &&
    !transaction.reviewed &&
    missingAssignment &&
    missingAssignment.length > 0,
  );
  const isReviewBusy = reviewInProgress || pendingKind === "review";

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

  const handleReviewAction = async () => {
    const current = transactionRef.current;
    if (!current || isReviewBusy || (!current.reviewed && isReviewDisabled)) {
      return;
    }
    setReviewError(null);
    setReviewStatus(null);
    setReviewInProgress(true);
    try {
      if (current.reviewed) {
        if (typeof mutations.toggleReviewedAsync === "function") {
          await mutations.toggleReviewedAsync({ id: current.id });
        } else {
          mutations.toggleReviewed({ id: current.id });
        }
        return;
      }

      // Resolve the next unreviewed row before the optimistic review removes
      // the current row, so shifted pagination can never skip its successor.
      const nextTarget = reviewNavigation
        ? await reviewNavigation.resolveNextUnreviewed(current)
        : null;

      const nextNotes = draft === "" ? null : draft;
      if ((current.notes ?? null) !== nextNotes) {
        if (typeof mutations.updateNotesAsync === "function") {
          await mutations.updateNotesAsync({
            id: current.id,
            notes: nextNotes,
          });
        } else {
          mutations.updateNotes({ id: current.id, notes: nextNotes });
        }
      }

      if (typeof mutations.toggleReviewedAsync === "function") {
        await mutations.toggleReviewedAsync({ id: current.id });
      } else {
        mutations.toggleReviewed({ id: current.id });
      }

      if (!reviewNavigation) return;
      if (nextTarget) {
        await reviewNavigation.advanceToTarget(nextTarget, true);
      } else {
        const outcome = await reviewNavigation.finishReview();
        if (outcome === "finished") {
          setReviewStatus({
            id: current.id,
            message: "No more unreviewed transactions in this view.",
          });
        }
      }
    } catch (error) {
      setReviewError({
        id: current.id,
        message:
          error instanceof Error
            ? error.message
            : "Unable to update this transaction.",
      });
    } finally {
      setReviewInProgress(false);
    }
  };

  const handleNextUnreviewed = async () => {
    const current = transactionRef.current;
    if (!current || !reviewNavigation || isReviewBusy) return;
    if (dirty) {
      setReviewStatus({
        id: current.id,
        message: "Save notes before moving to the next transaction.",
      });
      return;
    }
    setReviewError(null);
    setReviewStatus(null);
    setReviewInProgress(true);
    try {
      const target = await reviewNavigation.resolveNextUnreviewed(current);
      if (!target) {
        setReviewStatus({
          id: current.id,
          message: "No more unreviewed transactions in this view.",
        });
        return;
      }
      await reviewNavigation.advanceToTarget(target, false);
    } catch (error) {
      setReviewError({
        id: current.id,
        message:
          error instanceof Error
            ? error.message
            : "Unable to open the next transaction.",
      });
    } finally {
      setReviewInProgress(false);
    }
  };

  const focusPrimaryReviewControl = useCallback(() => {
    const current = transactionRef.current;
    if (!current) return;
    if (!current.reviewed) {
      if (!current.merchant) {
        merchantSectionRef.current?.focus({ preventScroll: true });
        return;
      }
      if (!current.category) {
        categorySectionRef.current?.focus({ preventScroll: true });
        return;
      }
    }
    reviewActionRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (!open || !transactionId) return;
    const frame = requestAnimationFrame(() => {
      focusPrimaryReviewControl();
    });
    return () => cancelAnimationFrame(frame);
  }, [open, transactionId, focusPrimaryReviewControl]);

  // After a suggestion or picker selection changes an assignment, move focus
  // to the next missing field or the primary review action instead of leaving
  // it on a removed suggestion button or a closed combobox trigger.
  useEffect(() => {
    const current = transactionRef.current;
    const currentId = current?.id ?? null;
    const merchantId = current?.merchant?.id ?? null;
    const categoryId = current?.category?.id ?? null;
    const transactionChanged = previousTransactionIdRef.current !== currentId;
    const merchantChanged = previousMerchantIdRef.current !== merchantId;
    const categoryChanged = previousCategoryIdRef.current !== categoryId;
    previousTransactionIdRef.current = currentId;
    previousMerchantIdRef.current = merchantId;
    previousCategoryIdRef.current = categoryId;
    if (
      !open ||
      !current ||
      current.reviewed ||
      transactionChanged ||
      (!merchantChanged && !categoryChanged)
    ) {
      return;
    }
    const frame = requestAnimationFrame(() => {
      const latest = transactionRef.current;
      if (!latest || latest.reviewed) return;
      const active = document.activeElement;
      if (
        active instanceof HTMLElement &&
        active.matches('input, textarea, select, [contenteditable="true"]')
      ) {
        return;
      }
      focusPrimaryReviewControl();
    });
    return () => cancelAnimationFrame(frame);
  }, [
    open,
    transactionId,
    transaction?.reviewed,
    transaction?.merchant?.id,
    transaction?.category?.id,
    focusPrimaryReviewControl,
  ]);

  useHotkey(
    "R",
    (event) => {
      if (!canUseScopedShortcut(event, { allowRecordDrawer: true })) return;
      const current = transactionRef.current;
      if (!current || current.reviewed) return;
      void handleReviewAction();
    },
    { enabled: open && Boolean(transaction), ignoreInputs: true },
  );

  useHotkey(
    "N",
    (event) => {
      if (!canUseScopedShortcut(event, { allowRecordDrawer: true })) return;
      void handleNextUnreviewed();
    },
    {
      enabled: open && Boolean(transaction) && Boolean(reviewNavigation),
      ignoreInputs: true,
    },
  );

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
            <AlertDialogTitle>Delete transaction</AlertDialogTitle>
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
      <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
        <Button
          type="button"
          variant="outline"
          onClick={saveNotes}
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
            onClick={() => void handleReviewAction()}
            disabled={isReviewBusy}
            className="w-full sm:w-auto"
          >
            {isReviewBusy ? "Updating..." : "Mark as unreviewed"}
          </Button>
        ) : (
          <Button
            ref={reviewActionRef}
            type="button"
            onClick={() => void handleReviewAction()}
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

  const sideLabel = transaction
    ? getTransactionSideLabel(getTransactionSide(transaction))
    : "";
  const splitSiblings = transaction
    ? getSplitSiblings(transaction, ledgerTransactions)
    : [];
  const needsMerchant = Boolean(
    transaction && !transaction.reviewed && !transaction.merchant,
  );
  const needsCategory = Boolean(
    transaction && !transaction.reviewed && !transaction.category,
  );
  const currentReviewError =
    reviewError?.id === transactionId ? reviewError : null;
  const currentReviewStatus =
    reviewStatus?.id === transactionId ? reviewStatus : null;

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
                    onClick={() => void handleNextUnreviewed()}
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

          <section
            ref={merchantSectionRef}
            tabIndex={-1}
            aria-labelledby="transaction-drawer-merchant-label"
            className={cn(
              "space-y-2 rounded-xl border p-4 focus:outline-2 focus:outline-offset-2 focus:outline-ring",
              needsMerchant
                ? "border-warning/40 bg-warning/[0.04]"
                : "border-border/70",
            )}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                id="transaction-drawer-merchant-label"
                className="text-sm font-semibold text-foreground"
              >
                Merchant
              </div>
              {needsMerchant ? (
                <span className="text-xs text-warning">
                  Required for review
                </span>
              ) : null}
            </div>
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
          </section>

          <section
            ref={categorySectionRef}
            tabIndex={-1}
            aria-labelledby="transaction-drawer-category-label"
            className={cn(
              "space-y-2 rounded-xl border p-4 focus:outline-2 focus:outline-offset-2 focus:outline-ring",
              needsCategory
                ? "border-warning/40 bg-warning/[0.04]"
                : "border-border/70",
            )}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                id="transaction-drawer-category-label"
                className="text-sm font-semibold text-foreground"
              >
                Category
              </div>
              {needsCategory ? (
                <span className="text-xs text-warning">
                  Required for review
                </span>
              ) : null}
            </div>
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
              <dd className="mt-1 text-sm break-words text-foreground [overflow-wrap:anywhere]">
                {transaction.transactionDetails || "No source description"}
              </dd>
            </div>
          </dl>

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
              disabled={pendingKind === "notes" || isReviewBusy}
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
