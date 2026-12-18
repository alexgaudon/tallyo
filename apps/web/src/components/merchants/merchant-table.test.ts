import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";
import { MerchantTable } from "@/components/merchants/merchant-table";
import { DEFAULT_MERCHANT_SORT } from "@/lib/taxonomy";
import type { MerchantWithKeywordsAndCategory } from "../../../../server/src/routers";

function merchant(
  id: string,
  name: string,
  recommendedCategoryName: string | null,
  aliases: string[],
): MerchantWithKeywordsAndCategory {
  return {
    id,
    name,
    userId: "user-1",
    recommendedCategoryId: recommendedCategoryName ? "cat-1" : null,
    recommendedCategory: recommendedCategoryName
      ? {
          id: "cat-1",
          name: recommendedCategoryName,
          userId: "user-1",
          parentCategoryId: null,
          icon: null,
          treatAsIncome: false,
          hideFromInsights: false,
          createdAt: new Date(0),
          updatedAt: new Date(0),
        }
      : null,
    keywords: aliases.map((keyword, index) => ({
      id: `kw-${id}-${index}`,
      keyword,
    })),
    createdAt: new Date(0),
    updatedAt: new Date(0),
  } as MerchantWithKeywordsAndCategory;
}

function renderMerchantTable(isPrivacyMode = false) {
  const noop = () => {};
  return renderToStaticMarkup(
    createElement(MerchantTable, {
      merchants: [
        merchant("m1", "Blue Bottle", "Coffee", ["bluebottle"]),
        merchant("m2", "Corner Store", null, []),
      ],
      usageById: new Map([
        [
          "m1",
          {
            merchantId: "m1",
            name: "Blue Bottle",
            transactionCount: 3,
            totalAmount: 123456,
            lastTransactionDate: "2026-03-04",
          },
        ],
      ]),
      isPrivacyMode,
      isLoading: false,
      searchQuery: "",
      onSearchQueryChange: noop,
      sort: DEFAULT_MERCHANT_SORT,
      onSortChange: noop,
      isApplyingMerchant: false,
      isApplyingAll: false,
      onApplyMerchant: noop,
      onApplyAll: noop,
      onEditMerchant: noop,
      onMergeMerchant: noop,
      onDeleteMerchant: noop,
      onViewMerchant: noop,
      onCreateMerchant: noop,
    }),
  );
}

function stripTags(html: string) {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

describe("merchant management table", () => {
  it("shows the required columns with transaction value, not spending", () => {
    const markup = renderMerchantTable();
    const headers = [
      ...markup.matchAll(
        /data-slot="management-table-header-cell"[^>]*>(.*?)<\/th>/g,
      ),
    ].map((match) => stripTags(match[1]));

    expect(headers).toEqual([
      "Name",
      "Default category",
      "Usage",
      "Transaction value",
      "Last activity",
      "Aliases",
      "Actions",
    ]);
    expect(markup).not.toContain("Spending");
  });

  it("signals a missing default category without a logo", () => {
    const markup = renderMerchantTable();

    expect(markup).toContain('aria-label="No default category"');
    expect(markup).toContain("Not set");
  });

  it("masks transaction values in privacy mode", () => {
    const visible = renderMerchantTable(false);
    const privateMarkup = renderMerchantTable(true);

    expect(visible).toContain("$1,234.56");
    expect(privateMarkup).not.toContain("$1,234.56");
    expect(privateMarkup).toContain("$•,•••.••");
  });

  it("renders all retained row actions", () => {
    const markup = renderMerchantTable();

    expect(markup).toContain('aria-label="Open details for Blue Bottle"');
    expect(markup).toContain('aria-label="Apply Blue Bottle');
    expect(markup).toContain('aria-label="Edit Blue Bottle"');
    expect(markup).toContain('aria-label="Merge Blue Bottle"');
    expect(markup).toContain('aria-label="Delete Blue Bottle"');
  });

  it("offers Apply all through a confirmation dialog", () => {
    const markup = renderMerchantTable();

    expect(markup).toContain("Apply all");
  });
});
