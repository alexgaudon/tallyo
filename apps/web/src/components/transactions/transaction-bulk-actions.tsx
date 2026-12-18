import { Check, MoreHorizontal, Trash, Undo2 } from "lucide-react";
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
import { Button } from "@/components/ui/button";
import { EntityPicker } from "@/components/ui/entity-picker";
import { RowActionMenu } from "@/components/ui/row-actions";
import { getBulkDeleteConfirmation } from "@/lib/ledger-bulk";

interface TransactionBulkActionsProps {
  selectedCount: number;
  isPending: boolean;
  onSetReviewed: (reviewed: boolean) => void;
  onAssignMerchant: (merchantId: string | null) => void;
  onAssignCategory: (categoryId: string | null) => void;
  onDelete: () => void;
}

/**
 * Contextual actions for the checked rows on the current ledger page. Scope is
 * always the visible selected rows; there is intentionally no all-matching
 * action until the server exposes a filter snapshot contract.
 */
export function TransactionBulkActions({
  selectedCount,
  isPending,
  onSetReviewed,
  onAssignMerchant,
  onAssignCategory,
  onDelete,
}: TransactionBulkActionsProps) {
  const deleteConfirmation = getBulkDeleteConfirmation(selectedCount);

  return (
    <div
      data-slot="transaction-bulk-actions"
      className="flex flex-wrap items-center gap-1.5"
    >
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-8"
        disabled={isPending}
        onClick={() => onSetReviewed(true)}
      >
        <Check className="size-3.5" />
        Mark reviewed
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-8"
        disabled={isPending}
        onClick={() => onSetReviewed(false)}
      >
        <Undo2 className="size-3.5" />
        Mark unreviewed
      </Button>
      <EntityPicker
        kind="merchant"
        value={null}
        onChange={(next) => {
          if (typeof next === "string" && next) onAssignMerchant(next);
        }}
        placeholder="Set merchant..."
        className="h-8 min-h-8 w-[10rem] text-xs"
        disabled={isPending}
      />
      <EntityPicker
        kind="category"
        value={null}
        onChange={(next) => {
          if (typeof next === "string" && next) onAssignCategory(next);
        }}
        placeholder="Set category..."
        className="h-8 min-h-8 w-[10rem] text-xs"
        disabled={isPending}
      />
      <RowActionMenu
        label="More bulk actions"
        icon={<MoreHorizontal className="size-4" />}
        triggerClassName="size-8 lg:size-8"
        groups={[
          {
            items: [
              {
                id: "clear-merchant",
                label: "Clear merchant",
                disabled: isPending,
                onSelect: () => onAssignMerchant(null),
              },
              {
                id: "clear-category",
                label: "Clear category",
                disabled: isPending,
                onSelect: () => onAssignCategory(null),
              },
            ],
          },
        ]}
      />
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
            disabled={isPending}
          >
            <Trash className="size-3.5" />
            Delete
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{deleteConfirmation.title}</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteConfirmation.description}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={onDelete}
            >
              {deleteConfirmation.confirmLabel}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
