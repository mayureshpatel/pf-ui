import { Category } from '@models/category.model';

export interface Budget {
  id: number;
  userId: number;
  category: Category;
  amount: number;
  month: number;
  year: number;
}

export interface BudgetCreateRequest {
  userId: number;
  categoryId: number;
  amount: number;
  month: number;
  year: number;
}

export interface BudgetUpdateRequest {
  id: number;
  userId: number;
  amount: number;
}

export interface BudgetStatus {
  category: Category;
  budgetedAmount: number;
  spentAmount: number;
  remainingAmount: number;
  percentageUsed: number;
}
