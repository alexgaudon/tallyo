import { Link } from "@tanstack/react-router";
import { format } from "date-fns";
import {
  ArrowUpRightIcon,
  ChevronRightIcon,
  EyeOffIcon,
  FolderIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";
import { type KeyboardEvent, useMemo, useState } from "react";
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
import { getColorFromCategoryId } from "@/lib/chart-colors";
import {
  buildCategoryTree,
  type CategoryUsageLike,
  filterCategoryTree,
  flattenCategoryTree,
} from "@/lib/taxonomy";
import { cn, formatCurrency, formatValueWithPrivacy } from "@/lib/utils";
import type { Category } from "../../../../server/src/routers";
import { getCategoryIcon } from "./category-icons";

const CATEGORY_ROW_PREFIX = "category-row-";

const formatLastUsed = (value: string | null | undefined) => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return format(date, "MMM d, yyyy");
};

export interface CategoryTreeTableProps {
  categories: Category[];
  usageById: Map<string, CategoryUsageLike>;
  isPrivacyMode: boolean;
  isLoading: boolean;
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  onEditCategory: (categoryId: string) => void;
  onDeleteCategory: (categoryId: string) => void;
  onCreateCategory: () => void;
}

function CategoryTableToolbar({
  searchQuery,
  countLabel,
  onSearchChange,
  onCreateCategory,
}: {
  searchQuery: string;
  countLabel: string;
  onSearchChange: (value: string) => void;
  onCreateCategory: () => void;
}) {
  return (
    <ManagementToolbar
      search={
        <ManagementToolbarSearch
          value={searchQuery}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder="Search parent, group, or child categories..."
          aria-label="Search categories"
        />
      }
      count={countLabel}
      actions={
        <Button size="sm" onClick={onCreateCategory}>
          <PlusIcon className="mr-1.5 h-4 w-4" />
          New
        </Button>
      }
    />
  );
}

function CategoryTableHead() {
  return (
    <ManagementTableHead>
      <tr>
        <ManagementTableHeaderCell className="w-[28%]">
          Category
        </ManagementTableHeaderCell>
        <ManagementTableHeaderCell align="right" className="w-[11%]">
          Direct usage
        </ManagementTableHeaderCell>
        <ManagementTableHeaderCell align="right" className="w-[13%]">
          Transaction value
        </ManagementTableHeaderCell>
        <ManagementTableHeaderCell className="w-[12%]">
          Last activity
        </ManagementTableHeaderCell>
        <ManagementTableHeaderCell className="w-[20%]">
          Settings
        </ManagementTableHeaderCell>
        <ManagementTableHeaderCell align="right" className="w-[16%]">
          Actions
        </ManagementTableHeaderCell>
      </tr>
    </ManagementTableHead>
  );
}

function CategoryTableState({
  isLoading,
  categoryCount,
  rowCount,
}: {
  isLoading: boolean;
  categoryCount: number;
  rowCount: number;
}) {
  if (isLoading) {
    return (
      <ManagementTableState
        state="loading"
        loadingLabel="Loading categories"
        loadingRows={6}
      />
    );
  }
  if (categoryCount === 0) {
    return (
      <ManagementTableState
        state="empty"
        title="No categories yet"
        description="Create your first category to organize transactions."
      />
    );
  }
  if (rowCount === 0) {
    return (
      <ManagementTableState
        state="empty"
        title="No categories match your search"
        description="Try a parent, group, or child category name or icon."
      />
    );
  }
  return null;
}

export function CategoryTreeTable({
  categories,
  usageById,
  isPrivacyMode,
  isLoading,
  searchQuery,
  onSearchQueryChange,
  onEditCategory,
  onDeleteCategory,
  onCreateCategory,
}: CategoryTreeTableProps) {
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set());

  const handleSearchChange = (value: string) => {
    setCollapsedIds(new Set());
    onSearchQueryChange(value);
  };

  const tree = useMemo(() => buildCategoryTree(categories), [categories]);
  const filteredTree = useMemo(
    () => filterCategoryTree(tree, searchQuery),
    [tree, searchQuery],
  );
  const rows = useMemo(
    () => flattenCategoryTree(filteredTree.tree, collapsedIds),
    [filteredTree.tree, collapsedIds],
  );

  const toggleCategory = (categoryId: string) => {
    setCollapsedIds((previous) => {
      const next = new Set(previous);
      if (next.has(categoryId)) next.delete(categoryId);
      else next.add(categoryId);
      return next;
    });
  };

  const handleToggleKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    categoryId: string,
    expanded: boolean,
  ) => {
    if (event.key === "ArrowRight" && !expanded) {
      event.preventDefault();
      toggleCategory(categoryId);
    } else if (event.key === "ArrowLeft" && expanded) {
      event.preventDefault();
      toggleCategory(categoryId);
    }
  };

  const hasSearch = searchQuery.trim().length > 0;
  const countLabel = isLoading
    ? "Loading categories"
    : hasSearch
      ? `${filteredTree.matchedIds.size} matching · ${categories.length} total`
      : `${categories.length} categor${categories.length === 1 ? "y" : "ies"}`;

  return (
    <ManagementTableFrame
      id="taxonomy-panel-categories"
      role="tabpanel"
      aria-labelledby="taxonomy-tab-categories"
      aria-label="Categories"
      toolbar={
        <CategoryTableToolbar
          searchQuery={searchQuery}
          countLabel={countLabel}
          onSearchChange={handleSearchChange}
          onCreateCategory={onCreateCategory}
        />
      }
    >
      <CategoryTableState
        isLoading={isLoading}
        categoryCount={categories.length}
        rowCount={rows.length}
      />
      {isLoading || categories.length === 0 || rows.length === 0 ? null : (
        <ManagementTable aria-label="Categories">
          <CategoryTableHead />
          <ManagementTableBody>
            {rows.map((row) => {
              const { category } = row;
              const usage = usageById.get(category.id);
              const transactionCount = usage?.transactionCount ?? 0;
              const transactionValue = formatValueWithPrivacy(
                formatCurrency(usage?.totalAmount ?? 0),
                isPrivacyMode,
              );
              const lastActivity = formatLastUsed(usage?.lastTransactionDate);
              const Icon = getCategoryIcon(category.icon)?.Icon ?? FolderIcon;
              const swatchColor = getColorFromCategoryId(category.id);
              const controlledIds = row.childCategoryIds
                .map((id) => `${CATEGORY_ROW_PREFIX}${id}`)
                .join(" ");

              return (
                <ManagementTableRow
                  key={category.id}
                  id={`${CATEGORY_ROW_PREFIX}${category.id}`}
                  data-depth={row.depth}
                  className="grid grid-cols-2 items-start gap-x-3 gap-y-2 px-3 py-3 @min-[60rem]:table-row @min-[60rem]:h-12 @min-[60rem]:px-0 @min-[60rem]:py-0"
                >
                  <ManagementTableCell
                    label="Category"
                    className="col-span-2 min-w-0 @min-[60rem]:col-auto"
                  >
                    <div
                      className="flex min-w-0 items-center gap-1.5"
                      style={
                        row.depth > 0
                          ? { paddingInlineStart: `${row.depth * 1.125}rem` }
                          : undefined
                      }
                    >
                      {row.hasChildren ? (
                        <button
                          type="button"
                          onClick={() => toggleCategory(category.id)}
                          onKeyDown={(event) =>
                            handleToggleKeyDown(
                              event,
                              category.id,
                              row.expanded,
                            )
                          }
                          aria-expanded={row.expanded}
                          aria-controls={
                            row.expanded ? controlledIds : undefined
                          }
                          aria-label={`${row.expanded ? "Collapse" : "Expand"} ${category.name}`}
                          className="flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-soft hover:bg-muted/60 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring @min-[60rem]:size-8"
                        >
                          <ChevronRightIcon
                            className={cn(
                              "size-4 transition-transform duration-150",
                              row.expanded && "rotate-90",
                            )}
                            aria-hidden="true"
                          />
                        </button>
                      ) : (
                        <span
                          className="size-11 shrink-0 @min-[60rem]:size-8"
                          aria-hidden="true"
                        />
                      )}
                      <span
                        className="size-3 shrink-0 rounded-sm border border-border"
                        style={{ backgroundColor: swatchColor }}
                        aria-hidden="true"
                      />
                      <Icon
                        className={cn(
                          "size-4 shrink-0 text-muted-foreground",
                          category.treatAsIncome && "text-income",
                        )}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 truncate px-1 text-sm font-medium text-foreground">
                        {category.name}
                      </span>
                      {category.parentCategory ? (
                        <span className="sr-only">
                          under {category.parentCategory.name}
                        </span>
                      ) : null}
                    </div>
                  </ManagementTableCell>

                  <ManagementTableCell
                    label="Direct usage"
                    align="right"
                    className="min-w-0 tabular-nums"
                  >
                    {transactionCount}
                  </ManagementTableCell>

                  <ManagementTableCell
                    label="Transaction value"
                    align="right"
                    className="min-w-0 font-mono text-xs tabular-nums text-foreground"
                  >
                    {transactionValue}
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

                  <ManagementTableCell label="Settings" className="min-w-0">
                    <div className="flex flex-wrap gap-1">
                      <Badge
                        variant={category.treatAsIncome ? "success" : "outline"}
                      >
                        {category.treatAsIncome ? "Income" : "Expense"}
                      </Badge>
                      <Badge
                        variant={
                          category.hideFromInsights ? "outline" : "secondary"
                        }
                        className="gap-1"
                      >
                        {category.hideFromInsights ? (
                          <EyeOffIcon className="h-3 w-3" aria-hidden="true" />
                        ) : null}
                        {category.hideFromInsights
                          ? "Hidden from insights"
                          : "Visible in insights"}
                      </Badge>
                    </div>
                  </ManagementTableCell>

                  <ManagementTableCell className="col-span-2 min-w-0 @min-[60rem]:col-auto">
                    <div className="flex justify-end">
                      <RowActions>
                        <RowActionButton
                          label={`View transactions for ${category.name}`}
                          asChild
                          className="size-11 @min-[60rem]:size-9"
                        >
                          <Link
                            to="/transactions"
                            search={{ categories: [category.id] }}
                          >
                            <ArrowUpRightIcon className="size-4" />
                          </Link>
                        </RowActionButton>
                        <RowActionButton
                          label={`Edit ${category.name}`}
                          onClick={() => onEditCategory(category.id)}
                          className="size-11 @min-[60rem]:size-9"
                        >
                          <PencilIcon className="size-4" />
                        </RowActionButton>
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <RowActionButton
                              label={`Delete ${category.name}`}
                              tone="destructive"
                              className="size-11 @min-[60rem]:size-9"
                            >
                              <Trash2Icon className="size-4" />
                            </RowActionButton>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>
                                Delete {category.name}?
                              </AlertDialogTitle>
                              <AlertDialogDescription>
                                {row.hasChildren
                                  ? "This also deletes its child categories. Transactions in removed categories will have no category."
                                  : "Transactions assigned to this category will have no category."}{" "}
                                This action cannot be undone.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Cancel</AlertDialogCancel>
                              <AlertDialogAction
                                onClick={() => onDeleteCategory(category.id)}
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
