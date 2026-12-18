import { useMutation, useQuery } from "@tanstack/react-query";
import {
  createFileRoute,
  useNavigate,
  useSearch,
} from "@tanstack/react-router";
import { format, parseISO } from "date-fns";
import { PencilIcon, PlusIcon, RepeatIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { RuleTransactionsPopover } from "@/components/recurring/rule-transactions-popover";
import { RuleForm } from "@/components/recurring/rule-form";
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
import { CurrencyAmount } from "@/components/ui/currency-amount";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { Panel } from "@/components/ui/panel";
import {
  cadenceLabel,
  cadenceValue,
  occurrenceCountdown,
  type RecurringRule,
} from "@/lib/recurring";
import { cn } from "@/lib/utils";
import { z } from "zod";
import { orpc, queryClient } from "@/utils/orpc";

/**
 * URL-owned prefill so "Make recurring" from a transaction row can open this
 * page with the create dialog already filled in, and the link is shareable.
 * Named `newRule` (not `create`) because the transactions route already owns a
 * `create` boolean in the router-wide search union.
 */
const searchSchema = z.object({
  newRule: z.enum(["open"]).optional(),
  name: z.string().optional(),
  amount: z.string().optional(),
  income: z.boolean().optional(),
  anchor: z.string().optional(),
  merchantId: z.string().optional(),
  categoryId: z.string().optional(),
  unit: z.enum(["weekly", "monthly", "yearly"]).optional(),
  interval: z.coerce.number().optional(),
});

type SearchParams = z.infer<typeof searchSchema>;

export const Route = createFileRoute("/_app/recurring")({
  validateSearch: searchSchema,
  loader: ({ context: { queryClient } }) =>
    queryClient.ensureQueryData(orpc.recurring.list.queryOptions()),
  component: RouteComponent,
});

function RouteComponent() {
  const search = useSearch({ from: "/_app/recurring" });
  const navigate = useNavigate();

  const { data, isLoading } = useQuery(orpc.recurring.list.queryOptions());
  const rules = data?.rules ?? [];

  const [createOpen, setCreateOpen] = useState(search.newRule === "open");
  const [editRuleId, setEditRuleId] = useState<string | null>(null);

  const prefill = {
    name: search.name,
    amount: search.amount,
    isIncome: search.income,
    cadence:
      search.unit && search.interval
        ? cadenceValue(search.unit, search.interval)
        : undefined,
    anchorDate: search.anchor,
    merchantId: search.merchantId,
    categoryId: search.categoryId,
  };
  const hasPrefill = Boolean(search.name || search.anchor || search.merchantId);

  /** Clear the URL prefill once the create dialog is done with it. */
  const closeCreate = () => {
    setCreateOpen(false);
    if (search.newRule !== undefined) {
      navigate({ to: "/recurring", search: {}, replace: true });
    }
  };

  const editingRule = rules.find((rule) => rule.id === editRuleId) ?? null;

  const refresh = () => {
    queryClient.invalidateQueries({
      queryKey: orpc.recurring.list.queryOptions().queryKey,
    });
    queryClient.invalidateQueries({
      queryKey: orpc.recurring.upcoming.queryOptions().queryKey,
    });
    queryClient.invalidateQueries({
      queryKey: orpc.dashboard.getCanvasOverview.queryOptions().queryKey,
    });
  };

  const { mutateAsync: deleteRule, isPending: isDeleting } = useMutation(
    orpc.recurring.delete.mutationOptions({ onSuccess: refresh }),
  );
  const { mutateAsync: toggleRule } = useMutation(
    orpc.recurring.update.mutationOptions({ onSuccess: refresh }),
  );

  const handleDelete = async (id: string) => {
    try {
      await deleteRule({ id });
      toast.success("Recurring rule deleted");
    } catch (error) {
      toast.error(
        `Failed to delete rule: ${
          error instanceof Error ? error.message : "Unknown error"
        }`,
      );
    }
  };

  const handleToggle = async (rule: RecurringRule) => {
    try {
      await toggleRule({ id: rule.id, isActive: !rule.isActive });
      toast.success(rule.isActive ? "Rule paused" : "Rule reactivated");
    } catch (error) {
      toast.error(
        `Failed to update rule: ${
          error instanceof Error ? error.message : "Unknown error"
        }`,
      );
    }
  };

  return (
    <div className="min-h-full">
      <PageHeader
        eyebrow="Forecasts"
        title="Recurring"
        description="Rules that forecast what's coming up. They never create transactions — your ledger stays owned by imports and manual entries."
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <PlusIcon className="h-4 w-4" />
            <span>New rule</span>
          </Button>
        }
      />

      <div className="mx-auto max-w-screen-2xl px-4 py-8 lg:px-8">
        <Panel title="Rules" dense={false}>
          {isLoading ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Loading rules...
            </p>
          ) : rules.length === 0 ? (
            <EmptyState
              icon={<RepeatIcon className="h-10 w-10 text-muted-foreground" />}
              title="No recurring rules yet"
              description={
                hasPrefill
                  ? "The prefilled rule below is ready to review."
                  : "Create a rule for rent, subscriptions, or paychecks to see what's coming up on the dashboard."
              }
              bordered={false}
            />
          ) : (
            <div className="divide-y divide-border/40">
              {rules.map((rule) => (
                <RuleRow
                  key={rule.id}
                  rule={rule}
                  isDeleting={isDeleting}
                  onToggle={() => handleToggle(rule)}
                  onEdit={() => setEditRuleId(rule.id)}
                  onDelete={() => handleDelete(rule.id)}
                />
              ))}
            </div>
          )}
        </Panel>
      </div>

      <Dialog open={createOpen} onOpenChange={(open) => !open && closeCreate()}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>New recurring rule</DialogTitle>
            <DialogDescription>
              A forecast template — nothing is added to your transactions.
            </DialogDescription>
          </DialogHeader>
          <RuleForm mode="create" prefill={prefill} callback={closeCreate} />
        </DialogContent>
      </Dialog>

      <Dialog
        open={editingRule !== null}
        onOpenChange={(open) => !open && setEditRuleId(null)}
      >
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>Edit recurring rule</DialogTitle>
            <DialogDescription>
              Cadence changes take effect for every future occurrence.
            </DialogDescription>
          </DialogHeader>
          {editingRule ? (
            <RuleForm
              mode="edit"
              rule={editingRule}
              callback={() => setEditRuleId(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

const RULE_ROW_COLUMNS =
  "grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1.6fr)_130px_minmax(7rem,auto)_110px_auto_auto]";

function RuleRow({
  rule,
  isDeleting,
  onToggle,
  onEdit,
  onDelete,
}: {
  rule: RecurringRule;
  isDeleting: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <div
      className={cn(
        "grid items-center gap-x-3 gap-y-1 px-3 py-3 transition-soft hover:bg-muted/40",
        RULE_ROW_COLUMNS,
        !rule.isActive && "opacity-60",
      )}
    >
      {/* Name + merchant/category */}
      <div className="col-start-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="truncate text-sm font-medium text-foreground">
            {rule.name}
          </span>
          {rule.isAmountEstimated ? (
            <span
              className="text-xs text-muted-foreground"
              title="Amount varies; forecasts treat it as an estimate"
            >
              ≈
            </span>
          ) : null}
        </div>
        <div className="mt-0.5 truncate text-xs text-muted-foreground">
          {rule.merchantName ?? rule.categoryName ?? "No merchant or category"}
        </div>
      </div>

      {/* Cadence */}
      <div className="col-span-2 text-xs text-muted-foreground sm:col-span-1">
        {cadenceLabel(rule.unit, rule.interval)}
      </div>

      {/* Next occurrence */}
      <div className="col-span-2 min-w-0 sm:col-span-1">
        {rule.nextOccurrenceDate ? (
          <span className="text-xs text-muted-foreground">
            {format(parseISO(rule.nextOccurrenceDate), "MMM d")}
            <span className="ml-1.5 text-foreground/70">
              {occurrenceCountdown(rule.nextOccurrenceDate)}
            </span>
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">Ended</span>
        )}
      </div>

      {/* Amount */}
      <div className="col-span-2 sm:col-span-1 sm:justify-self-end">
        <CurrencyAmount
          amount={rule.amount}
          showColor
          className="text-sm font-semibold"
        />
      </div>

      {/* Active toggle + actions */}
      <div className="col-span-2 flex items-center justify-end gap-1 sm:col-span-1">
        <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
          <input
            type="checkbox"
            checked={rule.isActive}
            onChange={onToggle}
            className="size-4 accent-primary"
            aria-label={rule.isActive ? "Pause rule" : "Reactivate rule"}
          />
          {rule.isActive ? "Active" : "Paused"}
        </label>

        {/* Drill-down: matching transactions. Rules without a merchant or
            category have nothing to match against, so no dead control. */}
        {rule.merchantId || rule.categoryId ? (
          <RuleTransactionsPopover rule={rule} />
        ) : null}

        <Button
          variant="ghost"
          size="icon"
          className="size-9 text-muted-foreground hover:bg-muted/60 hover:text-foreground"
          onClick={onEdit}
          aria-label={`Edit ${rule.name}`}
        >
          <PencilIcon className="size-4" />
        </Button>

        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="size-9 text-muted-foreground hover:text-expense"
              aria-label={`Delete ${rule.name}`}
            >
              <Trash2Icon className="size-4" />
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete Recurring Rule</AlertDialogTitle>
            </AlertDialogHeader>
            <AlertDialogDescription>
              This removes the forecast for "{rule.name}". No transactions are
              affected.
            </AlertDialogDescription>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={onDelete} disabled={isDeleting}>
                Delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
  );
}
