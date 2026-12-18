import { describe, expect, it } from "vite-plus/test";
import {
  applyAllConfirmationCopy,
  DEFAULT_MERCHANT_SORT,
  filterMerchants,
  getMerchantMatchTerms,
  type MerchantUsageLike,
  nextMerchantSort,
  sortMerchants,
} from "@/lib/taxonomy";
import type { MerchantWithKeywordsAndCategory } from "../../../server/src/routers";

function merchant(
  id: string,
  name: string,
  options: {
    aliases?: string[];
    recommendedCategory?: { name: string } | null;
  } = {},
): MerchantWithKeywordsAndCategory {
  return {
    id,
    name,
    userId: "user-1",
    recommendedCategoryId: options.recommendedCategory ? "cat-1" : null,
    recommendedCategory: options.recommendedCategory
      ? {
          id: "cat-1",
          name: options.recommendedCategory.name,
          userId: "user-1",
          parentCategoryId: null,
          icon: null,
          treatAsIncome: false,
          hideFromInsights: false,
          createdAt: new Date(0),
          updatedAt: new Date(0),
        }
      : null,
    keywords: (options.aliases ?? []).map((keyword, index) => ({
      id: `kw-${id}-${index}`,
      keyword,
    })),
    createdAt: new Date(0),
    updatedAt: new Date(0),
  } as MerchantWithKeywordsAndCategory;
}

function usageMap(
  rows: Record<string, MerchantUsageLike>,
): Map<string, MerchantUsageLike> {
  return new Map(Object.entries(rows));
}

describe("merchant taxonomy search", () => {
  const merchants = [
    merchant("m1", "Blue Bottle", {
      aliases: ["bluebottle"],
      recommendedCategory: { name: "Coffee" },
    }),
    merchant("m2", "Netflix", {
      aliases: ["NFLX"],
      recommendedCategory: { name: "Streaming" },
    }),
    merchant("m3", "Corner Store", {
      aliases: ["bodega"],
      recommendedCategory: null,
    }),
  ];

  it("matches stored aliases case-insensitively", () => {
    expect(filterMerchants(merchants, "nflx").map((m) => m.id)).toEqual(["m2"]);
    expect(filterMerchants(merchants, "BODEGA").map((m) => m.id)).toEqual([
      "m3",
    ]);
  });

  it("matches merchant names and recommended categories", () => {
    expect(filterMerchants(merchants, "blue bottle").map((m) => m.id)).toEqual([
      "m1",
    ]);
    expect(filterMerchants(merchants, "stream").map((m) => m.id)).toEqual([
      "m2",
    ]);
  });

  it("returns the loaded list unchanged for blank searches", () => {
    expect(filterMerchants(merchants, "   ")).toBe(merchants);
  });
});

describe("merchant taxonomy sorting", () => {
  const merchants = [
    merchant("m1", "Alpha", {
      aliases: ["a", "aa"],
      recommendedCategory: { name: "Groceries" },
    }),
    merchant("m2", "Bravo", {
      aliases: [],
      recommendedCategory: null,
    }),
    merchant("m3", "Charlie", {
      aliases: ["c"],
      recommendedCategory: { name: "Dining" },
    }),
  ];
  const usage = usageMap({
    m1: {
      transactionCount: 2,
      totalAmount: 100,
      lastTransactionDate: "2026-01-02",
    },
    m2: {
      transactionCount: 10,
      totalAmount: 50,
      lastTransactionDate: null,
    },
    m3: {
      transactionCount: 1,
      totalAmount: 500,
      lastTransactionDate: "2026-03-04",
    },
  });

  it("toggles direction when the active column is clicked again", () => {
    expect(nextMerchantSort(DEFAULT_MERCHANT_SORT, "name")).toEqual({
      key: "name",
      direction: "desc",
    });
    expect(
      nextMerchantSort({ key: "name", direction: "desc" }, "name"),
    ).toEqual({ key: "name", direction: "asc" });
    expect(nextMerchantSort(DEFAULT_MERCHANT_SORT, "usage")).toEqual({
      key: "usage",
      direction: "desc",
    });
  });

  it("uses raw transaction values and counts rather than formatted strings", () => {
    expect(
      sortMerchants(merchants, usage, {
        key: "usage",
        direction: "desc",
      }).map((m) => m.id),
    ).toEqual(["m2", "m1", "m3"]);
    expect(
      sortMerchants(merchants, usage, {
        key: "transactionValue",
        direction: "desc",
      }).map((m) => m.id),
    ).toEqual(["m3", "m1", "m2"]);
  });

  it("keeps missing last activity last in both directions", () => {
    expect(
      sortMerchants(merchants, usage, {
        key: "lastActivity",
        direction: "desc",
      }).map((m) => m.id),
    ).toEqual(["m3", "m1", "m2"]);
    expect(
      sortMerchants(merchants, usage, {
        key: "lastActivity",
        direction: "asc",
      }).map((m) => m.id),
    ).toEqual(["m1", "m3", "m2"]);
  });

  it("keeps merchants without a default category last in both directions", () => {
    expect(
      sortMerchants(merchants, usage, {
        key: "defaultCategory",
        direction: "asc",
      }).map((m) => m.id),
    ).toEqual(["m3", "m1", "m2"]);
    expect(
      sortMerchants(merchants, usage, {
        key: "defaultCategory",
        direction: "desc",
      }).map((m) => m.id),
    ).toEqual(["m1", "m3", "m2"]);
  });

  it("sorts aliases by count and does not mutate the input", () => {
    const original = [...merchants];
    expect(
      sortMerchants(merchants, usage, {
        key: "aliasCount",
        direction: "desc",
      }).map((m) => m.id),
    ).toEqual(["m1", "m3", "m2"]);
    expect(merchants).toEqual(original);
  });
});

describe("merchant matching setup copy", () => {
  it("mirrors the server exact-under-4 / substring matching modes", () => {
    const terms = getMerchantMatchTerms(
      merchant("m1", "KFC", { aliases: ["kfc order", "  ", "a"] }),
    );

    expect(terms).toEqual([
      { term: "KFC", source: "name", mode: "exact" },
      { term: "kfc order", source: "alias", mode: "contains" },
      { term: "a", source: "alias", mode: "exact" },
    ]);
  });

  it("uses account-wide scope copy with hidden merchants and no affected preview", () => {
    const copy = applyAllConfirmationCopy({
      merchantCount: 4,
      visibleCount: 1,
      hasSearch: true,
    });

    expect(copy.title).toContain("account-wide");
    expect(copy.description).toContain("4 merchants in your account");
    expect(copy.description).toContain("hidden by the current search");
    expect(copy.description).toContain(
      "No affected-transaction count is previewed",
    );
    expect(copy.description).not.toMatch(/will update \d+/);
  });
});
