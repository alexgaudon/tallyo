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

export interface CategoryTreeItem {
  id: string;
  name: string;
  icon?: string | null;
  parentCategoryId?: string | null;
  parentCategory?: { id: string; name: string } | null;
  treatAsIncome?: boolean;
  hideFromInsights?: boolean;
}

export interface CategoryUsageLike {
  transactionCount: number;
  totalAmount: number;
  lastTransactionDate: string | null;
}

export interface CategoryTreeNode<
  T extends CategoryTreeItem = CategoryTreeItem,
> {
  category: T;
  depth: number;
  children: CategoryTreeNode<T>[];
}

function getCategoryParentId(category: CategoryTreeItem): string | null {
  if (category.parentCategoryId !== undefined) {
    return category.parentCategoryId ?? null;
  }
  return category.parentCategory?.id ?? null;
}

function sortCategoriesByName<T extends CategoryTreeItem>(a: T, b: T) {
  return a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
}

/**
 * Builds a stable alphabetical hierarchy from the flat category list. Missing
 * parents become roots, and malformed cycles are still emitted once as roots
 * instead of disappearing or recursing forever.
 */
export function buildCategoryTree<T extends CategoryTreeItem>(
  categories: T[],
): CategoryTreeNode<T>[] {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const childrenByParent = new Map<string, T[]>();
  const roots: T[] = [];

  for (const category of categories) {
    const parentId = getCategoryParentId(category);
    if (parentId && parentId !== category.id && byId.has(parentId)) {
      const children = childrenByParent.get(parentId) ?? [];
      children.push(category);
      childrenByParent.set(parentId, children);
    } else {
      roots.push(category);
    }
  }

  for (const children of childrenByParent.values()) {
    children.sort(sortCategoriesByName);
  }
  roots.sort(sortCategoriesByName);

  const visited = new Set<string>();
  const visit = (
    category: T,
    depth: number,
    path: Set<string>,
  ): CategoryTreeNode<T> | null => {
    if (path.has(category.id) || visited.has(category.id)) return null;
    path.add(category.id);
    visited.add(category.id);
    const children = (childrenByParent.get(category.id) ?? [])
      .map((child) => visit(child, depth + 1, path))
      .filter((child): child is CategoryTreeNode<T> => child !== null);
    path.delete(category.id);
    return { category, depth, children };
  };

  const tree: CategoryTreeNode<T>[] = [];
  for (const root of roots) {
    const node = visit(root, 0, new Set());
    if (node) tree.push(node);
  }

  const remaining = categories
    .filter((category) => !visited.has(category.id))
    .sort(sortCategoriesByName);
  for (const category of remaining) {
    if (visited.has(category.id)) continue;
    const node = visit(category, 0, new Set());
    if (node) tree.push(node);
  }

  return tree.sort((a, b) => sortCategoriesByName(a.category, b.category));
}

function categoryMatchesQuery(category: CategoryTreeItem, query: string) {
  if (category.name.toLowerCase().includes(query)) return true;
  if (category.icon?.toLowerCase().includes(query)) return true;
  return false;
}

export interface FilteredCategoryTree<T extends CategoryTreeItem> {
  tree: CategoryTreeNode<T>[];
  matchedIds: Set<string>;
  visibleIds: Set<string>;
}

/**
 * Filters the hierarchy by category name/icon while keeping matched ancestors
 * (and descendants of a matched node) so the result is still a readable tree.
 */
export function filterCategoryTree<T extends CategoryTreeItem>(
  tree: CategoryTreeNode<T>[],
  searchQuery: string,
): FilteredCategoryTree<T> {
  const query = searchQuery.toLowerCase().trim();
  const allIds = new Set<string>();
  const nodeById = new Map<string, CategoryTreeNode<T>>();
  const parentById = new Map<string, string | null>();

  const index = (node: CategoryTreeNode<T>, parentId: string | null) => {
    allIds.add(node.category.id);
    nodeById.set(node.category.id, node);
    parentById.set(node.category.id, parentId);
    for (const child of node.children) {
      index(child, node.category.id);
    }
  };
  for (const node of tree) index(node, null);

  if (!query) {
    return {
      tree,
      matchedIds: allIds,
      visibleIds: new Set(allIds),
    };
  }

  const matchedIds = new Set<string>();
  for (const node of nodeById.values()) {
    if (categoryMatchesQuery(node.category, query)) {
      matchedIds.add(node.category.id);
    }
  }

  if (matchedIds.size === 0) {
    return { tree: [], matchedIds, visibleIds: new Set() };
  }

  const visibleIds = new Set<string>();
  const addSubtree = (node: CategoryTreeNode<T>) => {
    visibleIds.add(node.category.id);
    for (const child of node.children) addSubtree(child);
  };

  for (const id of matchedIds) {
    const node = nodeById.get(id);
    if (node) addSubtree(node);
    let parentId = parentById.get(id) ?? null;
    while (parentId) {
      visibleIds.add(parentId);
      parentId = parentById.get(parentId) ?? null;
    }
  }

  const filterNode = (
    node: CategoryTreeNode<T>,
  ): CategoryTreeNode<T> | null => {
    if (!visibleIds.has(node.category.id)) return null;
    const children = node.children
      .map(filterNode)
      .filter((child): child is CategoryTreeNode<T> => child !== null);
    return { ...node, children };
  };

  return {
    tree: tree
      .map(filterNode)
      .filter((node): node is CategoryTreeNode<T> => node !== null),
    matchedIds,
    visibleIds,
  };
}

export interface FlatCategoryRow<
  T extends CategoryTreeItem = CategoryTreeItem,
> {
  category: T;
  depth: number;
  hasChildren: boolean;
  expanded: boolean;
  childCategoryIds: string[];
}

/** Flattens the visible tree rows, omitting children of collapsed nodes. */
export function flattenCategoryTree<T extends CategoryTreeItem>(
  tree: CategoryTreeNode<T>[],
  collapsedIds: ReadonlySet<string>,
): FlatCategoryRow<T>[] {
  const rows: FlatCategoryRow<T>[] = [];

  const visit = (node: CategoryTreeNode<T>) => {
    const hasChildren = node.children.length > 0;
    const expanded = hasChildren && !collapsedIds.has(node.category.id);
    rows.push({
      category: node.category,
      depth: node.depth,
      hasChildren,
      expanded,
      childCategoryIds: node.children.map((child) => child.category.id),
    });
    if (expanded) {
      for (const child of node.children) visit(child);
    }
  };

  for (const node of tree) visit(node);
  return rows;
}

/** All descendants of a category, excluding the category itself. */
export function getCategoryDescendantIds<T extends CategoryTreeItem>(
  categories: T[],
  categoryId: string,
): Set<string> {
  const childrenByParent = new Map<string, string[]>();
  for (const category of categories) {
    const parentId = getCategoryParentId(category);
    if (!parentId) continue;
    const children = childrenByParent.get(parentId) ?? [];
    children.push(category.id);
    childrenByParent.set(parentId, children);
  }

  const descendants = new Set<string>();
  const queue = [...(childrenByParent.get(categoryId) ?? [])];
  while (queue.length > 0) {
    const id = queue.shift() as string;
    if (id === categoryId || descendants.has(id)) continue;
    descendants.add(id);
    queue.push(...(childrenByParent.get(id) ?? []));
  }
  return descendants;
}

/** Full "Parent / Group / Child" path for selects and accessible labels. */
export function getCategoryPathText<T extends CategoryTreeItem>(
  categories: T[],
  category: T,
): string {
  const byId = new Map(categories.map((row) => [row.id, row]));
  const names: string[] = [];
  const seen = new Set<string>();
  let current: T | undefined = category;

  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    names.unshift(current.name);
    const parentId = getCategoryParentId(current);
    current = parentId ? byId.get(parentId) : undefined;
  }

  return names.join(" / ");
}

export interface EditableParentOption {
  id: string;
  label: string;
}

/**
 * Parent choices for category editing: any category except the category itself
 * and its descendants, preventing invalid ancestry in the picker too.
 */
export function getEditableParentOptions<T extends CategoryTreeItem>(
  categories: T[],
  categoryId: string,
): EditableParentOption[] {
  const excluded = new Set<string>([
    categoryId,
    ...getCategoryDescendantIds(categories, categoryId),
  ]);
  return categories
    .filter((category) => !excluded.has(category.id))
    .map((category) => ({
      id: category.id,
      label: getCategoryPathText(categories, category),
    }))
    .sort((a, b) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id));
}
