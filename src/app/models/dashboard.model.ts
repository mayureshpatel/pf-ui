import { Category } from '@models/category.model';

export enum ActionType {
  TRANSFER_REVIEW = 'TRANSFER_REVIEW',
  UNCATEGORIZED = 'UNCATEGORIZED',
  STALE_DATA = 'STALE_DATA',
}

export interface ActionItem {
  type: ActionType;
  count: number;
  message: string;
  route?: string;
}

export interface DashboardData {
  totalIncome: number;
  totalExpense: number;
  netSavings: number;
  categoryBreakdown: CategoryBreakdown[];
}

export interface DashboardPulse {
  currentIncome: number;
  previousIncome: number;
  currentExpense: number;
  previousExpense: number;
  currentSavingsRate: number;
  previousSavingsRate: number;
}

export interface CashFlowTrend {
  month: number;
  year: number;
  income: number;
  expense: number;
}

export interface YtdSummary {
  year: number;
  totalIncome: number;
  totalExpense: number;
  netSavings: number;
  avgSavingsRate: number;
}

export interface CategoryBreakdown {
  category: Category;
  total: number;
}

export interface MerchantBreakdown {
  representativeMerchantId: number;
  displayName: string;
  total: number;
  transactionCount: number;
}

export interface MonthOption {
  label: string;
  value: number;
}

export interface YearOption {
  label: string;
  value: number;
}
