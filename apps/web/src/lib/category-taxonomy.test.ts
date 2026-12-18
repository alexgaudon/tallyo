import { describe, expect, it } from "vite-plus/test";
import {
  buildCategoryTree,
  filterCategoryTree,
  flattenCategoryTree,
  getCategoryDescendantIds,
  getCategoryPathText,
  getEditableParentOptions,
} from "@/lib/taxonomy";

interface TestCategory {
  id: string;
  name: string;
  icon?: string | null;
  parentCategoryId: string | null;
  parentCategory?: { id: string; name: string } | null;
}

const categories: TestCategory[] = [
  { id: "food", name: "Food", parentCategoryId: null },
  { id: "groceries", name: "Groceries", parentCategoryId: "food" },
  { id: "produce", name: "Produce", parentCategoryId: "groceries" },
  { id: "dining", name: "Dining", parentCategoryId: "food" },
  { id: "bills", name: "Bills", parentCategoryId: null },
  { id: "rent", name: "Rent", icon: "Home", parentCategoryId: "bills" },
];

describe("category hierarchy tree", () => {
  it("builds sorted multi-level nodes with indentation depths", () => {
    const tree = buildCategoryTree(categories);

    expect(tree.map((node) => node.category.id)).toEqual(["bills", "food"]);
    expect(tree[1].depth).toBe(0);
    expect(tree[1].children.map((node) => node.category.id)).toEqual([
      "dining",
      "groceries",
    ]);
    expect(tree[1].children[1].depth).toBe(1);
    expect(tree[1].children[1].children[0].category.id).toBe("produce");
    expect(tree[1].children[1].children[0].depth).toBe(2);
  });

  it("handles missing parents and cycles without dropping categories", () => {
    const malformed: TestCategory[] = [
      { id: "orphan", name: "Orphan", parentCategoryId: "missing" },
      { id: "a", name: "A", parentCategoryId: "b" },
      { id: "b", name: "B", parentCategoryId: "a" },
    ];
    const tree = buildCategoryTree(malformed);
    const ids: string[] = [];
    const visit = (
      nodes: ReturnType<typeof buildCategoryTree<TestCategory>>,
    ) => {
      for (const node of nodes) {
        ids.push(node.category.id);
        visit(node.children);
      }
    };
    visit(tree);

    expect(ids.sort()).toEqual(["a", "b", "orphan"]);
  });

  it("reveals ancestors when a child matches and keeps a matched parent's subtree", () => {
    const tree = buildCategoryTree(categories);
    const childMatch = filterCategoryTree(tree, "produce");

    expect([...childMatch.matchedIds]).toEqual(["produce"]);
    expect([...childMatch.visibleIds].sort()).toEqual([
      "food",
      "groceries",
      "produce",
    ]);
    expect(childMatch.tree[0].category.id).toBe("food");
    expect(childMatch.tree[0].children[0].category.id).toBe("groceries");

    const parentMatch = filterCategoryTree(tree, "food");
    expect([...parentMatch.matchedIds]).toEqual(["food"]);
    expect([...parentMatch.visibleIds].sort()).toEqual([
      "dining",
      "food",
      "groceries",
      "produce",
    ]);
  });

  it("matches category icons and returns an empty tree when nothing matches", () => {
    const tree = buildCategoryTree(categories);
    expect(filterCategoryTree(tree, "home").matchedIds.has("rent")).toBe(true);
    const none = filterCategoryTree(tree, "zzzz");
    expect(none.tree).toEqual([]);
    expect(none.matchedIds.size).toBe(0);
  });

  it("flattens visible rows and hides children of collapsed nodes", () => {
    const tree = buildCategoryTree(categories);
    const collapsed = new Set(["food"]);
    const rows = flattenCategoryTree(tree, collapsed);

    expect(rows.map((row) => row.category.id)).toEqual([
      "bills",
      "rent",
      "food",
    ]);
    expect(rows.find((row) => row.category.id === "food")).toMatchObject({
      depth: 0,
      hasChildren: true,
      expanded: false,
      childCategoryIds: ["dining", "groceries"],
    });
  });

  it("keeps the direct parent path away from editing invalid ancestry", () => {
    expect([...getCategoryDescendantIds(categories, "food")].sort()).toEqual([
      "dining",
      "groceries",
      "produce",
    ]);
    expect(getCategoryPathText(categories, categories[2])).toBe(
      "Food / Groceries / Produce",
    );

    const options = getEditableParentOptions(categories, "food");
    expect(options.map((option) => option.id)).toEqual(["bills", "rent"]);

    const childOptions = getEditableParentOptions(categories, "groceries");
    expect(childOptions.some((option) => option.id === "produce")).toBe(false);
    expect(childOptions.some((option) => option.id === "groceries")).toBe(
      false,
    );
    expect(childOptions.some((option) => option.id === "food")).toBe(true);
  });
});
