import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const state = vi.hoisted(() => ({
  client: null as QueryClient | null,
  captured: new Map<string, Record<string, unknown>>(),
}));

vi.mock("@/utils/orpc", () => {
  const transactionMutation = (name: string) => ({
    mutationOptions: (options: Record<string, unknown> = {}) => ({
      ...options,
      __name: name,
    }),
  });
  return {
    orpc: {
      transactions: {
        getView: {
          queryOptions: (options?: { input?: unknown }) => ({
            queryKey: ["transactions", "getView", options?.input],
          }),
        },
        getViewSummary: {
          queryOptions: (options?: { input?: unknown }) => ({
            queryKey: ["transactions", "getViewSummary", options?.input],
          }),
        },
        updateTransactionCategory: transactionMutation("updateCategory"),
        updateTransactionMerchant: transactionMutation("updateMerchant"),
        updateTransactionNotes: transactionMutation("updateNotes"),
        toggleTransactionReviewed: transactionMutation("toggleReviewed"),
        deleteTransaction: transactionMutation("deleteTransaction"),
        splitTransaction: transactionMutation("splitTransaction"),
        bulkUpdateTransactionReviewed: transactionMutation("bulkReviewed"),
        bulkUpdateTransactionCategory: transactionMutation("bulkCategory"),
        bulkUpdateTransactionMerchant: transactionMutation("bulkMerchant"),
        bulkDeleteTransactions: transactionMutation("bulkDelete"),
      },
      categories: {
        getUserCategories: {
          queryOptions: () => ({ queryKey: ["categories"] }),
        },
      },
      merchants: {
        getUserMerchants: { queryOptions: () => ({ queryKey: ["merchants"] }) },
      },
      dashboard: {
        key: () => ["dashboard"],
      },
    },
  };
});

vi.mock("@tanstack/react-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-query")>();
  return {
    ...actual,
    useQueryClient: () => state.client,
    useMutation: (options: Record<string, unknown>) => {
      state.captured.set(options.__name as string, options);
      return {
        mutate: vi.fn(),
        mutateAsync: vi.fn(),
        isPending: false,
        variables: undefined,
      };
    },
  };
});

import { useTransactionMutations } from "@/hooks/use-transaction-mutations";
import { viewQueryOptions, viewSearchSchema } from "@/lib/transaction-view";

const allSearch = viewSearchSchema.parse({ q: "coffee", page: 2 });
const sessionKey = ["session"] as const;

type ToggleOptions = {
  onMutate: (vars: { id: string }) => Promise<unknown>;
  onError: (...args: unknown[]) => void;
  onSettled: () => Promise<void>;
};

function getToggleOptions() {
  return state.captured.get("toggleReviewed") as unknown as ToggleOptions;
}

function makeViewData() {
  return {
    transactions: [
      { id: "a", reviewed: false, categoryId: "old", merchantId: null },
      { id: "b", reviewed: true, categoryId: "old", merchantId: null },
      { id: "c", reviewed: false, categoryId: "old", merchantId: null },
    ],
    pagination: { total: 130, page: 2, pageSize: 25, totalPages: 6 },
  };
}

function setup(viewSearch = allSearch) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  state.client = client;
  state.captured.clear();
  const viewKey = viewQueryOptions(viewSearch).queryKey;
  client.setQueryData(viewKey, makeViewData());
  client.setQueryData(sessionKey, {
    user: { id: "user-1" },
    meta: { unreviewedTransactionCount: 2 },
  });
  useTransactionMutations(viewSearch, "ledger");
  return { client, viewKey };
}

describe("transaction mutation optimistic review queue behavior", () => {
  beforeEach(() => {
    state.client = null;
    state.captured.clear();
  });

  it("removes a reviewed row from the unreviewed queue immediately and rolls back on failure", async () => {
    const reviewSearch = viewSearchSchema.parse({
      review: "unreviewed",
      page: 1,
      pageSize: 25,
    });
    const { client, viewKey } = setup(reviewSearch);
    const options = getToggleOptions();
    const vars = { id: "a" };

    const context = await options.onMutate(vars);

    const optimistic = client.getQueryData(viewKey) as ReturnType<
      typeof makeViewData
    >;
    expect(optimistic.transactions.map((tx) => tx.id)).toEqual(["b", "c"]);
    expect(optimistic.pagination.total).toBe(129);
    expect(
      (
        client.getQueryData(sessionKey) as {
          meta: { unreviewedTransactionCount: number };
        }
      ).meta.unreviewedTransactionCount,
    ).toBe(1);

    options.onError(new Error("Network down"), vars, context);

    const rolledBack = client.getQueryData(viewKey) as ReturnType<
      typeof makeViewData
    >;
    expect(rolledBack.transactions.map((tx) => tx.id)).toEqual(["a", "b", "c"]);
    expect(rolledBack.pagination.total).toBe(130);
    expect(
      (
        client.getQueryData(sessionKey) as {
          meta: { unreviewedTransactionCount: number };
        }
      ).meta.unreviewedTransactionCount,
    ).toBe(2);
  });

  it("keeps toggled rows in an unfiltered view", async () => {
    const { client, viewKey } = setup();
    const options = getToggleOptions();
    const vars = { id: "a" };

    await options.onMutate(vars);

    const optimistic = client.getQueryData(viewKey) as ReturnType<
      typeof makeViewData
    >;
    expect(optimistic.transactions.map((tx) => [tx.id, tx.reviewed])).toEqual([
      ["a", true],
      ["b", true],
      ["c", false],
    ]);
  });

  it("removes a row from the reviewed queue when it becomes unreviewed", async () => {
    const reviewSearch = viewSearchSchema.parse({
      review: "reviewed",
      page: 2,
      pageSize: 25,
    });
    const { client, viewKey } = setup(reviewSearch);
    const options = getToggleOptions();

    await options.onMutate({ id: "b" });

    const optimistic = client.getQueryData(viewKey) as ReturnType<
      typeof makeViewData
    >;
    expect(optimistic.transactions.map((tx) => tx.id)).toEqual(["a", "c"]);
    expect(optimistic.pagination.total).toBe(129);
  });
});
