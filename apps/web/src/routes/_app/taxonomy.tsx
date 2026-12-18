import { useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { format } from "date-fns";
import type { LucideIcon } from "lucide-react";
import * as LucideIcons from "lucide-react";
import {
  EyeOffIcon,
  FolderIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { CreateCategoryDialog } from "@/components/categories/create-category-dialog";
import { EditCategoryDialog } from "@/components/categories/edit-category-dialog";
import { PageHeader } from "@/components/layout/page-header";
import { MerchantDetailDrawer } from "@/components/merchants/merchant-detail-drawer";
import { MerchantTable } from "@/components/merchants/merchant-table";
import { CreateMerchantDialog } from "@/components/merchants/create-merchant-dialog";
import { EditMerchantDialog } from "@/components/merchants/edit-merchant-dialog";
import { MergeMerchantForm } from "@/components/merchants/merge-merchant-form";
import {
  TaxonomyTabs,
  type TaxonomyTab,
} from "@/components/taxonomy/taxonomy-tabs";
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
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ManagementTableFrame,
  ManagementTableState,
} from "@/components/ui/management-table";
import {
  ManagementToolbar,
  ManagementToolbarSearch,
} from "@/components/ui/management-toolbar";
import { useSession } from "@/lib/auth-client";
import { DEFAULT_MERCHANT_SORT, type MerchantSort } from "@/lib/taxonomy";
import { cn, formatCurrency, formatValueWithPrivacy } from "@/lib/utils";
import { orpc, queryClient } from "@/utils/orpc";

type Category = Awaited<
  ReturnType<typeof orpc.categories.getUserCategories.call>
>["categories"][number];
type CategoryUsage = Awaited<
  ReturnType<typeof orpc.categories.getCategoryUsage.call>
>[number];

export const Route = createFileRoute("/_app/taxonomy")({
  component: RouteComponent,
  loader: ({ context: { queryClient } }) =>
    Promise.all([
      queryClient.ensureQueryData(
        orpc.merchants.getUserMerchants.queryOptions(),
      ),
      queryClient.ensureQueryData(
        orpc.categories.getUserCategories.queryOptions(),
      ),
      queryClient.ensureQueryData(
        orpc.merchants.getMerchantUsage.queryOptions(),
      ),
      queryClient.ensureQueryData(
        orpc.categories.getCategoryUsage.queryOptions(),
      ),
      queryClient.ensureQueryData(orpc.recurring.list.queryOptions()),
    ]),
});

function formatLastUsed(value: string | null) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return format(date, "MMM d, yyyy");
}

function usageSummary(
  count: number,
  totalAmount: number,
  lastTransactionDate: string | null,
  isPrivacyMode: boolean,
) {
  if (count === 0) return "No activity yet";
  const parts = [
    `${count} ${count === 1 ? "transaction" : "transactions"}`,
    formatValueWithPrivacy(formatCurrency(totalAmount), isPrivacyMode),
  ];
  const lastUsed = formatLastUsed(lastTransactionDate);
  if (lastUsed) parts.push(`last ${lastUsed}`);
  return parts.join(" · ");
}

function DeleteEntityButton({
  label,
  onConfirm,
}: {
  label: string;
  onConfirm: () => Promise<void>;
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 text-muted-foreground hover:text-destructive"
          aria-label={`Delete ${label}`}
        >
          <Trash2Icon className="h-4 w-4" />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {label}?</AlertDialogTitle>
          <AlertDialogDescription>
            This action cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={() => onConfirm()}>
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function CategoryRow({
  category,
  usage,
  isPrivacyMode,
  onEdit,
  onDelete,
}: {
  category: Category;
  usage?: CategoryUsage;
  isPrivacyMode: boolean;
  onEdit: () => void;
  onDelete: () => Promise<void>;
}) {
  const Icon = category.icon
    ? (LucideIcons[category.icon as keyof typeof LucideIcons] as LucideIcon)
    : FolderIcon;

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border p-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <Icon
            className={cn(
              "h-4 w-4 shrink-0 text-muted-foreground",
              category.treatAsIncome && "text-income",
            )}
          />
          <span className="truncate font-medium">
            {category.parentCategory
              ? `${category.parentCategory.name} → ${category.name}`
              : category.name}
          </span>
          {category.treatAsIncome ? (
            <Badge variant="success" className="text-[10px]">
              Income
            </Badge>
          ) : null}
          {category.hideFromInsights ? (
            <Badge variant="outline" className="text-[10px]">
              <EyeOffIcon className="h-3 w-3" />
              Hidden
            </Badge>
          ) : null}
        </div>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {usage
            ? usageSummary(
                usage.transactionCount,
                usage.totalAmount,
                usage.lastTransactionDate,
                isPrivacyMode,
              )
            : "No activity yet"}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 text-muted-foreground hover:text-foreground"
          onClick={onEdit}
          aria-label={`Edit ${category.name}`}
        >
          <PencilIcon className="h-4 w-4" />
        </Button>
        <DeleteEntityButton label={category.name} onConfirm={onDelete} />
      </div>
    </div>
  );
}

function RouteComponent() {
  const { data: session } = useSession();
  const isPrivacyMode = session?.settings?.isPrivacyMode ?? false;
  const [tab, setTab] = useState<TaxonomyTab>("merchants");
  const [searchQuery, setSearchQuery] = useState("");
  const [merchantSort, setMerchantSort] = useState<MerchantSort>(
    DEFAULT_MERCHANT_SORT,
  );

  const { data: merchantsData, isLoading: merchantsLoading } = useQuery(
    orpc.merchants.getUserMerchants.queryOptions(),
  );
  const { data: categoriesData, isLoading: categoriesLoading } = useQuery(
    orpc.categories.getUserCategories.queryOptions(),
  );
  const { data: merchantUsageData } = useQuery(
    orpc.merchants.getMerchantUsage.queryOptions(),
  );
  const { data: categoryUsageData } = useQuery(
    orpc.categories.getCategoryUsage.queryOptions(),
  );
  const { data: recurringData } = useQuery(orpc.recurring.list.queryOptions());

  const [createMerchantOpen, setCreateMerchantOpen] = useState(false);
  const [editMerchantId, setEditMerchantId] = useState<string | null>(null);
  const [mergeMerchantId, setMergeMerchantId] = useState<string | null>(null);
  const [selectedMerchantId, setSelectedMerchantId] = useState<string | null>(
    null,
  );
  const [createCategoryOpen, setCreateCategoryOpen] = useState(false);
  const [editCategoryId, setEditCategoryId] = useState<string | null>(null);

  const merchants = merchantsData ?? [];
  const categories = categoriesData?.categories ?? [];

  const merchantUsageById = useMemo(
    () =>
      new Map((merchantUsageData ?? []).map((row) => [row.merchantId, row])),
    [merchantUsageData],
  );
  const categoryUsageById = useMemo(
    () =>
      new Map((categoryUsageData ?? []).map((row) => [row.categoryId, row])),
    [categoryUsageData],
  );

  const refresh = () => {
    queryClient.invalidateQueries({
      queryKey: orpc.merchants.getUserMerchants.queryOptions().queryKey,
    });
    queryClient.invalidateQueries({
      queryKey: orpc.categories.getUserCategories.queryOptions().queryKey,
    });
    queryClient.invalidateQueries({
      queryKey: orpc.merchants.getMerchantUsage.queryOptions().queryKey,
    });
    queryClient.invalidateQueries({
      queryKey: orpc.categories.getCategoryUsage.queryOptions().queryKey,
    });
  };

  const { mutateAsync: deleteMerchant } = useMutation(
    orpc.merchants.deleteMerchant.mutationOptions({ onSuccess: refresh }),
  );
  const { mutateAsync: deleteCategory } = useMutation(
    orpc.categories.deleteCategory.mutationOptions({ onSuccess: refresh }),
  );
  const { mutateAsync: applyMerchant, isPending: isApplyingMerchant } =
    useMutation(
      orpc.merchants.applyMerchant.mutationOptions({ onSuccess: refresh }),
    );
  const { mutateAsync: applyAllMerchants, isPending: isApplyingAll } =
    useMutation(orpc.merchants.applyAllMerchants.mutationOptions());

  const handleApplyAllMerchants = async () => {
    try {
      const result = await applyAllMerchants({});
      toast.success(result.message);
    } catch (error) {
      toast.error(
        `Failed to apply all merchants: ${
          error instanceof Error ? error.message : "Unknown error"
        }`,
      );
    }
  };

  const handleApplyMerchant = async (id: string) => {
    try {
      const result = await applyMerchant({ id });
      toast.success(result.message);
    } catch (error) {
      toast.error(
        `Failed to apply merchant: ${
          error instanceof Error ? error.message : "Unknown error"
        }`,
      );
    }
  };

  const handleDeleteMerchant = async (merchantId: string) => {
    try {
      const result = await deleteMerchant({ id: merchantId });
      toast.success(result.message);
      setSelectedMerchantId((current) =>
        current === merchantId ? null : current,
      );
    } catch (error) {
      toast.error(
        `Failed to delete merchant: ${
          error instanceof Error ? error.message : "Unknown error"
        }`,
      );
    }
  };

  const filteredCategories = useMemo(() => {
    if (!searchQuery.trim()) return categories;
    const query = searchQuery.toLowerCase().trim();
    const matchingIds = new Set<string>();
    for (const category of categories) {
      if (
        category.name.toLowerCase().includes(query) ||
        category.icon?.toLowerCase().includes(query)
      ) {
        matchingIds.add(category.id);
      }
    }
    const resultIds = new Set<string>(matchingIds);
    for (const category of categories) {
      if (category.parentCategory && matchingIds.has(category.id)) {
        resultIds.add(category.parentCategory.id);
      }
    }
    return categories.filter((category) => resultIds.has(category.id));
  }, [categories, searchQuery]);

  const selectedMerchant = selectedMerchantId
    ? (merchants.find((merchant) => merchant.id === selectedMerchantId) ?? null)
    : null;

  const mergeMerchant = mergeMerchantId
    ? (merchants.find((merchant) => merchant.id === mergeMerchantId) ?? null)
    : null;

  return (
    <div className="min-h-full">
      <PageHeader title="Taxonomy" />

      <div className="mx-auto max-w-screen-2xl space-y-4 px-4 py-8 lg:px-8">
        <TaxonomyTabs
          activeTab={tab}
          onTabChange={setTab}
          merchantCount={merchants.length}
          categoryCount={categories.length}
        />

        {tab === "merchants" ? (
          <MerchantTable
            merchants={merchants}
            usageById={merchantUsageById}
            isPrivacyMode={isPrivacyMode}
            isLoading={merchantsLoading}
            searchQuery={searchQuery}
            onSearchQueryChange={setSearchQuery}
            sort={merchantSort}
            onSortChange={setMerchantSort}
            isApplyingMerchant={isApplyingMerchant}
            isApplyingAll={isApplyingAll}
            onApplyMerchant={handleApplyMerchant}
            onApplyAll={handleApplyAllMerchants}
            onEditMerchant={setEditMerchantId}
            onMergeMerchant={setMergeMerchantId}
            onDeleteMerchant={(merchantId) => {
              void handleDeleteMerchant(merchantId);
            }}
            onViewMerchant={setSelectedMerchantId}
            onCreateMerchant={() => setCreateMerchantOpen(true)}
          />
        ) : (
          <ManagementTableFrame
            id="taxonomy-panel-categories"
            role="tabpanel"
            aria-labelledby="taxonomy-tab-categories"
            aria-label="Categories"
            toolbar={
              <ManagementToolbar
                search={
                  <ManagementToolbarSearch
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    placeholder="Search categories..."
                    aria-label="Search categories"
                  />
                }
                count={
                  categoriesLoading
                    ? "Loading categories"
                    : searchQuery.trim()
                      ? `${filteredCategories.length} of ${categories.length} categories`
                      : `${categories.length} categories`
                }
                actions={
                  <Button size="sm" onClick={() => setCreateCategoryOpen(true)}>
                    <PlusIcon className="mr-1.5 h-4 w-4" />
                    New
                  </Button>
                }
              />
            }
          >
            {categoriesLoading ? (
              <ManagementTableState
                state="loading"
                loadingLabel="Loading categories"
              />
            ) : filteredCategories.length === 0 ? (
              <ManagementTableState
                state="empty"
                title={
                  searchQuery.trim()
                    ? "No categories match your search"
                    : "No categories yet"
                }
                description={
                  searchQuery.trim()
                    ? "Try a different category name or icon."
                    : "Create your first category to organize transactions."
                }
              />
            ) : (
              <div className="space-y-2 p-3 sm:p-4">
                {filteredCategories.map((category) => (
                  <CategoryRow
                    key={category.id}
                    category={category}
                    usage={categoryUsageById.get(category.id)}
                    isPrivacyMode={isPrivacyMode}
                    onEdit={() => setEditCategoryId(category.id)}
                    onDelete={async () => {
                      await deleteCategory({ id: category.id });
                    }}
                  />
                ))}
              </div>
            )}
          </ManagementTableFrame>
        )}
      </div>

      <MerchantDetailDrawer
        merchant={selectedMerchant}
        usage={
          selectedMerchant
            ? merchantUsageById.get(selectedMerchant.id)
            : undefined
        }
        recurringRules={recurringData?.rules ?? []}
        isPrivacyMode={isPrivacyMode}
        isApplying={isApplyingMerchant}
        onOpenChange={(open) => {
          if (!open) setSelectedMerchantId(null);
        }}
        onApply={(merchantId) => {
          void handleApplyMerchant(merchantId);
        }}
        onEdit={(merchantId) => {
          setSelectedMerchantId(null);
          setEditMerchantId(merchantId);
        }}
        onMerge={(merchantId) => {
          setSelectedMerchantId(null);
          setMergeMerchantId(merchantId);
        }}
        onDelete={(merchantId) => {
          void handleDeleteMerchant(merchantId);
        }}
      />

      <CreateMerchantDialog
        open={createMerchantOpen}
        onOpenChange={setCreateMerchantOpen}
        onSuccess={refresh}
      />

      <EditMerchantDialog
        open={editMerchantId !== null}
        onOpenChange={(open) => {
          if (!open) setEditMerchantId(null);
        }}
        merchantId={editMerchantId ?? ""}
        onSuccess={refresh}
      />

      <CreateCategoryDialog
        open={createCategoryOpen}
        onOpenChange={setCreateCategoryOpen}
        onSuccess={refresh}
      />

      <EditCategoryDialog
        open={editCategoryId !== null}
        onOpenChange={(open) => {
          if (!open) setEditCategoryId(null);
        }}
        categoryId={editCategoryId ?? ""}
        onSuccess={refresh}
      />

      <Dialog
        open={mergeMerchant !== null}
        onOpenChange={(open) => {
          if (!open) setMergeMerchantId(null);
        }}
      >
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>Merge Merchant</DialogTitle>
          </DialogHeader>
          {mergeMerchant ? (
            <MergeMerchantForm
              sourceMerchant={mergeMerchant}
              callback={() => {
                setMergeMerchantId(null);
                refresh();
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
