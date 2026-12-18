import { format } from "date-fns";
import {
  GitMergeIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
  ZapIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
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
import {
  ManagementTable,
  ManagementTableBody,
  ManagementTableCell,
  ManagementTableFrame,
  ManagementTableHead,
  ManagementTableHeaderCell,
  ManagementTableRow,
  ManagementTableState,
} from "@/components/ui/management-table";
import {
  ManagementToolbar,
  ManagementToolbarSearch,
} from "@/components/ui/management-toolbar";
import { RowActionButton, RowActions } from "@/components/ui/row-actions";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  applyAllConfirmationCopy,
  filterMerchants,
  type MerchantSort,
  type MerchantSortKey,
  type MerchantUsageLike,
  nextMerchantSort,
  sortMerchants,
  type SortDirection,
} from "@/lib/taxonomy";
import { cn, formatCurrency, formatValueWithPrivacy } from "@/lib/utils";
import type { MerchantWithKeywordsAndCategory } from "../../../../server/src/routers";

const formatLastUsed = (value: string | null | undefined) => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return format(date, "MMM d, yyyy");
};

const formatUsage = (usage: MerchantUsageLike | undefined) =>
  usage?.transactionCount ?? 0;

const formatTransactionValue = (
  usage: MerchantUsageLike | undefined,
  isPrivacyMode: boolean,
) =>
  formatValueWithPrivacy(
    formatCurrency(usage?.totalAmount ?? 0),
    isPrivacyMode,
  );

const SORT_OPTIONS: Array<{
  value: `${MerchantSortKey}:${SortDirection}`;
  label: string;
}> = [
  { value: "name:asc", label: "Name A–Z" },
  { value: "name:desc", label: "Name Z–A" },
  { value: "defaultCategory:asc", label: "Default category A–Z" },
  { value: "defaultCategory:desc", label: "Default category Z–A" },
  { value: "usage:desc", label: "Most transactions" },
  { value: "usage:asc", label: "Fewest transactions" },
  { value: "transactionValue:desc", label: "Highest transaction value" },
  { value: "transactionValue:asc", label: "Lowest transaction value" },
  { value: "lastActivity:desc", label: "Recent activity first" },
  { value: "lastActivity:asc", label: "Oldest activity first" },
  { value: "aliasCount:desc", label: "Most aliases" },
  { value: "aliasCount:asc", label: "Fewest aliases" },
];

export interface MerchantTableProps {
  merchants: MerchantWithKeywordsAndCategory[];
  usageById: Map<string, MerchantUsageLike>;
  isPrivacyMode: boolean;
  isLoading: boolean;
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  sort: MerchantSort;
  onSortChange: (sort: MerchantSort) => void;
  isApplyingMerchant: boolean;
  isApplyingAll: boolean;
  onApplyMerchant: (merchantId: string) => void;
  onApplyAll: () => void;
  onEditMerchant: (merchantId: string) => void;
  onMergeMerchant: (merchantId: string) => void;
  onDeleteMerchant: (merchantId: string) => void;
  onViewMerchant: (merchantId: string) => void;
  onCreateMerchant: () => void;
}

export function MerchantTable({
  merchants,
  usageById,
  isPrivacyMode,
  isLoading,
  searchQuery,
  onSearchQueryChange,
  sort,
  onSortChange,
  isApplyingMerchant,
  isApplyingAll,
  onApplyMerchant,
  onApplyAll,
  onEditMerchant,
  onMergeMerchant,
  onDeleteMerchant,
  onViewMerchant,
  onCreateMerchant,
}: MerchantTableProps) {
  const [applyAllOpen, setApplyAllOpen] = useState(false);
  const filteredMerchants = useMemo(
    () => filterMerchants(merchants, searchQuery),
    [merchants, searchQuery],
  );
  const visibleMerchants = useMemo(
    () => sortMerchants(filteredMerchants, usageById, sort),
    [filteredMerchants, usageById, sort],
  );

  const handleSort = (key: MerchantSortKey) => {
    onSortChange(nextMerchantSort(sort, key));
  };

  const sortDirectionFor = (key: MerchantSortKey) =>
    sort.key === key
      ? sort.direction === "asc"
        ? "ascending"
        : "descending"
      : "none";

  const hasSearch = searchQuery.trim().length > 0;
  const countLabel = isLoading
    ? "Loading merchants"
    : hasSearch
      ? `${visibleMerchants.length} of ${merchants.length} merchants`
      : `${merchants.length} merchant${merchants.length === 1 ? "" : "s"}`;
  const applyAllCopy = applyAllConfirmationCopy({
    merchantCount: merchants.length,
    visibleCount: visibleMerchants.length,
    hasSearch,
  });

  return (
    <ManagementTableFrame
      id="taxonomy-panel-merchants"
      role="tabpanel"
      aria-labelledby="taxonomy-tab-merchants"
      aria-label="Merchants"
      toolbar={
        <ManagementToolbar
          search={
            <ManagementToolbarSearch
              value={searchQuery}
              onChange={(event) => onSearchQueryChange(event.target.value)}
              placeholder="Search name, alias, or category..."
              aria-label="Search merchants"
            />
          }
          sort={
            <Select
              value={`${sort.key}:${sort.direction}`}
              onValueChange={(value) => {
                const [key, direction] = value.split(":") as [
                  MerchantSortKey,
                  SortDirection,
                ];
                if (key && direction) onSortChange({ key, direction });
              }}
            >
              <SelectTrigger
                aria-label="Sort merchants"
                className="h-9 w-[12.5rem] text-sm"
              >
                <SelectValue placeholder="Sort merchants" />
              </SelectTrigger>
              <SelectContent>
                {SORT_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          }
          count={countLabel}
          actions={
            <>
              <AlertDialog open={applyAllOpen} onOpenChange={setApplyAllOpen}>
                <AlertDialogTrigger asChild>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={
                      isApplyingAll || isLoading || merchants.length === 0
                    }
                  >
                    <ZapIcon className="mr-1.5 h-4 w-4" />
                    Apply all
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>{applyAllCopy.title}</AlertDialogTitle>
                    <AlertDialogDescription>
                      {applyAllCopy.description}
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction onClick={() => onApplyAll()}>
                      Apply all merchants
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
              <Button size="sm" onClick={onCreateMerchant}>
                <PlusIcon className="mr-1.5 h-4 w-4" />
                New
              </Button>
            </>
          }
        />
      }
    >
      {isLoading ? (
        <ManagementTableState
          state="loading"
          loadingLabel="Loading merchants"
          loadingRows={6}
        />
      ) : visibleMerchants.length === 0 ? (
        <ManagementTableState
          state="empty"
          title={
            hasSearch ? "No merchants match your search" : "No merchants yet"
          }
          description={
            hasSearch
              ? "Try a different name, stored alias, or default category."
              : "Create your first merchant to start matching transactions."
          }
        />
      ) : (
        <ManagementTable aria-label="Merchants">
          <ManagementTableHead>
            <tr>
              <ManagementTableHeaderCell
                className="w-[24%]"
                sortDirection={sortDirectionFor("name")}
                onSort={() => handleSort("name")}
                sortLabel="Sort by merchant name"
              >
                Name
              </ManagementTableHeaderCell>
              <ManagementTableHeaderCell
                className="w-[16%]"
                sortDirection={sortDirectionFor("defaultCategory")}
                onSort={() => handleSort("defaultCategory")}
                sortLabel="Sort by default category"
              >
                Default category
              </ManagementTableHeaderCell>
              <ManagementTableHeaderCell
                align="right"
                className="w-[8%]"
                sortDirection={sortDirectionFor("usage")}
                onSort={() => handleSort("usage")}
                sortLabel="Sort by usage count"
              >
                Usage
              </ManagementTableHeaderCell>
              <ManagementTableHeaderCell
                align="right"
                className="w-[13%]"
                sortDirection={sortDirectionFor("transactionValue")}
                onSort={() => handleSort("transactionValue")}
                sortLabel="Sort by transaction value"
              >
                Transaction value
              </ManagementTableHeaderCell>
              <ManagementTableHeaderCell
                className="w-[13%]"
                sortDirection={sortDirectionFor("lastActivity")}
                onSort={() => handleSort("lastActivity")}
                sortLabel="Sort by last activity"
              >
                Last activity
              </ManagementTableHeaderCell>
              <ManagementTableHeaderCell
                align="right"
                className="w-[8%]"
                sortDirection={sortDirectionFor("aliasCount")}
                onSort={() => handleSort("aliasCount")}
                sortLabel="Sort by alias count"
              >
                Aliases
              </ManagementTableHeaderCell>
              <ManagementTableHeaderCell align="right" className="w-[18%]">
                Actions
              </ManagementTableHeaderCell>
            </tr>
          </ManagementTableHead>
          <ManagementTableBody>
            {visibleMerchants.map((merchant) => {
              const usage = usageById.get(merchant.id);
              const lastActivity = formatLastUsed(usage?.lastTransactionDate);
              return (
                <ManagementTableRow
                  key={merchant.id}
                  className="grid grid-cols-2 items-start gap-x-3 gap-y-2 px-3 py-3 @min-[60rem]:table-row @min-[60rem]:h-12 @min-[60rem]:px-0 @min-[60rem]:py-0"
                >
                  <ManagementTableCell
                    label="Name"
                    className="col-span-2 min-w-0 @min-[60rem]:col-auto"
                  >
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => onViewMerchant(merchant.id)}
                      aria-label={`Open details for ${merchant.name}`}
                      className="h-auto max-w-full justify-start px-1 py-0.5 text-left text-sm font-medium text-foreground hover:bg-muted/50"
                    >
                      <span className="truncate">{merchant.name}</span>
                    </Button>
                  </ManagementTableCell>

                  <ManagementTableCell
                    label="Default category"
                    className="col-span-2 min-w-0 @min-[60rem]:col-auto"
                  >
                    {merchant.recommendedCategory ? (
                      <span className="block truncate px-1 text-foreground">
                        {merchant.recommendedCategory.name}
                      </span>
                    ) : (
                      <Badge
                        variant="warning"
                        className="text-[10px]"
                        aria-label="No default category"
                      >
                        Not set
                      </Badge>
                    )}
                  </ManagementTableCell>

                  <ManagementTableCell
                    label="Usage"
                    align="right"
                    className="min-w-0 tabular-nums"
                  >
                    {formatUsage(usage)}
                  </ManagementTableCell>

                  <ManagementTableCell
                    label="Transaction value"
                    align="right"
                    className="min-w-0 font-mono text-xs tabular-nums text-foreground"
                  >
                    {formatTransactionValue(usage, isPrivacyMode)}
                  </ManagementTableCell>

                  <ManagementTableCell
                    label="Last activity"
                    className="min-w-0"
                  >
                    <span
                      className={cn(
                        "block truncate text-xs",
                        lastActivity
                          ? "text-foreground"
                          : "text-muted-foreground",
                      )}
                    >
                      {lastActivity ?? "No activity"}
                    </span>
                  </ManagementTableCell>

                  <ManagementTableCell
                    label="Aliases"
                    align="right"
                    className="min-w-0 tabular-nums"
                  >
                    {merchant.keywords?.length ?? 0}
                  </ManagementTableCell>

                  <ManagementTableCell className="col-span-2 min-w-0 @min-[60rem]:col-auto">
                    <div className="flex justify-end">
                      <RowActions>
                        <RowActionButton
                          label={`Apply ${merchant.name} to matching unreviewed transactions`}
                          tone="positive"
                          disabled={isApplyingMerchant}
                          onClick={() => onApplyMerchant(merchant.id)}
                          className="size-11 @min-[60rem]:size-9"
                        >
                          <ZapIcon className="size-4" />
                        </RowActionButton>
                        <RowActionButton
                          label={`Edit ${merchant.name}`}
                          onClick={() => onEditMerchant(merchant.id)}
                          className="size-11 @min-[60rem]:size-9"
                        >
                          <PencilIcon className="size-4" />
                        </RowActionButton>
                        <RowActionButton
                          label={`Merge ${merchant.name}`}
                          onClick={() => onMergeMerchant(merchant.id)}
                          className="size-11 @min-[60rem]:size-9"
                        >
                          <GitMergeIcon className="size-4" />
                        </RowActionButton>
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <RowActionButton
                              label={`Delete ${merchant.name}`}
                              tone="destructive"
                              className="size-11 @min-[60rem]:size-9"
                            >
                              <Trash2Icon className="size-4" />
                            </RowActionButton>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>
                                Delete {merchant.name}?
                              </AlertDialogTitle>
                              <AlertDialogDescription>
                                This removes the merchant and its aliases. Any
                                transactions using it will have no merchant.
                                This action cannot be undone.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Cancel</AlertDialogCancel>
                              <AlertDialogAction
                                onClick={() => onDeleteMerchant(merchant.id)}
                              >
                                Delete
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </RowActions>
                    </div>
                  </ManagementTableCell>
                </ManagementTableRow>
              );
            })}
          </ManagementTableBody>
        </ManagementTable>
      )}
    </ManagementTableFrame>
  );
}
