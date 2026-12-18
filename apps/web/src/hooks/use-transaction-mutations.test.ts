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
  const queryOptions = (name: string) => ({
    queryOptions: (options?: { input?: unknown }) => ({
      queryKey: ["transactions", name, options?.input],
    }),
  });
  return {
    orpc: {
      transactions: {
        getView: queryOptions("getView"),
        getViewSummary: queryOptions("getViewSummary"),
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

const search = viewSearchSchema.parse({ q: "coffee", page: 2 });
const sessionKey = ["session"] as const;

type BulkMutationOptions = {
  onMutate: (vars: never) => Promise<unknown>;
  onError: (...args: unknown[]) => void;
  onSettled: () => Promise<void>;
};

function getBulkOptions(name: string) {
  return state.captured.get(name) as unknown as BulkMutationOptions;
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

function setup(viewSearch = search) {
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

describe("transaction mutation optimistic bulk behavior", () => {
  beforeEach(() => {
    state.client = null;
    state.captured.clear();
  });

  it("rolls back optimistic review state and the session count on error", async () => {
    const { client, viewKey } = setup();
    const options = getBulkOptions("bulkReviewed");
    const vars = { ids: ["a", "b"], reviewed: true };

    const context = await (
      options.onMutate as (input: typeof vars) => Promise<unknown>
    )(vars);

    const optimistic = client.getQueryData(viewKey) as ReturnType<
      typeof makeViewData
    >;
    expect(optimistic.transactions.map((tx) => tx.reviewed)).toEqual([
      true,
      true,
      false,
    ]);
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
    expect(rolledBack.transactions.map((tx) => tx.reviewed)).toEqual([
      false,
      true,
      false,
    ]);
    expect(
      (
        client.getQueryData(sessionKey) as {
          meta: { unreviewedTransactionCount: number };
        }
      ).meta.unreviewedTransactionCount,
    ).toBe(2);
  });

  it("removes rows optimistically across a multi-page cache and rolls back on failure", async () => {
    const { client, viewKey } = setup();
    const options = getBulkOptions("bulkDelete");
    const vars = { ids: ["a", "c"] };

    const context = await (
      options.onMutate as (input: typeof vars) => Promise<unknown>
    )(vars);

    const optimistic = client.getQueryData(viewKey) as ReturnType<
      typeof makeViewData
    >;
    expect(optimistic.transactions.map((tx) => tx.id)).toEqual(["b"]);
    expect(optimistic.pagination.total).toBe(128);
    expect(optimistic.pagination.totalPages).toBe(6);

    options.onError(new Error("Transaction not found"), vars, context);

    const rolledBack = client.getQueryData(viewKey) as ReturnType<
      typeof makeViewData
    >;
    expect(rolledBack.transactions.map((tx) => tx.id)).toEqual(["a", "b", "c"]);
    expect(rolledBack.pagination.total).toBe(130);
    expect(rolledBack.pagination.totalPages).toBe(6);
  });

  it("removes a reviewed row from the filtered queue immediately and rolls back on failure", async () => {
    const reviewSearch = viewSearchSchema.parse({
      review: "unreviewed",
      page: 1,
      pageSize: 25,
    });
    const { client, viewKey } = setup(reviewSearch);
    const options = getBulkOptions("toggleReviewed");
    const vars = { id: "a" };

    const context = await (
      options.onMutate as (input: typeof vars) => Promise<unknown>
    )(vars);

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
    const options = getBulkOptions("toggleReviewed");
    const vars = { id: "a" };

    await (options.onMutate as (input: typeof vars) => Promise<unknown>)(vars);

    const optimistic = client.getQueryData(viewKey) as ReturnType<
      typeof makeViewData
    >;
    expect(optimistic.transactions.map((tx) => [tx.id, tx.reviewed])).toEqual([
      ["a", true],
      ["b", true],
      ["c", false],
    ]);
  });

  it("optimistically patches bulk category assignment and rolls back on failure", async () => {
    const { client, viewKey } = setup();
    client.setQueryData(["categories"], {
      categories: [{ id: "cat-1", name: "Food" }],
    });
    const options = getBulkOptions("bulkCategory");
    const vars = { ids: ["a", "b"], categoryId: "cat-1" };

    const context = await (
      options.onMutate as (input: typeof vars) => Promise<unknown>
    )(vars);

    const optimistic = client.getQueryData(viewKey) as ReturnType<
      typeof makeViewData
    >;
    expect(optimistic.transactions.map((tx) => tx.categoryId)).toEqual([
      "cat-1",
      "cat-1",
      "old",
    ]);

    options.onError(new Error("Category not found"), vars, context);

    const rolledBack = client.getQueryData(viewKey) as ReturnType<
      typeof makeViewData
    >;
    expect(rolledBack.transactions.map((tx) => tx.categoryId)).toEqual([
      "old",
      "old",
      "old",
    ]);
  });
});
