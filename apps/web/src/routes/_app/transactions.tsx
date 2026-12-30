import { useQueryClient } from "@tanstack/react-query";
import {
  createFileRoute,
  useNavigate,
  useSearch,
} from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { z } from "zod";
import { PageHeader, pageContentWidth } from "@/components/layout/page-header";
import { CreateTransactionForm } from "@/components/transactions/create-transaction-form";
import { LedgerView } from "@/components/transactions/ledger-view";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { EntityPickerProvider } from "@/components/ui/entity-picker-sheet";
import {
  type ViewSearch,
  viewQueryOptions,
  viewSearchSchema,
  viewSummaryQueryOptions,
} from "@/lib/transaction-view";
import { cn } from "@/lib/utils";
import { orpc } from "@/utils/orpc";

const ledgerSearchSchema = viewSearchSchema.extend({
  // UI-only affordances. They are not part of the transaction view, so they
  // are excluded from the loader deps below.
  create: z.boolean().optional(),
  transaction: z
    .union([z.string(), z.number()])
    .transform((value) => String(value))
    .optional(),
});

export const Route = createFileRoute("/_app/transactions")({
  validateSearch: ledgerSearchSchema,
  loaderDeps: ({ search }) => {
    const { create: _create, transaction: _transaction, ...view } = search;
    return view;
  },
  loader: ({ context: { queryClient }, deps, cause }) => {
    // Start the request during navigation or intent preload. The mounted query
    // shares it and renders loading or retry controls while it settles.
    if (cause === "stay") return;
    void queryClient.prefetchQuery(viewQueryOptions(deps));
  },
  component: RouteComponent,
});

function RouteComponent() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const search = useSearch({ from: "/_app/transactions" });

  const [isCreateFormOpen, setIsCreateFormOpen] = useState(false);

  const viewKey = viewQueryOptions(search).queryKey;
  const summaryKey = viewSummaryQueryOptions(search).queryKey;

  useEffect(() => {
    if (search.create) {
      setIsCreateFormOpen(true);
      navigate({
        to: "/transactions",
        search: (prev) => ({ ...prev, create: undefined }),
        replace: true,
      });
    }
  }, [search.create, navigate]);

  const handleViewChange = (
    next: ViewSearch,
    options?: { replace?: boolean },
  ) => {
    return navigate({
      to: "/transactions",
      search: (prev) => ({
        ...next,
        create: prev.create,
        transaction: prev.transaction,
      }),
      replace: options?.replace ?? false,
      resetScroll: false,
    });
  };

  const handleCreateSuccess = () => {
    void queryClient.invalidateQueries({ queryKey: viewKey });
    void queryClient.invalidateQueries({ queryKey: summaryKey });
    void queryClient.invalidateQueries({
      queryKey: orpc.categories.getUserCategories.queryOptions().queryKey,
    });
    setIsCreateFormOpen(false);
  };

  return (
    <EntityPickerProvider>
      <div className="min-h-full">
        <PageHeader
          title="Transactions"
          actions={
            <Dialog open={isCreateFormOpen} onOpenChange={setIsCreateFormOpen}>
              <DialogTrigger asChild>
                <Button>
                  <Plus className="h-4 w-4" />
                  <span className="text-sm">Add transaction</span>
                </Button>
              </DialogTrigger>
              <DialogContent
                className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-[620px]"
                closeButtonClassName="max-sm:flex max-sm:size-11 max-sm:items-center max-sm:justify-center"
              >
                <DialogHeader className="max-sm:pr-11">
                  <DialogTitle>Create new transaction</DialogTitle>
                  <DialogDescription>
                    Add a new transaction to your records.
                  </DialogDescription>
                </DialogHeader>
                <CreateTransactionForm callback={handleCreateSuccess} />
              </DialogContent>
            </Dialog>
          }
        />

        <div className={cn(pageContentWidth, "space-y-6 py-5 sm:py-6")}>
          <LedgerView
            view={search}
            onViewChange={handleViewChange}
            onAddTransaction={() => setIsCreateFormOpen(true)}
          />
        </div>
      </div>
    </EntityPickerProvider>
  );
}
