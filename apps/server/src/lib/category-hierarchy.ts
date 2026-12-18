export interface CategoryHierarchyRow {
  id: string;
  parentCategoryId: string | null;
}

/**
 * Validates a requested parent for an existing category against the user's
 * complete category list. Rejects missing parents, self-parenting, moving a
 * category under any descendant, and any pre-existing cycle on the path.
 */
export function getCategoryParentError({
  categoryId,
  parentCategoryId,
  categories,
}: {
  categoryId: string;
  parentCategoryId: string | null;
  categories: CategoryHierarchyRow[];
}): string | null {
  if (parentCategoryId === null) return null;
  if (parentCategoryId === categoryId) {
    return "Category cannot be its own parent";
  }

  const byId = new Map(categories.map((row) => [row.id, row]));
  if (!byId.has(parentCategoryId)) {
    return "Parent category not found";
  }

  const seen = new Set<string>();
  let cursor: string | null = parentCategoryId;
  while (cursor) {
    if (cursor === categoryId) {
      return "Category cannot be moved under its own descendant";
    }
    if (seen.has(cursor)) {
      return "Category hierarchy cannot contain a cycle";
    }
    seen.add(cursor);
    cursor = byId.get(cursor)?.parentCategoryId ?? null;
  }

  return null;
}
