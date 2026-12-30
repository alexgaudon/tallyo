import { keepPreviousData } from "@tanstack/react-query";
import { z } from "zod";
import { orpc } from "@/utils/orpc";

/**
 * The URL shape of a transaction view. This is the single serializable
 * representation every ledger surface uses; it maps 1:1 onto the server's
 * `transactionViewSchema`.
 */
export const viewSearchSchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
  categories: z.array(z.string()).optional(),
  merchants: z.array(z.string()).optional(),
  ruleId: z.string().trim().min(1).optional(),
  transactionId: z.string().optional(),
  q: z.string().optional(),
  review: z.enum(["all", "reviewed", "unreviewed"]).default("all"),
  noMerchant: z.boolean().optional(),
  side: z.enum(["all", "income", "expense"]).default("all"),
  // Amounts are dollars in the URL; converted to integer cents below.
  min: z.coerce.number().optional(),
  max: z.coerce.number().optional(),
  sort: z.enum(["date", "amount"]).default("date"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

export type ViewSearch = z.infer<typeof viewSearchSchema>;

export type ViewScope = "ledger" | "insights";

export const DEFAULT_VIEW_SEARCH: ViewSearch = viewSearchSchema.parse({});

const dollarsToCents = (value: number | undefined) =>
  value === undefined ? undefined : Math.round(value * 100);

/** The filter half of a view (everything except pagination and ordering). */
export function viewToFilter(search: ViewSearch, scope: ViewScope = "ledger") {
  const amount =
    search.min !== undefined || search.max !== undefined
      ? {
          min: dollarsToCents(search.min),
          max: dollarsToCents(search.max),
        }
      : undefined;

  return {
    scope,
    range:
      search.from && search.to
        ? { from: search.from, to: search.to }
        : undefined,
    categories: search.categories?.length ? search.categories : undefined,
    merchants: search.merchants?.length ? search.merchants : undefined,
    ruleId: search.ruleId || undefined,
    transactionId: search.transactionId || undefined,
    text: search.q || undefined,
    reviewState: search.review,
    withoutMerchant: search.noMerchant,
    side: search.side,
    amount,
  };
}

/** The full paginated input for `transactions.getView`. */
export function viewToInput(search: ViewSearch, scope: ViewScope = "ledger") {
  return {
    ...viewToFilter(search, scope),
    sort: search.sort,
    page: search.page,
    pageSize: search.pageSize,
  };
}

/** Loader/query options for the paginated ledger. */
export function viewQueryOptions(
  search: ViewSearch,
  scope: ViewScope = "ledger",
) {
  return orpc.transactions.getView.queryOptions({
    input: viewToInput(search, scope),
    // Share the route loader's result with the observer that mounts after it.
    staleTime: 2_000,
    placeholderData: keepPreviousData,
  });
}

/** Aggregate summary over the whole filtered set (not just the page). */
export function viewSummaryQueryOptions(
  search: ViewSearch,
  scope: ViewScope = "ledger",
) {
  return orpc.transactions.getViewSummary.queryOptions({
    input: viewToFilter(search, scope),
    staleTime: 2_000,
    placeholderData: keepPreviousData,
  });
}

export function hasActiveViewFilters(search: ViewSearch): boolean {
  return Boolean(
    search.from ||
    search.to ||
    search.categories?.length ||
    search.merchants?.length ||
    search.ruleId ||
    search.transactionId ||
    search.q ||
    search.noMerchant ||
    search.side !== "all" ||
    search.review !== "all" ||
    search.min !== undefined ||
    search.max !== undefined,
  );
}

/** Filters that live behind the advanced popover or mobile sheet. */
export function countAdvancedViewFilters(search: ViewSearch): number {
  return (
    (search.categories?.length ?? 0) +
    (search.merchants?.length ?? 0) +
    (search.side !== "all" ? 1 : 0) +
    (search.noMerchant ? 1 : 0) +
    (search.min !== undefined ? 1 : 0) +
    (search.max !== undefined ? 1 : 0)
  );
}

/**
 * Applies a filter or sort edit and resets pagination. Every control goes
 * through this so changing any part of the view can never strand the reader
 * on a page that no longer exists.
 */
export function updateViewSearch(
  search: ViewSearch,
  updates: Partial<ViewSearch>,
): ViewSearch {
  return { ...search, ...updates, page: 1 };
}

export interface ViewFilterChipDescriptor {
  /** Stable React key; includes the value for multi-value filters. */
  key: string;
  label: string;
  /** Patch passed to `updateViewSearch` to remove just this filter. */
  clear: Partial<ViewSearch>;
}

export interface ViewFilterNames {
  categories?: Record<string, string | undefined>;
  merchants?: Record<string, string | undefined>;
  rules?: Record<string, string | undefined>;
}

function amountLabel(prefix: string, value: number) {
  return `${prefix}: $${value}`;
}

/**
 * Describes every active filter as a removable chip. Keeping this pure makes it
 * easy to guarantee no URL-supported filter is hidden from the summary row.
 */
export function getViewFilterChips(
  search: ViewSearch,
  names: ViewFilterNames = {},
): ViewFilterChipDescriptor[] {
  const chips: ViewFilterChipDescriptor[] = [];

  if (search.ruleId) {
    chips.push({
      key: "ruleId",
      label: `Recurring rule: ${names.rules?.[search.ruleId] ?? "matches"}`,
      clear: { ruleId: undefined },
    });
  }
  if (search.transactionId) {
    chips.push({
      key: "transactionId",
      label: "Selected transaction",
      clear: { transactionId: undefined },
    });
  }
  if (search.q) {
    chips.push({
      key: "q",
      label: `Search: ${search.q}`,
      clear: { q: undefined },
    });
  }
  if (search.from) {
    chips.push({
      key: "from",
      label: `From ${search.from}`,
      clear: { from: undefined },
    });
  }
  if (search.to) {
    chips.push({
      key: "to",
      label: `To ${search.to}`,
      clear: { to: undefined },
    });
  }
  if (search.review !== "all") {
    chips.push({
      key: "review",
      label: search.review === "unreviewed" ? "To review" : "Reviewed",
      clear: { review: "all" },
    });
  }
  (search.categories ?? []).forEach((id, index) => {
    const remaining = (search.categories ?? []).filter(
      (_, itemIndex) => itemIndex !== index,
    );
    chips.push({
      key: `category:${id}:${index}`,
      label: `Category: ${names.categories?.[id] ?? id}`,
      clear: { categories: remaining.length ? remaining : undefined },
    });
  });
  (search.merchants ?? []).forEach((id, index) => {
    const remaining = (search.merchants ?? []).filter(
      (_, itemIndex) => itemIndex !== index,
    );
    chips.push({
      key: `merchant:${id}:${index}`,
      label: `Merchant: ${names.merchants?.[id] ?? id}`,
      clear: { merchants: remaining.length ? remaining : undefined },
    });
  });
  if (search.side !== "all") {
    chips.push({
      key: "side",
      label: `Side: ${search.side === "income" ? "Income" : "Expense"}`,
      clear: { side: "all" },
    });
  }
  if (search.min !== undefined) {
    chips.push({
      key: "min",
      label: amountLabel("Min", search.min),
      clear: { min: undefined },
    });
  }
  if (search.max !== undefined) {
    chips.push({
      key: "max",
      label: amountLabel("Max", search.max),
      clear: { max: undefined },
    });
  }
  if (search.noMerchant) {
    chips.push({
      key: "noMerchant",
      label: "No merchant",
      clear: { noMerchant: undefined },
    });
  }

  return chips;
}

/** Removes every filter while preserving pagination and ordering. */
export function clearedViewSearch(search: ViewSearch): ViewSearch {
  return {
    ...DEFAULT_VIEW_SEARCH,
    sort: search.sort,
    pageSize: search.pageSize,
  };
}
