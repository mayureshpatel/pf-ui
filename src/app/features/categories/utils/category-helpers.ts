import { Category, CategoryType } from '@models/category.model';

export interface CategoryNode {
  parent: Category;
  children: Category[];
  totalCount: number;
  subcategoryCount: number;
}

export interface CategoryFilter {
  type: 'ALL' | CategoryType;
  unusedOnly: boolean;
  search: string;
}

export const NO_FILTER: CategoryFilter = { type: 'ALL', unusedOnly: false, search: '' };

export interface CategoryStats {
  categories: number;
  groups: number;
  transactions: number;
  unused: number;
}

const byName = (a: Category, b: Category): number =>
  a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });

export function buildNodes(categories: Category[], counts: Category[]): CategoryNode[] {
  const own = new Map<number, number>(counts.map((c: Category) => [c.id, c.transactionCount ?? 0]));
  const withCounts: Category[] = categories.map((c: Category): Category => ({
    ...c,
    transactionCount: own.get(c.id) ?? 0,
  }));
  return withCounts
    .filter((c: Category): boolean => !c.parent)
    .sort(byName)
    .map((parent: Category): CategoryNode => {
      const children: Category[] = withCounts
        .filter((c: Category): boolean => c.parent?.id === parent.id)
        .sort(byName);
      const totalCount: number = children.reduce(
        (sum: number, c: Category): number => sum + (c.transactionCount ?? 0),
        parent.transactionCount ?? 0,
      );
      return { parent, children, totalCount, subcategoryCount: children.length };
    });
}

export function isUnused(category: Category): boolean {
  return (category.transactionCount ?? 0) === 0;
}

export function isUnusedLeaf(category: Category, hasChildren: boolean): boolean {
  return !hasChildren && isUnused(category);
}

export function isFiltering(filter: CategoryFilter): boolean {
  return filter.type !== 'ALL' || filter.unusedOnly || filter.search.trim() !== '';
}

const matches = (category: Category, filter: CategoryFilter, hasChildren: boolean): boolean => {
  const search: string = filter.search.trim().toLowerCase();
  return (
    (filter.type === 'ALL' || category.type === filter.type) &&
    (!filter.unusedOnly || isUnusedLeaf(category, hasChildren)) &&
    (search === '' || category.name.toLowerCase().includes(search))
  );
};

export function filterNodes(nodes: CategoryNode[], filter: CategoryFilter): CategoryNode[] {
  return nodes
    .map((node: CategoryNode) => ({
      node,
      children: node.children.filter((c: Category): boolean => matches(c, filter, false)),
    }))
    .filter(
      ({ node, children }) =>
        matches(node.parent, filter, node.children.length > 0) || children.length > 0,
    )
    .map(({ node, children }): CategoryNode => ({ ...node, children }));
}

export function availableTypes(categories: Category[]): CategoryType[] {
  const present = new Set<CategoryType>(categories.map((c: Category): CategoryType => c.type));
  return [
    CategoryType.EXPENSE,
    CategoryType.INCOME,
    CategoryType.BOTH,
    CategoryType.TRANSFER,
  ].filter(
    (type: CategoryType): boolean =>
      type === CategoryType.EXPENSE || type === CategoryType.INCOME || present.has(type),
  );
}

export function categoryStats(categories: Category[]): CategoryStats {
  const parentIds = new Set<number>(
    categories.filter((c: Category) => c.parent).map((c: Category): number => c.parent!.id),
  );
  return {
    categories: categories.length,
    groups: categories.filter((c: Category): boolean => !c.parent).length,
    transactions: categories.reduce(
      (sum: number, c: Category): number => sum + (c.transactionCount ?? 0),
      0,
    ),
    unused: categories.filter((c: Category): boolean => isUnusedLeaf(c, parentIds.has(c.id)))
      .length,
  };
}

export function isTickable(
  category: Category,
  nodes: CategoryNode[],
  ticked: ReadonlySet<number>,
): boolean {
  if (!isUnused(category)) return false;
  const node: CategoryNode | undefined = nodes.find(
    (n: CategoryNode) => n.parent.id === category.id,
  );
  return !node || node.children.every((c: Category): boolean => ticked.has(c.id));
}

export function deleteOrder(ids: number[], categories: Category[]): number[][] {
  const known: Category[] = categories.filter((c: Category): boolean => ids.includes(c.id));
  return [
    known.filter((c: Category): boolean => !!c.parent),
    known.filter((c: Category): boolean => !c.parent),
  ]
    .map((level: Category[]): number[] => level.map((c: Category): number => c.id))
    .filter((level: number[]): boolean => level.length > 0);
}

export function parentOptions(categories: Category[], editing: Category | null): Category[] {
  if (editing && categories.some((c: Category): boolean => c.parent?.id === editing.id)) {
    return [];
  }
  return categories.filter((c: Category): boolean => !c.parent && c.id !== editing?.id);
}

export function tickReason(
  category: Category,
  nodes: CategoryNode[],
  ticked: ReadonlySet<number>,
): string | null {
  if (isTickable(category, nodes, ticked)) return null;
  if (!isUnused(category)) return 'it has transactions';
  const node: CategoryNode | undefined = nodes.find(
    (n: CategoryNode) => n.parent.id === category.id,
  );
  const used = !!node?.children.some((c: Category): boolean => !isUnused(c));
  return used ? 'a subcategory has transactions' : 'tick all its subcategories first';
}
