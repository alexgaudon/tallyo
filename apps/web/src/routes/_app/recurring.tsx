import { useMutation, useQuery } from "@tanstack/react-query";
import {
  createFileRoute,
  useNavigate,
  useSearch,
} from "@tanstack/react-router";
import { PlusIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  RecurringMonthlyOverview,
  RecurringOccurrences,
} from "@/components/recurring/recurring-forecast";
import { RuleForm } from "@/components/recurring/rule-form";
import { RecurringRulesTable } from "@/components/recurring/recurring-rules-table";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { pageContentWidth, PageHeader } from "@/components/layout/page-header";
import {
  cadenceValue,
  DEFAULT_RECURRING_RULE_FILTERS,
  DEFAULT_RECURRING_SORT_DIRECTIONS,
  type RecurringRule,
  type RecurringRuleFilters,
  type RecurringRuleSortKey,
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
  const [ruleFilters, setRuleFilters] = useState<RecurringRuleFilters>(
    DEFAULT_RECURRING_RULE_FILTERS,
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

  const handleSortHeader = (field: RecurringRuleSortKey) => {
    setRuleFilters((current) => {
      if (current.sort === field) {
        return {
          ...current,
          direction: current.direction === "asc" ? "desc" : "asc",
        };
      }
      return {
        ...current,
        sort: field,
        direction: DEFAULT_RECURRING_SORT_DIRECTIONS[field],
      };
    });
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
          <RecurringRulesTable
            rules={rules}
            isLoading={isLoading}
            hasPrefill={hasPrefill}
            highlightedRuleId={search.rule ?? null}
            isDeleting={isDeleting}
            filters={ruleFilters}
            onFiltersChange={setRuleFilters}
            onSortHeader={handleSortHeader}
            onToggle={handleToggle}
            onEdit={(rule) => setEditRuleId(rule.id)}
            onDelete={(rule) => handleDelete(rule.id)}
          />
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
