export const CATEGORY_COLORS: string[] = [
  '#3B82F6',
  '#10B981',
  '#8B5CF6',
  '#F97316',
  '#EC4899',
  '#14B8A6',
  '#6366F1',
  '#EF4444',
  '#EAB308',
  '#06B6D4',
];

export function getCategoryColor(categoryName: string): string {
  if (!categoryName) {
    return CATEGORY_COLORS[0];
  }

  let hash = 0;
  for (let i = 0; i < categoryName.length; i++) {
    hash = (categoryName.codePointAt(i) || 0) + ((hash << 5) - hash);
  }

  const index: number = Math.abs(hash) % CATEGORY_COLORS.length;
  return CATEGORY_COLORS[index];
}
