import { useHotkey } from "@tanstack/react-hotkeys";
import { useCallback, useEffect, useRef, useState } from "react";
import type { TransactionReviewNavigation } from "@/hooks/use-transaction-review-navigation";
import type {
  LedgerTransaction,
  TransactionMutations,
  TransactionPendingKind,
} from "@/hooks/use-transaction-mutations";
import { canUseScopedShortcut } from "@/lib/ledger-keyboard";
import { getMissingAssignment } from "@/lib/transaction-detail";

type NotesDraft = {
  id: string;
  baseNotes: string;
  value: string;
};

interface ErrorState {
  id: string;
  message: string;
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

async function performReviewAction({
  current,
  draft,
  isReviewBusy,
  isReviewDisabled,
  mutations,
  reviewNavigation,
  setReviewError,
  setReviewStatus,
  setReviewInProgress,
}: {
  current: LedgerTransaction;
  draft: string;
  isReviewBusy: boolean;
  isReviewDisabled: boolean;
  mutations: TransactionMutations;
  reviewNavigation?: TransactionReviewNavigation;
  setReviewError: (value: ErrorState | null) => void;
  setReviewStatus: (value: ErrorState | null) => void;
  setReviewInProgress: (value: boolean) => void;
}) {
  if (isReviewBusy || (!current.reviewed && isReviewDisabled)) return;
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

    const nextTarget = reviewNavigation
      ? await reviewNavigation.resolveNextUnreviewed(current)
      : null;
    const nextNotes = draft === "" ? null : draft;
    if ((current.notes ?? null) !== nextNotes) {
      if (typeof mutations.updateNotesAsync === "function") {
        await mutations.updateNotesAsync({ id: current.id, notes: nextNotes });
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
      message: errorMessage(error, "Unable to update this transaction."),
    });
  } finally {
    setReviewInProgress(false);
  }
}

async function performNextUnreviewed({
  current,
  dirty,
  isReviewBusy,
  reviewNavigation,
  setReviewError,
  setReviewStatus,
  setReviewInProgress,
}: {
  current: LedgerTransaction;
  dirty: boolean;
  isReviewBusy: boolean;
  reviewNavigation?: TransactionReviewNavigation;
  setReviewError: (value: ErrorState | null) => void;
  setReviewStatus: (value: ErrorState | null) => void;
  setReviewInProgress: (value: boolean) => void;
}) {
  if (!reviewNavigation || isReviewBusy) return;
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
      message: errorMessage(error, "Unable to open the next transaction."),
    });
  } finally {
    setReviewInProgress(false);
  }
}

function deriveDetailState(
  transaction: LedgerTransaction | null,
  notesDraft: NotesDraft | null,
  pendingKind: TransactionPendingKind | null,
  reviewInProgress: boolean,
) {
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
  return {
    transactionId,
    currentNotes,
    draft,
    dirty,
    missingAssignment,
    isReviewDisabled,
    isReviewBusy,
  };
}

function createDetailActions({
  transaction,
  currentNotes,
  draft,
  mutations,
  onClose,
  setNotesDraft,
}: {
  transaction: LedgerTransaction | null;
  currentNotes: string;
  draft: string;
  mutations: TransactionMutations;
  onClose: (options?: { replace?: boolean; ignoreBlocker?: boolean }) => void;
  setNotesDraft: (draft: NotesDraft | null) => void;
}) {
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
    setNotesDraft({ id: transaction.id, baseNotes: currentNotes, value });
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
  return { resetDraft, updateDraft, saveNotes, handleDelete };
}

async function performQuickSplitAction({
  transaction,
  mutations,
  onClose,
  setActionError,
  setQuickSplittingId,
}: {
  transaction: LedgerTransaction | null;
  mutations: TransactionMutations;
  onClose: (options?: { replace?: boolean; ignoreBlocker?: boolean }) => void;
  setActionError: (value: ErrorState | null) => void;
  setQuickSplittingId: (value: string | null) => void;
}) {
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
      message: errorMessage(error, "Unable to split this transaction."),
    });
  } finally {
    setQuickSplittingId(null);
  }
}

export function useTransactionDetailController({
  open,
  transaction,
  mutations,
  pendingKind,
  reviewNavigation,
  onClose,
}: {
  open: boolean;
  transaction: LedgerTransaction | null;
  mutations: TransactionMutations;
  pendingKind: TransactionPendingKind | null;
  reviewNavigation?: TransactionReviewNavigation;
  onClose: (options?: { replace?: boolean; ignoreBlocker?: boolean }) => void;
}) {
  const [notesDraft, setNotesDraft] = useState<NotesDraft | null>(null);
  const [actionError, setActionError] = useState<ErrorState | null>(null);
  const [quickSplittingId, setQuickSplittingId] = useState<string | null>(null);
  const [reviewInProgress, setReviewInProgress] = useState(false);
  const [reviewError, setReviewError] = useState<ErrorState | null>(null);
  const [reviewStatus, setReviewStatus] = useState<ErrorState | null>(null);
  const transactionRef = useRef(transaction);
  const previousTransactionIdRef = useRef(transaction?.id ?? null);
  const previousMerchantIdRef = useRef(transaction?.merchant?.id ?? null);
  const previousCategoryIdRef = useRef(transaction?.category?.id ?? null);
  const reviewActionRef = useRef<HTMLButtonElement>(null);
  const merchantSectionRef = useRef<HTMLElement>(null);
  const categorySectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    transactionRef.current = transaction;
  }, [transaction]);

  const {
    transactionId,
    currentNotes,
    draft,
    dirty,
    missingAssignment,
    isReviewDisabled,
    isReviewBusy,
  } = deriveDetailState(transaction, notesDraft, pendingKind, reviewInProgress);

  const { resetDraft, updateDraft, saveNotes, handleDelete } =
    createDetailActions({
      transaction,
      currentNotes,
      draft,
      mutations,
      onClose,
      setNotesDraft,
    });

  const handleQuickSplit = () =>
    performQuickSplitAction({
      transaction,
      mutations,
      onClose,
      setActionError,
      setQuickSplittingId,
    });

  const handleReviewAction = async () => {
    const current = transactionRef.current;
    if (!current) return;
    await performReviewAction({
      current,
      draft,
      isReviewBusy,
      isReviewDisabled,
      mutations,
      reviewNavigation,
      setReviewError,
      setReviewStatus,
      setReviewInProgress,
    });
  };

  const handleNextUnreviewed = async () => {
    const current = transactionRef.current;
    if (!current) return;
    await performNextUnreviewed({
      current,
      dirty,
      isReviewBusy,
      reviewNavigation,
      setReviewError,
      setReviewStatus,
      setReviewInProgress,
    });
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

  return {
    actionError,
    quickSplittingId,
    reviewError,
    reviewStatus,
    reviewActionRef,
    merchantSectionRef,
    categorySectionRef,
    transactionId,
    draft,
    dirty,
    missingAssignment,
    isReviewDisabled,
    isReviewBusy,
    isSplitting: quickSplittingId === transactionId || pendingKind === "split",
    currentReviewError: reviewError?.id === transactionId ? reviewError : null,
    currentReviewStatus:
      reviewStatus?.id === transactionId ? reviewStatus : null,
    resetDraft,
    updateDraft,
    saveNotes,
    handleDelete,
    handleQuickSplit,
    handleReviewAction,
    handleNextUnreviewed,
  };
}
