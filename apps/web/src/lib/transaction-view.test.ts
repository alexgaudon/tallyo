import {
  defaultParseSearch,
  defaultStringifySearch,
} from "@tanstack/react-router";
import { describe, expect, it, vi } from "vite-plus/test";

vi.mock("@/utils/orpc", () => ({ orpc: {} }));

import {
  clearedViewSearch,
  countAdvancedViewFilters,
  DEFAULT_VIEW_SEARCH,
  getViewFilterChips,
  hasActiveViewFilters,
  type ViewSearch,
  updateViewSearch,
  viewSearchSchema,
  viewToFilter,
  viewToInput,
} from "@/lib/transaction-view";

const makeSearch = (partial: Record<string, unknown> = {}): ViewSearch =>
  viewSearchSchema.parse(partial);

describe("viewSearchSchema", () => {
  it("applies defaults for an empty object", () => {
    const parsed = viewSearchSchema.parse({});

    expect(parsed.review).toBe("all");
    expect(parsed.side).toBe("all");
    expect(parsed.sort).toBe("date");
    expect(parsed.page).toBe(1);
    expect(parsed.pageSize).toBe(50);
  });

  it("exposes the same defaults via DEFAULT_VIEW_SEARCH", () => {
    expect(DEFAULT_VIEW_SEARCH).toEqual({
      review: "all",
      side: "all",
      sort: "date",
      page: 1,
      pageSize: 50,
    });
  });

  it("coerces numeric strings into numbers", () => {
    const parsed = viewSearchSchema.parse({
      page: "3",
      pageSize: "25",
      min: "10.5",
      max: "-4",
    });

    expect(parsed.page).toBe(3);
    expect(parsed.pageSize).toBe(25);
    expect(parsed.min).toBe(10.5);
    expect(parsed.max).toBe(-4);
  });

  it("rejects a pageSize above 100", () => {
    expect(viewSearchSchema.safeParse({ pageSize: 101 }).success).toBe(false);
    expect(viewSearchSchema.safeParse({ pageSize: 100 }).success).toBe(true);
  });

  it("rejects a page below 1 or non-integer", () => {
    expect(viewSearchSchema.safeParse({ page: 0 }).success).toBe(false);
    expect(viewSearchSchema.safeParse({ page: -1 }).success).toBe(false);
    expect(viewSearchSchema.safeParse({ page: 1.5 }).success).toBe(false);
  });

  it("rejects invalid enum values", () => {
    expect(viewSearchSchema.safeParse({ review: "bogus" }).success).toBe(false);
    expect(viewSearchSchema.safeParse({ side: "bogus" }).success).toBe(false);
    expect(viewSearchSchema.safeParse({ sort: "bogus" }).success).toBe(false);
  });

  it("round-trips every old filter URL parameter", () => {
    const oldSearch =
      "?from=2024-01-01&to=2024-01-31&categories=%5B%22cat_1%22%2C%22cat_2%22%5D" +
      "&merchants=%5B%22mer_1%22%5D&q=coffee&review=unreviewed&noMerchant=true" +
      "&side=income&min=5.25&max=50&sort=amount&page=3&pageSize=25";

    const parsed = viewSearchSchema.parse(defaultParseSearch(oldSearch));
    expect(parsed).toEqual({
      from: "2024-01-01",
      to: "2024-01-31",
      categories: ["cat_1", "cat_2"],
      merchants: ["mer_1"],
      q: "coffee",
      review: "unreviewed",
      noMerchant: true,
      side: "income",
      min: 5.25,
      max: 50,
      sort: "amount",
      page: 3,
      pageSize: 25,
    });

    const serialized = defaultStringifySearch(parsed);
    expect(viewSearchSchema.parse(defaultParseSearch(serialized))).toEqual(
      parsed,
    );
  });
});

describe("viewToFilter", () => {
  it("defaults the scope to ledger", () => {
    expect(viewToFilter(makeSearch()).scope).toBe("ledger");
  });

  it("passes an explicit scope through", () => {
    expect(viewToFilter(makeSearch(), "insights").scope).toBe("insights");
  });

  it("produces no range unless both from and to are set", () => {
    expect(
      viewToFilter(makeSearch({ from: "2024-01-01" })).range,
    ).toBeUndefined();
    expect(
      viewToFilter(makeSearch({ to: "2024-12-31" })).range,
    ).toBeUndefined();
    expect(
      viewToFilter(makeSearch({ from: "2024-01-01", to: "2024-12-31" })).range,
    ).toEqual({ from: "2024-01-01", to: "2024-12-31" });
  });

  it("omits empty category and merchant arrays", () => {
    const filter = viewToFilter(makeSearch({ categories: [], merchants: [] }));

    expect(filter.categories).toBeUndefined();
    expect(filter.merchants).toBeUndefined();
  });

  it("passes non-empty category and merchant arrays through", () => {
    const filter = viewToFilter(
      makeSearch({ categories: ["cat_1"], merchants: ["mer_1", "mer_2"] }),
    );

    expect(filter.categories).toEqual(["cat_1"]);
    expect(filter.merchants).toEqual(["mer_1", "mer_2"]);
  });

  it("maps q to text and treats an empty q as undefined", () => {
    expect(viewToFilter(makeSearch({ q: "coffee" })).text).toBe("coffee");
    expect(viewToFilter(makeSearch({ q: "" })).text).toBeUndefined();
  });

  it("maps a selected transaction separately from free-text search", () => {
    const transactionId = "6e0a6eb4-9274-4f4e-8037-339e5b61017a";
    const filter = viewToFilter(makeSearch({ transactionId, q: "coffee" }));

    expect(filter.transactionId).toBe(transactionId);
    expect(filter.text).toBe("coffee");
    expect(
      getViewFilterChips(makeSearch({ transactionId })).map(
        (chip) => chip.label,
      ),
    ).toEqual(["Selected transaction"]);
  });

  it("maps a recurring rule filter and labels its chip with the rule name", () => {
    const search = makeSearch({ ruleId: "rule_1" });
    const filter = viewToFilter(search);

    expect(filter.ruleId).toBe("rule_1");
    expect(hasActiveViewFilters(search)).toBe(true);
    expect(
      getViewFilterChips(search, { rules: { rule_1: "Dad utilities" } }).map(
        (chip) => chip.label,
      ),
    ).toEqual(["Recurring rule: Dad utilities"]);
  });

  it("passes review and side through", () => {
    const filter = viewToFilter(
      makeSearch({ review: "unreviewed", side: "income" }),
    );

    expect(filter.reviewState).toBe("unreviewed");
    expect(filter.side).toBe("income");
  });

  it("passes noMerchant through as withoutMerchant", () => {
    expect(viewToFilter(makeSearch({ noMerchant: true })).withoutMerchant).toBe(
      true,
    );
    expect(
      viewToFilter(makeSearch({ noMerchant: false })).withoutMerchant,
    ).toBe(false);
  });

  it("omits amount when neither min nor max is set", () => {
    expect(viewToFilter(makeSearch()).amount).toBeUndefined();
  });

  it("converts min and max dollars to integer cents", () => {
    const filter = viewToFilter(makeSearch({ min: 12.34, max: 99.99 }));

    expect(filter.amount).toEqual({ min: 1234, max: 9999 });
  });

  it("rounds fractional dollar amounts to the nearest cent", () => {
    const filter = viewToFilter(makeSearch({ min: 12.345, max: 99.999 }));

    expect(filter.amount).toEqual({ min: 1235, max: 10000 });
  });

  it("keeps a defined min or max even when the other is absent", () => {
    expect(viewToFilter(makeSearch({ min: 5 })).amount).toEqual({
      min: 500,
      max: undefined,
    });
    expect(viewToFilter(makeSearch({ max: -5 })).amount).toEqual({
      min: undefined,
      max: -500,
    });
  });

  it("preserves a zero amount instead of dropping it", () => {
    expect(viewToFilter(makeSearch({ min: 0 })).amount).toEqual({
      min: 0,
      max: undefined,
    });
  });
});

describe("viewToInput", () => {
  it("includes the filter plus sort, page and pageSize", () => {
    const input = viewToInput(
      makeSearch({ q: "coffee", sort: "amount", page: 2, pageSize: 10 }),
    );

    expect(input).toEqual({
      scope: "ledger",
      range: undefined,
      categories: undefined,
      merchants: undefined,
      transactionId: undefined,
      text: "coffee",
      reviewState: "all",
      withoutMerchant: undefined,
      side: "all",
      amount: undefined,
      sort: "amount",
      page: 2,
      pageSize: 10,
    });
  });

  it("forwards the scope argument", () => {
    expect(viewToInput(makeSearch(), "insights").scope).toBe("insights");
  });
});

describe("hasActiveViewFilters", () => {
  const cases: Array<[string, Record<string, unknown>]> = [
    ["from", { from: "2024-01-01" }],
    ["to", { to: "2024-12-31" }],
    ["categories", { categories: ["cat_1"] }],
    ["merchants", { merchants: ["mer_1"] }],
    ["transactionId", { transactionId: "tx_1" }],
    ["q", { q: "coffee" }],
    ["noMerchant", { noMerchant: true }],
    ["side", { side: "expense" }],
    ["review", { review: "reviewed" }],
    ["min", { min: 0 }],
    ["max", { max: 0 }],
  ];

  it.each(cases)("is true when %s is set", (_label, partial) => {
    expect(hasActiveViewFilters(makeSearch(partial))).toBe(true);
  });

  it("is false for the default search", () => {
    expect(hasActiveViewFilters(DEFAULT_VIEW_SEARCH)).toBe(false);
  });

  it("ignores empty arrays and false flags", () => {
    expect(
      hasActiveViewFilters(
        makeSearch({ categories: [], merchants: [], noMerchant: false }),
      ),
    ).toBe(false);
  });
});

describe("countAdvancedViewFilters", () => {
  it("counts only the filters behind the advanced popover or sheet", () => {
    expect(
      countAdvancedViewFilters(
        makeSearch({
          from: "2024-01-01",
          to: "2024-01-31",
          q: "coffee",
          review: "unreviewed",
        }),
      ),
    ).toBe(0);

    expect(
      countAdvancedViewFilters(
        makeSearch({
          categories: ["cat_1", "cat_2"],
          merchants: ["mer_1"],
          side: "income",
          noMerchant: true,
          min: 5,
          max: 50,
        }),
      ),
    ).toBe(7);
  });
});

describe("updateViewSearch", () => {
  const cases: Array<[string, Partial<ViewSearch>]> = [
    ["search", { q: "coffee" }],
    ["start date", { from: "2024-01-01" }],
    ["end date", { to: "2024-01-31" }],
    ["review", { review: "unreviewed" }],
    ["categories", { categories: ["cat_1"] }],
    ["merchants", { merchants: ["mer_1"] }],
    ["side", { side: "expense" }],
    ["minimum amount", { min: 5 }],
    ["maximum amount", { max: 50 }],
    ["missing merchant", { noMerchant: true }],
    ["sort", { sort: "amount" }],
  ];

  it.each(cases)("resets pagination when changing %s", (_label, updates) => {
    const current = makeSearch({
      from: "2024-01-01",
      to: "2024-01-31",
      categories: ["cat_1"],
      merchants: ["mer_1"],
      q: "coffee",
      review: "unreviewed",
      noMerchant: true,
      side: "income",
      min: 5,
      max: 50,
      sort: "date",
      page: 4,
      pageSize: 25,
    });

    const next = updateViewSearch(current, updates);

    expect(next.page).toBe(1);
    expect(next.pageSize).toBe(25);
    expect(next).toMatchObject(updates);
    for (const key of Object.keys(current) as Array<keyof ViewSearch>) {
      if (key === "page" || key in updates) continue;
      expect(next[key]).toEqual(current[key]);
    }
  });
});

describe("getViewFilterChips", () => {
  const fullSearch = makeSearch({
    from: "2024-01-01",
    to: "2024-01-31",
    categories: ["cat_1", "cat_2"],
    merchants: ["mer_1"],
    q: "coffee",
    review: "unreviewed",
    noMerchant: true,
    side: "income",
    min: 5,
    max: 50,
  });

  it("describes every active filter, resolving entity names when known", () => {
    const chips = getViewFilterChips(fullSearch, {
      categories: { cat_1: "Food", cat_2: "Travel" },
      merchants: { mer_1: "Blue Bottle" },
    });

    expect(chips.map((chip) => chip.label)).toEqual([
      "Search: coffee",
      "From 2024-01-01",
      "To 2024-01-31",
      "To review",
      "Category: Food",
      "Category: Travel",
      "Merchant: Blue Bottle",
      "Side: Income",
      "Min: $5",
      "Max: $50",
      "No merchant",
    ]);

    for (const chip of chips) {
      expect(
        hasActiveViewFilters(updateViewSearch(fullSearch, chip.clear)),
      ).toBe(true);
      expect(updateViewSearch(fullSearch, chip.clear).page).toBe(1);
      expect(chip.key).toBeTruthy();
    }
  });

  it("falls back to ids and removes one multi-value entry at a time", () => {
    const chips = getViewFilterChips(fullSearch);
    const categoryChips = chips.filter((chip) =>
      chip.key.startsWith("category:"),
    );
    expect(categoryChips.map((chip) => chip.label)).toEqual([
      "Category: cat_1",
      "Category: cat_2",
    ]);

    const afterFirst = updateViewSearch(fullSearch, categoryChips[0]!.clear);
    expect(afterFirst.categories).toEqual(["cat_2"]);

    const afterLast = updateViewSearch(fullSearch, categoryChips[1]!.clear);
    expect(afterLast.categories).toEqual(["cat_1"]);
  });

  it("clears the last multi-value filter back to undefined", () => {
    const oneMerchant = makeSearch({ merchants: ["mer_1"] });
    const [chip] = getViewFilterChips(oneMerchant);

    expect(
      updateViewSearch(oneMerchant, chip!.clear).merchants,
    ).toBeUndefined();
  });

  it("returns no chips for the default view", () => {
    expect(getViewFilterChips(DEFAULT_VIEW_SEARCH)).toEqual([]);
  });
});

describe("clearedViewSearch", () => {
  it("clears every filter while preserving sort and pageSize", () => {
    const cleared = clearedViewSearch(
      makeSearch({
        from: "2024-01-01",
        to: "2024-12-31",
        categories: ["cat_1"],
        merchants: ["mer_1"],
        transactionId: "tx_1",
        q: "coffee",
        noMerchant: true,
        side: "income",
        review: "reviewed",
        min: 5,
        max: 50,
        sort: "amount",
        page: 7,
        pageSize: 25,
      }),
    );

    expect(cleared).toEqual({
      ...DEFAULT_VIEW_SEARCH,
      sort: "amount",
      pageSize: 25,
    });
  });

  it("resets pagination back to the default page", () => {
    expect(clearedViewSearch(makeSearch({ page: 9 })).page).toBe(1);
  });
});
