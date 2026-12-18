import { useState } from "react";
import { format, parseISO } from "date-fns";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  MoreHorizontal,
  Pencil,
  Trash2,
} from "lucide-react";
import { RuleTransactionsPopover } from "@/components/recurring/rule-transactions-popover";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { CurrencyAmount } from "@/components/ui/currency-amount";
import { FilterChip } from "@/components/ui/filter-chip";
import {
  ManagementTable,
  ManagementTableBody,
  ManagementTableFrame,
  ManagementTableHead,
  ManagementTableHeaderCell,
  ManagementTableCell,
  ManagementTableRow,
  ManagementTableState,
} from "@/components/ui/management-table";
import { ManagementToolbar } from "@/components/ui/management-toolbar";
import {
  RowActionButton,
  RowActionMenu,
  RowActions,
} from "@/components/ui/row-actions";
import {
  cadenceLabel,
  DEFAULT_RECURRING_RULE_FILTERS,
  DEFAULT_RECURRING_SORT_DIRECTIONS,
  filterAndSortRecurringRules,
  occurrenceCountdown,
  recurringRuleStatus,
  recurringRuleStatusLabel,
  type RecurringRule,
  type RecurringRuleFilters,
  type RecurringRuleSortKey,
  type RecurringRuleStatusFilter,
  type RecurringRuleTypeFilter,
} from "@/lib/recurring";
import { cn } from "@/lib/utils";

const TYPE_OPTIONS: Array<{
  value: RecurringRuleTypeFilter;
  label: string;
}> = [
  { value: "all", label: "All types" },
  { value: "income", label: "Income" },
  { value: "expense", label: "Expense" },
];

const STATUS_OPTIONS: Array<{
  value: RecurringRuleStatusFilter;
  label: string;
}> = [
  { value: "all", label: "All statuses" },
  { value: "active", label: "Active" },
  { value: "paused", label: "Paused" },
];

const SORT_OPTIONS: Array<{ value: RecurringRuleSortKey; label: string }> = [
  { value: "nextOccurrence", label: "Next date" },
  { value: "name", label: "Name" },
  { value: "amount", label: "Amount" },
  { value: "frequency", label: "Frequency" },
];

export interface RecurringRulesTableProps {
  rules: RecurringRule[];
  isLoading: boolean;
  hasPrefill: boolean;
  highlightedRuleId: string | null;
  isDeleting: boolean;
  filters: RecurringRuleFilters;
  onFiltersChange: (filters: RecurringRuleFilters) => void;
  onSortHeader: (field: RecurringRuleSortKey) => void;
  onToggle: (rule: RecurringRule) => void;
  onEdit: (rule: RecurringRule) => void;
  onDelete: (rule: RecurringRule) => void;
}

/**
 * Recurring rules management table. Filters and sort live in the parent so
 * their visible state survives switching back from Upcoming; rows render as a
 * semantic table in wide containers and a compact labeled grid on phones.
 */
export function RecurringRulesTable({
  rules,
  isLoading,
  hasPrefill,
  highlightedRuleId,
  isDeleting,
  filters,
  onFiltersChange,
  onSortHeader,
  onToggle,
  onEdit,
  onDelete,
}: RecurringRulesTableProps) {
  const visibleRules = filterAndSortRecurringRules(rules, filters);
  const hasActiveFilters =
    filters.type !== DEFAULT_RECURRING_RULE_FILTERS.type ||
    filters.status !== DEFAULT_RECURRING_RULE_FILTERS.status;
  const countLabel = hasActiveFilters
    ? `${visibleRules.length} of ${rules.length} ${rules.length === 1 ? "rule" : "rules"}`
    : `${rules.length} ${rules.length === 1 ? "rule" : "rules"}`;

  const title = (
    <h2 className="text-base font-semibold text-foreground">Recurring rules</h2>
  );

  if (isLoading) {
    return (
      <ManagementTableFrame
        aria-label="Recurring rules"
        aria-busy="true"
        toolbar={title}
      >
        <ManagementTableState
          state="loading"
          loadingLabel="Loading recurring rules"
          loadingRows={4}
        />
      </ManagementTableFrame>
    );
  }

  if (rules.length === 0) {
    return (
      <ManagementTableFrame aria-label="Recurring rules" toolbar={title}>
        <ManagementTableState
          state="empty"
          title="No recurring rules yet"
          description={
            hasPrefill
              ? "The prefilled rule is ready to review."
              : "Create a rule for rent, subscriptions, or paychecks to see what's coming up on the dashboard."
          }
        />
      </ManagementTableFrame>
    );
  }

  const toolbar = (
    <div className="space-y-2">
      {title}
      <ManagementToolbar
        filters={
          <>
            <div
              role="group"
              aria-label="Filter by rule type"
              className="flex flex-wrap items-center gap-1.5"
            >
              {TYPE_OPTIONS.map((option) => (
                <FilterChip
                  key={option.value}
                  label={option.label}
                  selected={filters.type === option.value}
                  onClick={() =>
                    onFiltersChange({ ...filters, type: option.value })
                  }
                />
              ))}
            </div>
            <div
              role="group"
              aria-label="Filter by rule status"
              className="flex flex-wrap items-center gap-1.5"
            >
              {STATUS_OPTIONS.map((option) => (
                <FilterChip
                  key={option.value}
                  label={option.label}
                  selected={filters.status === option.value}
                  onClick={() =>
                    onFiltersChange({ ...filters, status: option.value })
                  }
                />
              ))}
            </div>
          </>
        }
        sort={
          <>
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span>Sort</span>
              <select
                aria-label="Sort rules"
                value={filters.sort}
                onChange={(event) =>
                  onFiltersChange({
                    ...filters,
                    sort: event.target.value as RecurringRuleSortKey,
                    direction:
                      event.target.value === filters.sort
                        ? filters.direction
                        : DEFAULT_RECURRING_SORT_DIRECTIONS[
                            event.target.value as RecurringRuleSortKey
                          ],
                  })
                }
                className="min-h-11 rounded-md border border-border bg-card px-2 text-xs text-foreground sm:min-h-9"
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              aria-label={`Sort direction: ${filters.direction === "asc" ? "ascending" : "descending"}. Reverse sort direction`}
              title={
                filters.direction === "asc"
                  ? "Ascending — click for descending"
                  : "Descending — click for ascending"
              }
              onClick={() =>
                onFiltersChange({
                  ...filters,
                  direction: filters.direction === "asc" ? "desc" : "asc",
                })
              }
              className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-1 rounded-md border border-border bg-card px-2 text-xs text-foreground transition-colors hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring sm:min-h-9 sm:min-w-9"
            >
              {filters.direction === "asc" ? (
                <ArrowUp className="size-3.5" aria-hidden="true" />
              ) : (
                <ArrowDown className="size-3.5" aria-hidden="true" />
              )}
              <span>{filters.direction === "asc" ? "Asc" : "Desc"}</span>
            </button>
          </>
        }
        count={countLabel}
      />
    </div>
  );

  const sortDirectionFor = (
    field: RecurringRuleSortKey,
  ): "ascending" | "descending" | "none" => {
    if (filters.sort !== field) return "none";
    return filters.direction === "asc" ? "ascending" : "descending";
  };

  return (
    <ManagementTableFrame aria-label="Recurring rules" toolbar={toolbar}>
      {visibleRules.length === 0 ? (
        <ManagementTableState
          state="empty"
          title="No rules match these filters"
          description="Adjust the type or status filter to see more rules."
        />
      ) : (
        <ManagementTable>
          <ManagementTableHead>
            <tr>
              <ManagementTableHeaderCell
                sortDirection={sortDirectionFor("name")}
                onSort={() => onSortHeader("name")}
                sortLabel="Sort by name"
              >
                Name
              </ManagementTableHeaderCell>
              <ManagementTableHeaderCell
                className="w-[7.5rem]"
                sortDirection={sortDirectionFor("frequency")}
                onSort={() => onSortHeader("frequency")}
                sortLabel="Sort by frequency"
              >
                Frequency
              </ManagementTableHeaderCell>
              <ManagementTableHeaderCell
                className="w-[11rem]"
                sortDirection={sortDirectionFor("nextOccurrence")}
                onSort={() => onSortHeader("nextOccurrence")}
                sortLabel="Sort by next date"
              >
                Next date
              </ManagementTableHeaderCell>
              <ManagementTableHeaderCell
                align="right"
                className="w-[7.5rem]"
                sortDirection={sortDirectionFor("amount")}
                onSort={() => onSortHeader("amount")}
                sortLabel="Sort by amount"
              >
                Amount
              </ManagementTableHeaderCell>
              <ManagementTableHeaderCell className="w-[8rem]">
                Status
              </ManagementTableHeaderCell>
              <ManagementTableHeaderCell align="right" className="w-[7rem]">
                Actions
              </ManagementTableHeaderCell>
            </tr>
          </ManagementTableHead>
          <ManagementTableBody>
            {visibleRules.map((rule) => (
              <RecurringRuleRow
                key={rule.id}
                rule={rule}
                highlighted={highlightedRuleId === rule.id}
                isDeleting={isDeleting}
                onToggle={() => onToggle(rule)}
                onEdit={() => onEdit(rule)}
                onDelete={() => onDelete(rule)}
              />
            ))}
          </ManagementTableBody>
        </ManagementTable>
      )}
    </ManagementTableFrame>
  );
}

function RecurringRuleRow({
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
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [matchesOpen, setMatchesOpen] = useState(false);
  const status = recurringRuleStatus(rule);
  const statusLabel = recurringRuleStatusLabel(status);
  const canViewMatches = Boolean(rule.merchantId || rule.categoryId);
  const secondaryDetail =
    rule.merchantName ?? rule.categoryName ?? "No merchant or category";

  return (
    <ManagementTableRow
      id={`recurring-rule-${rule.id}`}
      selected={highlighted}
      className={cn(
        "grid scroll-mt-20 grid-cols-2 items-start gap-x-3 gap-y-1.5 px-3 py-2.5 @min-[60rem]:h-14 @min-[60rem]:items-center @min-[60rem]:gap-0 @min-[60rem]:px-0 @min-[60rem]:py-0 @min-[60rem]:[&>td]:py-1.5",
        !rule.isActive && "opacity-60",
        highlighted && "ring-1 ring-inset ring-primary/30",
      )}
    >
      <ManagementTableCell
        label="Name"
        className="col-start-1 row-start-1 min-w-0 @min-[60rem]:col-auto @min-[60rem]:row-auto"
      >
        <div className="flex min-w-0 flex-col gap-0.5">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <span
              className="min-w-0 text-sm font-medium wrap-anywhere text-foreground"
              title={rule.name}
            >
              {rule.name}
            </span>
            {rule.isAmountEstimated ? (
              <span
                className="text-xs text-muted-foreground"
                title="Amount varies; forecasts treat it as an estimate"
                aria-label="Estimated amount"
              >
                ≈
              </span>
            ) : null}
          </div>
          <span
            className="min-w-0 truncate text-xs text-muted-foreground"
            title={secondaryDetail}
          >
            {secondaryDetail}
          </span>
        </div>
      </ManagementTableCell>

      <ManagementTableCell
        label="Frequency"
        className="col-start-1 row-start-2 min-w-0 text-xs text-muted-foreground @min-[60rem]:col-auto @min-[60rem]:row-auto @min-[60rem]:text-sm"
      >
        {cadenceLabel(rule.unit, rule.interval)}
      </ManagementTableCell>

      <ManagementTableCell
        label="Next date"
        className="col-start-2 row-start-2 min-w-0 text-right @min-[60rem]:col-auto @min-[60rem]:row-auto @min-[60rem]:text-left"
      >
        {rule.nextOccurrenceDate ? (
          <span className="text-xs tabular-nums text-muted-foreground @min-[60rem]:text-sm">
            <time dateTime={rule.nextOccurrenceDate}>
              {format(parseISO(rule.nextOccurrenceDate), "MMM d, yyyy")}
            </time>
            <span className="ml-1.5 text-foreground/70">
              {occurrenceCountdown(rule.nextOccurrenceDate)}
            </span>
          </span>
        ) : (
          <span className="text-xs text-muted-foreground @min-[60rem]:text-sm">
            Ended
          </span>
        )}
      </ManagementTableCell>

      <ManagementTableCell
        label="Amount"
        align="right"
        className="col-start-2 row-start-1 justify-self-end self-start text-right @min-[60rem]:col-auto @min-[60rem]:row-auto @min-[60rem]:self-auto"
      >
        <CurrencyAmount
          amount={rule.amount}
          className="text-sm font-semibold tabular-nums"
        />
      </ManagementTableCell>

      <ManagementTableCell
        label="Status"
        className="col-start-1 row-start-3 min-w-0 @min-[60rem]:col-auto @min-[60rem]:row-auto"
      >
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-xs font-medium text-muted-foreground @min-[60rem]:min-h-8">
          <input
            type="checkbox"
            checked={rule.isActive}
            onChange={onToggle}
            className="size-4 accent-primary"
            aria-label={
              rule.isActive ? `Pause ${rule.name}` : `Reactivate ${rule.name}`
            }
          />
          <Badge
            variant={
              status === "active"
                ? "success"
                : status === "paused"
                  ? "secondary"
                  : "outline"
            }
          >
            {statusLabel}
          </Badge>
        </label>
      </ManagementTableCell>

      <ManagementTableCell
        label="Actions"
        align="right"
        className="col-start-2 row-start-3 justify-self-end self-center @min-[60rem]:col-auto @min-[60rem]:row-auto @min-[60rem]:self-auto"
      >
        <RowActions className="lg:gap-0.5 @min-[60rem]:gap-1">
          <RowActionButton
            label={`Edit ${rule.name}`}
            tooltip="Edit rule"
            onClick={onEdit}
            className="lg:size-11 @min-[60rem]:size-9"
          >
            <Pencil className="size-4" />
          </RowActionButton>
          <RowActionMenu
            label={`More actions for ${rule.name}`}
            icon={<MoreHorizontal className="size-4" />}
            triggerClassName="lg:size-11 @min-[60rem]:size-9"
            onCloseAutoFocus={
              canViewMatches ? (event) => event.preventDefault() : undefined
            }
            groups={[
              ...(canViewMatches
                ? [
                    {
                      items: [
                        {
                          id: "matching-transactions",
                          label: "Matching transactions",
                          icon: <ArrowUpRight className="size-4" />,
                          onSelect: () => setMatchesOpen(true),
                        },
                      ],
                    },
                  ]
                : []),
              {
                items: [
                  {
                    id: "delete-rule",
                    label: "Delete rule",
                    icon: <Trash2 className="size-4" />,
                    destructive: true,
                    disabled: isDeleting,
                    onSelect: () => setDeleteOpen(true),
                  },
                ],
              },
            ]}
          />
          {canViewMatches ? (
            <RuleTransactionsPopover
              rule={rule}
              open={matchesOpen}
              onOpenChange={setMatchesOpen}
              showTrigger={false}
            />
          ) : null}
        </RowActions>

        <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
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
      </ManagementTableCell>
    </ManagementTableRow>
  );
}
