import { describe, expect, it } from "vite-plus/test";
import { getCategoryParentError } from "@/lib/category-hierarchy";

const rows = [
  { id: "root", parentCategoryId: null },
  { id: "group", parentCategoryId: "root" },
  { id: "child", parentCategoryId: "group" },
  { id: "sibling", parentCategoryId: "root" },
];

describe("getCategoryParentError", () => {
  it("allows clearing, keeping, and valid reparenting", () => {
    expect(
      getCategoryParentError({
        categoryId: "child",
        parentCategoryId: null,
        categories: rows,
      }),
    ).toBeNull();
    expect(
      getCategoryParentError({
        categoryId: "child",
        parentCategoryId: "root",
        categories: rows,
      }),
    ).toBeNull();
    expect(
      getCategoryParentError({
        categoryId: "child",
        parentCategoryId: "sibling",
        categories: rows,
      }),
    ).toBeNull();
  });

  it("rejects a category as its own parent", () => {
    expect(
      getCategoryParentError({
        categoryId: "group",
        parentCategoryId: "group",
        categories: rows,
      }),
    ).toBe("Category cannot be its own parent");
  });

  it("rejects direct and deeper descendant ancestry", () => {
    expect(
      getCategoryParentError({
        categoryId: "root",
        parentCategoryId: "group",
        categories: rows,
      }),
    ).toBe("Category cannot be moved under its own descendant");
    expect(
      getCategoryParentError({
        categoryId: "root",
        parentCategoryId: "child",
        categories: rows,
      }),
    ).toBe("Category cannot be moved under its own descendant");
  });

  it("rejects missing or other-user parents", () => {
    expect(
      getCategoryParentError({
        categoryId: "child",
        parentCategoryId: "missing",
        categories: rows,
      }),
    ).toBe("Parent category not found");
  });

  it("rejects paths that already contain a cycle", () => {
    const cyclic = [
      { id: "a", parentCategoryId: "b" },
      { id: "b", parentCategoryId: "a" },
      { id: "new", parentCategoryId: null },
    ];
    expect(
      getCategoryParentError({
        categoryId: "new",
        parentCategoryId: "a",
        categories: cyclic,
      }),
    ).toBe("Category hierarchy cannot contain a cycle");
  });
});
