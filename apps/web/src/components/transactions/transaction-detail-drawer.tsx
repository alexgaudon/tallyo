import { format, parseISO } from "date-fns";
import { RecordDrawer } from "@/components/ui/record-drawer";
import type { TransactionReviewNavigation } from "@/hooks/use-transaction-review-navigation";
import { useTransactionDetailController } from "@/hooks/use-transaction-detail-controller";
import type {
  LedgerTransaction,
  TransactionMutations,
  TransactionPendingKind,
} from "@/hooks/use-transaction-mutations";
import {
  getSplitSiblings,
  getTransactionSide,
  getTransactionSideLabel,
} from "@/lib/transaction-detail";
import {
  TransactionDrawerAssignmentSection,
  TransactionDrawerCategoryPicker,
  TransactionDrawerDetails,
  TransactionDrawerFooter,
  TransactionDrawerMerchantPicker,
  TransactionDrawerNotes,
  TransactionDrawerReviewSection,
  TransactionDrawerSplitSection,
  TransactionDrawerUnavailable,
} from "./transaction-detail-sections";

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

function getDrawerTitle(
  transaction: LedgerTransaction | null,
  isLoading: boolean,
) {
  if (transaction) {
    return (
      transaction.merchant?.name ||
      transaction.transactionDetails?.trim() ||
      "Transaction details"
    );
  }
  return isLoading ? "Loading transaction" : "Transaction unavailable";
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
  const controller = useTransactionDetailController({
    open,
    transaction,
    mutations,
    pendingKind,
    reviewNavigation,
    onClose,
  });

  const title = getDrawerTitle(transaction, isLoading);
  const description = transaction
    ? formatTransactionDate(transaction.date)
    : undefined;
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

  return (
    <RecordDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      dirty={controller.dirty}
      onDiscard={controller.resetDraft}
      size="md"
      contentKey={controller.transactionId ?? recordId ?? "unavailable"}
      footer={
        <TransactionDrawerFooter
          transaction={transaction}
          pendingKind={pendingKind}
          dirty={controller.dirty}
          isReviewBusy={controller.isReviewBusy}
          isReviewDisabled={controller.isReviewDisabled}
          missingAssignment={controller.missingAssignment}
          reviewNavigation={reviewNavigation}
          reviewActionRef={controller.reviewActionRef}
          onDelete={controller.handleDelete}
          onSaveNotes={controller.saveNotes}
          onReviewAction={() => void controller.handleReviewAction()}
          onClose={() => onClose()}
        />
      }
      footerClassName="sm:justify-between"
    >
      {!transaction ? (
        <TransactionDrawerUnavailable
          isLoading={isLoading}
          recordId={recordId}
        />
      ) : (
        <div className="space-y-5">
          <TransactionDrawerReviewSection
            transaction={transaction}
            missingAssignment={controller.missingAssignment}
            reviewNavigation={reviewNavigation}
            isReviewBusy={controller.isReviewBusy}
            currentReviewError={controller.currentReviewError}
            currentReviewStatus={controller.currentReviewStatus}
            onNextUnreviewed={() => void controller.handleNextUnreviewed()}
          />

          <TransactionDrawerAssignmentSection
            sectionRef={controller.merchantSectionRef}
            labelId="transaction-drawer-merchant-label"
            label="Merchant"
            needsRequired={needsMerchant}
          >
            <TransactionDrawerMerchantPicker
              transaction={transaction}
              pendingKind={pendingKind}
              mutations={mutations}
              onCreateMerchant={onCreateMerchant}
              onEditMerchant={onEditMerchant}
            />
          </TransactionDrawerAssignmentSection>

          <TransactionDrawerAssignmentSection
            sectionRef={controller.categorySectionRef}
            labelId="transaction-drawer-category-label"
            label="Category"
            needsRequired={needsCategory}
          >
            <TransactionDrawerCategoryPicker
              transaction={transaction}
              pendingKind={pendingKind}
              mutations={mutations}
              onCreateCategory={onCreateCategory}
              onEditCategory={onEditCategory}
            />
          </TransactionDrawerAssignmentSection>

          <TransactionDrawerDetails
            transaction={transaction}
            sideLabel={sideLabel}
          />

          <TransactionDrawerNotes
            draft={controller.draft}
            dirty={controller.dirty}
            disabled={pendingKind === "notes" || controller.isReviewBusy}
            onChange={controller.updateDraft}
          />

          <TransactionDrawerSplitSection
            transaction={transaction}
            splitSiblings={splitSiblings}
            actionError={
              controller.actionError?.id === transaction.id
                ? controller.actionError
                : null
            }
            isSplitting={controller.isSplitting}
            onQuickSplit={() => void controller.handleQuickSplit()}
            onCustomSplit={onCustomSplit}
            onOpenTransaction={onOpenTransaction}
          />
        </div>
      )}
    </RecordDrawer>
  );
}
