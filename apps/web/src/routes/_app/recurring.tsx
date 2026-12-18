import { useMutation, useQuery } from "@tanstack/react-query";
import {
  createFileRoute,
  useNavigate,
  useSearch,
} from "@tanstack/react-router";
import { format, parseISO } from "date-fns";
import { PencilIcon, PlusIcon, RepeatIcon, Trash2Icon } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  RecurringMonthlyOverview,
  RecurringOccurrences,
} from "@/components/recurring/recurring-forecast";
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
import { pageContentWidth, PageHeader } from "@/components/layout/page-header";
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
  rule: z.string().optional(),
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
  const [selectedView, setView] = useState<"Upcoming" | "Rules">(
    search.newRule || search.rule ? "Rules" : "Upcoming",
  );
  const view = search.rule ? "Rules" : selectedView;
  const [ruleType, setRuleType] = useState("all");
  const visibleRules =
    ruleType === "all"
      ? rules
      : rules.filter((rule) =>
          ruleType === "income" ? rule.amount > 0 : rule.amount < 0,
        );

  useEffect(() => {
    if (!search.rule) return;
    const frame = requestAnimationFrame(() => {
      document
        .getElementById(`recurring-rule-${search.rule}`)
        ?.scrollIntoView({ block: "center", behavior: "smooth" });
    });
    return () => cancelAnimationFrame(frame);
  }, [search.rule, rules.length]);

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
      queryKey: orpc.recurring.overview.queryOptions().queryKey,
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
        title="Recurring"
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <PlusIcon className="h-4 w-4" />
            <span>New rule</span>
          </Button>
        }
      />

      <div className={cn(pageContentWidth, "space-y-4 py-5 sm:py-6")}>
        <RecurringMonthlyOverview />
        <div
          role="group"
          aria-label="Recurring view"
          className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5"
        >
          {(["Upcoming", "Rules"] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => {
                setView(option);
                if (option === "Upcoming" && search.rule) {
                  void navigate({
                    to: "/recurring",
                    search: {},
                    replace: true,
                  });
                }
              }}
              aria-pressed={view === option}
              className={cn(
                "min-h-9 cursor-pointer rounded-md px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring",
                view === option
                  ? "bg-card text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {option}
            </button>
          ))}
        </div>
        {view === "Upcoming" ? (
          <RecurringOccurrences />
        ) : (
          <Panel
            variant="dashboard"
            title="Recurring rules"
            className="gap-2"
            actions={
              rules.length > 0 && (
                <select
                  aria-label="Filter by rule type"
                  value={ruleType}
                  onChange={(event) => setRuleType(event.target.value)}
                  className="min-h-9 rounded-md border border-border bg-card px-2 text-sm text-foreground"
                >
                  <option value="all">All types</option>
                  <option value="income">Income</option>
                  <option value="outgoing">Outgoing</option>
                </select>
              )
            }
          >
            {isLoading ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                Loading rules...
              </p>
            ) : rules.length === 0 ? (
              <EmptyState
                icon={
                  <RepeatIcon className="h-10 w-10 text-muted-foreground" />
                }
                title="No recurring rules yet"
                description={
                  hasPrefill
                    ? "The prefilled rule below is ready to review."
                    : "Create a rule for rent, subscriptions, or paychecks to see what's coming up on the dashboard."
                }
                bordered={false}
              />
            ) : visibleRules.length === 0 ? (
              <p className="py-4 text-sm text-muted-foreground">
                No rules of this type.
              </p>
            ) : (
              <div className="divide-y divide-border/65">
                <div
                  className={cn(
                    "hidden gap-x-3 px-2 py-2 text-xs font-medium text-muted-foreground lg:grid",
                    RULE_ROW_COLUMNS,
                  )}
                >
                  <span>Name</span>
                  <span>Frequency</span>
                  <span>Next date</span>
                  <span className="text-right">Amount</span>
                  <span className="text-right">Status and actions</span>
                </div>
                {visibleRules.map((rule) => (
                  <RuleRow
                    key={rule.id}
                    rule={rule}
                    highlighted={search.rule === rule.id}
                    isDeleting={isDeleting}
                    onToggle={() => handleToggle(rule)}
                    onEdit={() => setEditRuleId(rule.id)}
                    onDelete={() => handleDelete(rule.id)}
                  />
                ))}
              </div>
            )}
          </Panel>
        )}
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
  "grid-cols-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_7rem_9rem_7rem_13rem]";

function RuleRow({
  rule,
  highlighted,
  isDeleting,
  onToggle,
  onEdit,
  onDelete,
}: {
  rule: RecurringRule;
  highlighted: boolean;
  isDeleting: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <div
      id={`recurring-rule-${rule.id}`}
      className={cn(
        "grid scroll-mt-20 items-center gap-x-3 gap-y-1 rounded-md px-2 py-2 transition-colors hover:bg-muted/40",
        RULE_ROW_COLUMNS,
        !rule.isActive && "opacity-60",
        highlighted && "bg-primary/5 ring-1 ring-primary/30",
      )}
    >
      {/* Name + merchant/category */}
      <div className="col-start-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="wrap-anywhere text-sm font-medium text-foreground">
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
      <div className="col-start-1 row-start-2 text-xs text-muted-foreground lg:col-auto lg:row-auto">
        {cadenceLabel(rule.unit, rule.interval)}
      </div>

      {/* Next occurrence */}
      <div className="col-start-2 row-start-2 min-w-0 text-right lg:col-auto lg:row-auto lg:text-left">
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
      <div className="col-start-2 row-start-1 justify-self-end lg:col-auto lg:row-auto">
        <CurrencyAmount
          amount={rule.amount}
          className="text-sm font-semibold"
        />
      </div>

      {/* Active toggle + actions */}
      <div className="col-span-2 row-start-3 flex flex-wrap items-center justify-end gap-1 lg:col-span-1 lg:row-auto">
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
