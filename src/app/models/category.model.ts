export interface Category {
  id: number;
  userId: number;
  name: string;
  type: CategoryType;
  parent: Category | null;
  icon: string;
  color: string;

  transactionCount?: number;
}

export enum CategoryType {
  INCOME = 'INCOME',
  EXPENSE = 'EXPENSE',
  BOTH = 'BOTH',
  TRANSFER = 'TRANSFER',
}

export interface CategoryCreateRequest {
  name: string;
  type: string;
  icon?: string;
  color?: string;
  parentId?: number;
}

export interface CategoryUpdateRequest {
  id: number;
  name: string;
  type: string;
  color?: string;
  icon?: string;
  parentId?: number;
}

export interface CategoryBudget extends Category {
  budgetedAmount?: number;
  remainingAmount?: number;
  percentageUsed?: number;
}

export interface CategoryGroup {
  parent: Category;
  items: Category[];
}

export interface CategoryBatchGroup {
  parentId?: number;
  name?: string;
  type?: string;
  color?: string;
  icon?: string;
  subcategories: string[];
}

export interface CategoryBatchRequest {
  groups: CategoryBatchGroup[];
}

export interface CategoryBatchSkipped {
  name: string;
  parentName?: string;
  reason: string;
}

export interface CategoryBatchResult {
  createdCount: number;
  createdParents: number;
  createdSubcategories: number;
  skipped: CategoryBatchSkipped[];
}
