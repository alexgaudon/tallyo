import { useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { CategoryTreeTable } from "@/components/categories/category-tree-table";
import { CreateCategoryDialog } from "@/components/categories/create-category-dialog";
import { EditCategoryDialog } from "@/components/categories/edit-category-dialog";
import { PageHeader, pageContentWidth } from "@/components/layout/page-header";
import { CreateMerchantDialog } from "@/components/merchants/create-merchant-dialog";
import { EditMerchantDialog } from "@/components/merchants/edit-merchant-dialog";
import { MerchantDetailDrawer } from "@/components/merchants/merchant-detail-drawer";
import { MerchantTable } from "@/components/merchants/merchant-table";
import { MergeMerchantForm } from "@/components/merchants/merge-merchant-form";
import {
  TaxonomyTabs,
  type TaxonomyTab,
} from "@/components/taxonomy/taxonomy-tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useSession } from "@/lib/auth-client";
import { DEFAULT_MERCHANT_SORT, type MerchantSort } from "@/lib/taxonomy";
import { cn } from "@/lib/utils";
import { orpc, queryClient } from "@/utils/orpc";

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

  const merchants = useMemo(() => merchantsData ?? [], [merchantsData]);
  const categories = useMemo(
    () => categoriesData?.categories ?? [],
    [categoriesData],
  );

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
    useMutation(
      orpc.merchants.applyAllMerchants.mutationOptions({ onSuccess: refresh }),
    );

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

  const handleDeleteCategory = async (categoryId: string) => {
    try {
      await deleteCategory({ id: categoryId });
      toast.success("Category deleted");
    } catch (error) {
      toast.error(
        `Failed to delete category: ${
          error instanceof Error ? error.message : "Unknown error"
        }`,
      );
    }
  };

  const selectedMerchant = selectedMerchantId
    ? (merchants.find((merchant) => merchant.id === selectedMerchantId) ?? null)
    : null;

  const mergeMerchant = mergeMerchantId
    ? (merchants.find((merchant) => merchant.id === mergeMerchantId) ?? null)
    : null;

  return (
    <div className="min-h-full">
      <PageHeader title="Taxonomy" />

      <div className={cn(pageContentWidth, "space-y-4 py-5 sm:py-6")}>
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
          <CategoryTreeTable
            categories={categories}
            usageById={categoryUsageById}
            isPrivacyMode={isPrivacyMode}
            isLoading={categoriesLoading}
            searchQuery={searchQuery}
            onSearchQueryChange={setSearchQuery}
            onEditCategory={setEditCategoryId}
            onDeleteCategory={(categoryId) => {
              void handleDeleteCategory(categoryId);
            }}
            onCreateCategory={() => setCreateCategoryOpen(true)}
          />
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
            <DialogTitle>Merge merchant</DialogTitle>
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
