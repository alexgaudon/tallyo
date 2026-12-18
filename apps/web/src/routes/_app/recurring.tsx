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
import { RecordDrawer } from "@/components/ui/record-drawer";
import { pageContentWidth, PageHeader } from "@/components/layout/page-header";
import { useRecordDrawerUrl } from "@/hooks/use-record-drawer-url";
import {
  DEFAULT_RECURRING_RULE_FILTERS,
  DEFAULT_RECURRING_SORT_DIRECTIONS,
  recurringRulePrefillFromSearch,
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
  name: z
    .union([z.string(), z.number()])
    .transform((value) => String(value))
    .optional(),
  amount: z
    .union([z.string(), z.number()])
    .transform((value) => String(value))
    .optional(),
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

  const [selectedView, setView] = useState<"Upcoming" | "Rules">(
    search.newRule || search.rule ? "Rules" : "Upcoming",
  );
  const view = search.rule ? "Rules" : selectedView;
  const [ruleFilters, setRuleFilters] = useState<RecurringRuleFilters>(
    DEFAULT_RECURRING_RULE_FILTERS,
  );
  const [createDirty, setCreateDirty] = useState(false);
  const [createPending, setCreatePending] = useState(false);
  const [editDirty, setEditDirty] = useState(false);
  const [editPending, setEditPending] = useState(false);
  const editDrawer = useRecordDrawerUrl({ param: "rule" });
  const createOpen = search.newRule === "open";

  useEffect(() => {
    if (!search.rule) return;
    const frame = requestAnimationFrame(() => {
      document
        .getElementById(`recurring-rule-${search.rule}`)
        ?.scrollIntoView({ block: "center", behavior: "smooth" });
    });
    return () => cancelAnimationFrame(frame);
  }, [search.rule, rules.length]);

  const prefill = recurringRulePrefillFromSearch(search);
  const hasPrefill = Boolean(search.name || search.anchor || search.merchantId);

  /** Clear the URL prefill once the create drawer is done with it. */
  const closeCreate = (options?: { ignoreBlocker?: boolean }) => {
    setCreateDirty(false);
    setCreatePending(false);
    if (search.newRule !== undefined) {
      void navigate({
        to: "/recurring",
        search: {},
        replace: true,
        ...(options?.ignoreBlocker ? { ignoreBlocker: true } : {}),
      } as never);
    }
  };

  const editingRule = editDrawer.recordId
    ? (rules.find((rule) => rule.id === editDrawer.recordId) ?? null)
    : null;
  const editOpen = editDrawer.open && editingRule !== null;
  const createFormId = "recurring-rule-create-form";
  const editFormId = `recurring-rule-edit-form-${editingRule?.id ?? "new"}`;
  const createFormKey = [
    "create",
    search.name ?? "",
    search.amount ?? "",
    search.income ?? "",
    search.anchor ?? "",
    search.merchantId ?? "",
    search.categoryId ?? "",
    search.unit ?? "",
    search.interval ?? "",
  ].join("-");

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
          <Button
            type="button"
            onClick={() =>
              void navigate({
                to: "/recurring",
                search: { newRule: "open" },
              })
            }
          >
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
                "min-h-11 cursor-pointer rounded-md px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:min-h-9",
                view === option
                  ? "bg-card text-foreground shadow-soft"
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
            onEdit={(rule) => editDrawer.openRecord(rule.id)}
            onDelete={(rule) => handleDelete(rule.id)}
          />
        )}
      </div>

      <RecordDrawer
        open={createOpen}
        onOpenChange={(open) => {
          if (!open) closeCreate();
        }}
        title="New recurring rule"
        description="A forecast template. Rules forecast future occurrences and never create transactions — nothing is added to your transactions."
        size="md"
        dirty={createDirty}
        dirtyTitle="Discard new recurring rule?"
        dirtyDescription="Your unsaved rule draft will be lost. Forecast rules never create transactions."
        discardLabel="Discard draft"
        keepEditingLabel="Keep editing"
        onDiscard={() => {
          setCreateDirty(false);
          setCreatePending(false);
        }}
        contentKey={createFormKey}
        footer={(requestClose) => (
          <>
            <Button
              type="button"
              variant="outline"
              onClick={requestClose}
              className="w-full sm:w-auto"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form={createFormId}
              disabled={createPending}
              className="w-full sm:w-auto"
            >
              {createPending ? "Creating..." : "Create rule"}
            </Button>
          </>
        )}
      >
        <RuleForm
          key={createFormKey}
          mode="create"
          formId={createFormId}
          hideSubmit
          prefill={prefill}
          onDirtyChange={setCreateDirty}
          onPendingChange={setCreatePending}
          callback={() => closeCreate({ ignoreBlocker: true })}
        />
      </RecordDrawer>

      <RecordDrawer
        open={editOpen}
        onOpenChange={(open) => {
          if (!open) {
            setEditDirty(false);
            setEditPending(false);
            editDrawer.closeRecord();
          }
        }}
        title={`Edit ${editingRule?.name ?? "recurring rule"}`}
        description="Update this forecast template. Changes apply to future occurrences; rules never create transactions."
        size="md"
        dirty={editDirty}
        dirtyTitle="Discard rule changes?"
        dirtyDescription="Your unsaved edits will be lost. Forecast rules never create transactions."
        discardLabel="Discard edits"
        keepEditingLabel="Keep editing"
        onDiscard={() => {
          setEditDirty(false);
          setEditPending(false);
        }}
        contentKey={editingRule?.id}
        footer={(requestClose) => (
          <>
            <Button
              type="button"
              variant="outline"
              onClick={requestClose}
              className="w-full sm:w-auto"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form={editFormId}
              disabled={editPending}
              className="w-full sm:w-auto"
            >
              {editPending ? "Saving..." : "Save changes"}
            </Button>
          </>
        )}
      >
        {editingRule ? (
          <RuleForm
            key={editingRule.id}
            mode="edit"
            rule={editingRule}
            formId={editFormId}
            hideSubmit
            onDirtyChange={setEditDirty}
            onPendingChange={setEditPending}
            callback={() => {
              setEditDirty(false);
              setEditPending(false);
              editDrawer.closeRecord({ replace: true, ignoreBlocker: true });
            }}
          />
        ) : null}
      </RecordDrawer>
    </div>
  );
}
