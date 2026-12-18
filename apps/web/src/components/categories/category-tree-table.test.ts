import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vite-plus/test";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, ...props }: { children?: unknown }) =>
    createElement("a", props as Record<string, unknown>, children as never),
}));

import { CategoryTreeTable } from "@/components/categories/category-tree-table";
import { getColorFromCategoryId } from "@/lib/chart-colors";

function category(
  id: string,
  name: string,
  parentCategoryId: string | null,
  overrides: Record<string, unknown> = {},
) {
  return {
    id,
    name,
    userId: "user-1",
    parentCategoryId,
    parentCategory: null,
    icon: null,
    treatAsIncome: false,
    hideFromInsights: false,
    createdAt: new Date(0),
    updatedAt: new Date(0),
    ...overrides,
  };
}

function renderCategoryTree(isPrivacyMode = false) {
  const noop = () => {};
  const categories = [
    category("food", "Food", null),
    category("groceries", "Groceries", "food", {
      parentCategory: { id: "food", name: "Food" },
      icon: "ShoppingCart",
    }),
    category("salary", "Salary", null, {
      treatAsIncome: true,
      hideFromInsights: true,
    }),
  ];
  return renderToStaticMarkup(
    createElement(CategoryTreeTable, {
      categories: categories as never,
      usageById: new Map([
        [
          "groceries",
          {
            transactionCount: 4,
            totalAmount: 98765,
            lastTransactionDate: "2026-04-02",
          },
        ],
      ]),
      isPrivacyMode,
      isLoading: false,
      searchQuery: "",
      onSearchQueryChange: noop,
      onEditCategory: noop,
      onDeleteCategory: noop,
      onCreateCategory: noop,
    }),
  );
}

function stripTags(html: string) {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

describe("category hierarchy table", () => {
  it("renders indented parent/group/child rows with accessible toggles", () => {
    const markup = renderCategoryTree();

    expect(markup).toContain('aria-label="Collapse Food"');
    expect(markup).toContain('aria-expanded="true"');
    expect(markup).toContain('aria-controls="category-row-groceries"');
    expect(markup).toContain('data-depth="1"');
    expect(markup).toContain("padding-inline-start:1.125rem");
    expect(markup).toContain("under Food");
  });

  it("shows direct usage, current settings, and deterministic chart swatch colors", () => {
    const markup = renderCategoryTree();
    const headers = [
      ...markup.matchAll(
        /data-slot="management-table-header-cell"[^>]*>(.*?)<\/th>/g,
      ),
    ].map((match) => stripTags(match[1]));

    expect(headers).toEqual([
      "Category",
      "Direct usage",
      "Transaction value",
      "Last activity",
      "Settings",
      "Actions",
    ]);
    expect(markup).toContain("Income");
    expect(markup).toContain("Expense");
    expect(markup).toContain("Hidden from insights");
    expect(markup).toContain("Visible in insights");
    expect(markup).toContain(
      `background-color:${getColorFromCategoryId("food")}`,
    );
    expect(markup).not.toContain("subtree");
  });

  it("masks transaction values and retains category actions", () => {
    const visible = renderCategoryTree(false);
    const privateMarkup = renderCategoryTree(true);

    expect(visible).toContain("$987.65");
    expect(privateMarkup).not.toContain("$987.65");
    expect(privateMarkup).toContain("$•••.••");
    expect(visible).toContain('aria-label="View transactions for Food"');
    expect(visible).toContain('aria-label="Edit Food"');
    expect(visible).toContain('aria-label="Delete Food"');
  });

  it("shows clear empty and no-match states", () => {
    const noop = () => {};
    const emptyMarkup = renderToStaticMarkup(
      createElement(CategoryTreeTable, {
        categories: [],
        usageById: new Map(),
        isPrivacyMode: false,
        isLoading: false,
        searchQuery: "",
        onSearchQueryChange: noop,
        onEditCategory: noop,
        onDeleteCategory: noop,
        onCreateCategory: noop,
      }),
    );
    expect(emptyMarkup).toContain("No categories yet");

    const noMatchMarkup = renderToStaticMarkup(
      createElement(CategoryTreeTable, {
        categories: [category("food", "Food", null)] as never,
        usageById: new Map(),
        isPrivacyMode: false,
        isLoading: false,
        searchQuery: "zzzz",
        onSearchQueryChange: noop,
        onEditCategory: noop,
        onDeleteCategory: noop,
        onCreateCategory: noop,
      }),
    );
    expect(noMatchMarkup).toContain("No categories match your search");
  });
});
