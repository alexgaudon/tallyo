import type { MerchantWithKeywordsAndCategory } from "../../../server/src/routers";

export type MerchantSortKey =
  | "name"
  | "defaultCategory"
  | "usage"
  | "transactionValue"
  | "lastActivity"
  | "aliasCount";

export type SortDirection = "asc" | "desc";

export interface MerchantSort {
  key: MerchantSortKey;
  direction: SortDirection;
}

export interface MerchantUsageLike {
  transactionCount: number;
  totalAmount: number;
  lastTransactionDate: string | null;
}

export const DEFAULT_MERCHANT_SORT: MerchantSort = {
  key: "name",
  direction: "asc",
};

export function defaultDirectionForMerchantSort(
  key: MerchantSortKey,
): SortDirection {
  return key === "name" || key === "defaultCategory" ? "asc" : "desc";
}

/** Header clicks toggle the active column and pick a sensible first direction. */
export function nextMerchantSort(
  current: MerchantSort,
  key: MerchantSortKey,
): MerchantSort {
  if (current.key === key) {
    return {
      key,
      direction: current.direction === "asc" ? "desc" : "asc",
    };
  }
  return { key, direction: defaultDirectionForMerchantSort(key) };
}

/** Search stored merchant names, aliases (keywords), and default category. */
export function filterMerchants(
  merchants: MerchantWithKeywordsAndCategory[],
  searchQuery: string,
): MerchantWithKeywordsAndCategory[] {
  const query = searchQuery.toLowerCase().trim();
  if (!query) return merchants;

  return merchants.filter((merchant) => {
    if (merchant.name.toLowerCase().includes(query)) return true;
    if (
      merchant.keywords?.some((keyword) =>
        keyword.keyword.toLowerCase().includes(query),
      )
    ) {
      return true;
    }
    if (merchant.recommendedCategory?.name.toLowerCase().includes(query)) {
      return true;
    }
    return false;
  });
}

function parseActivityDate(value: string | null | undefined): number | null {
  if (!value) return null;
  const timestamp = Date.parse(value);
  return Number.isNaN(timestamp) ? null : timestamp;
}

/**
 * Sort loaded merchants with raw values so display formatting never changes
 * order. Missing/default-less values and missing activity dates always sort
 * last, in either direction; equal values fall back to name then id.
 */
export function sortMerchants(
  merchants: MerchantWithKeywordsAndCategory[],
  usageById: Map<string, MerchantUsageLike>,
  sort: MerchantSort,
): MerchantWithKeywordsAndCategory[] {
  const direction = sort.direction === "asc" ? 1 : -1;

  const compareText = (
    a: string | null | undefined,
    b: string | null | undefined,
  ) => {
    if (!a && !b) return 0;
    if (!a) return 1;
    if (!b) return -1;
    return a.localeCompare(b) * direction;
  };

  const compareNumber = (a: number, b: number) => (a - b) * direction;

  const compareNullableNumber = (a: number | null, b: number | null) => {
    if (a === null && b === null) return 0;
    if (a === null) return 1;
    if (b === null) return -1;
    return compareNumber(a, b);
  };

  return [...merchants].sort((a, b) => {
    const aUsage = usageById.get(a.id);
    const bUsage = usageById.get(b.id);
    let result = 0;

    switch (sort.key) {
      case "name":
        result = compareText(a.name, b.name);
        break;
      case "defaultCategory":
        result = compareText(
          a.recommendedCategory?.name,
          b.recommendedCategory?.name,
        );
        break;
      case "usage":
        result = compareNumber(
          aUsage?.transactionCount ?? 0,
          bUsage?.transactionCount ?? 0,
        );
        break;
      case "transactionValue":
        result = compareNumber(
          aUsage?.totalAmount ?? 0,
          bUsage?.totalAmount ?? 0,
        );
        break;
      case "lastActivity":
        result = compareNullableNumber(
          parseActivityDate(aUsage?.lastTransactionDate),
          parseActivityDate(bUsage?.lastTransactionDate),
        );
        break;
      case "aliasCount":
        result = compareNumber(
          a.keywords?.length ?? 0,
          b.keywords?.length ?? 0,
        );
        break;
    }

    if (result !== 0) return result;
    const byName = a.name.localeCompare(b.name);
    if (byName !== 0) return byName;
    return a.id.localeCompare(b.id);
  });
}

export type { MerchantWithKeywordsAndCategory };

export interface MerchantMatchTerm {
  term: string;
  source: "name" | "alias";
  /** Mirrors the server: under 4 chars require exact details, 4+ use substring. */
  mode: "exact" | "contains";
}

/**
 * Mirrors `applyMerchantToUnreviewed`/`buildMatchCondition` in the server
 * router so the detail drawer describes the real terms instead of inferring
 * anything from usage totals.
 */
export function getMerchantMatchTerms(
  merchant: Pick<MerchantWithKeywordsAndCategory, "name" | "keywords">,
): MerchantMatchTerm[] {
  const items: Array<{ value: string; source: "name" | "alias" }> = [
    { value: merchant.name, source: "name" },
    ...(merchant.keywords ?? []).map((keyword) => ({
      value: keyword.keyword,
      source: "alias" as const,
    })),
  ];

  return items
    .map(({ value, source }) => ({ value: value.trim(), source }))
    .filter(({ value }) => value.length > 0)
    .map(({ value, source }) => ({
      term: value,
      source,
      mode: value.length < 4 ? ("exact" as const) : ("contains" as const),
    }));
}

export function applyAllConfirmationCopy(options: {
  merchantCount: number;
  visibleCount: number;
  hasSearch: boolean;
}) {
  const merchantLabel = `${options.merchantCount} merchant${
    options.merchantCount === 1 ? "" : "s"
  }`;
  const scope = options.hasSearch
    ? `all ${merchantLabel} in your account, including merchants hidden by the current search (${options.visibleCount} shown)`
    : `all ${merchantLabel} in your account, not only the current sort or visible list`;

  return {
    title: "Apply all merchants account-wide?",
    description: `This applies ${scope}, to matching unreviewed transactions across the entire account. It runs the server matcher in specificity order and can update transactions outside this list. No affected-transaction count is previewed here; after it finishes, the server reports how many unreviewed transactions were updated.`,
  };
}
