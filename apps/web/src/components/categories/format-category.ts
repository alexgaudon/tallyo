type CategoryText = { name: string; parentCategory?: { name: string } | null };

export const formatCategoryText = (category: CategoryText) => {
  if (category.parentCategory) {
    return `${category.parentCategory.name} → ${category.name}`;
  }
  return category.name;
};
