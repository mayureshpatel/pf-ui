export type NetWorthMeasure = 'NET_WORTH' | 'ASSETS' | 'DEBTS';
export type NetWorthCompareMode = 'NONE' | 'YEAR_AGO' | 'PREVIOUS_PERIOD';

export interface NetWorthPoint {
  date: string;
  assets: number;
  debts: number;
  netWorth: number;
  partial: boolean;
}

export interface NetWorthStory {
  openingBalance: number;
  closingBalance: number;
  deposits: number;
  withdrawals: number;
  interestAndAdjustments: number;
}

export interface NetWorthGroup {
  key: string;
  label: string;
  kind: 'ASSET' | 'DEBT';
  typeCode: string;
  accountCount: number;
  balance: number;
  previousBalance: number;
  comparisonBalance: number | null;
  series: (number | null)[];
  story: NetWorthStory | null;
}

export interface NetWorthSummary {
  netWorth: number;
  assets: number;
  debts: number;
  liquidCash: number;
  averageMonthlySpending: number;
  monthsCovered: number | null;
}

export interface NetWorthMoved {
  change: number;
  saved: number;
  other: number;
}

export interface NetWorthComparison {
  label: string;
  start: string;
  end: string;
  netWorth: number;
  assets: number;
  debts: number;
}

export interface NetWorthBreakdown {
  points: NetWorthPoint[];
  opening: NetWorthPoint;
  asOf: string;
  summary: NetWorthSummary;
  moved: NetWorthMoved;
  comparison: NetWorthComparison | null;
  groups: NetWorthGroup[];
}

export type Measure = 'SPENDING' | 'INCOME' | 'NET' | 'SAVINGS_RATE' | 'COUNT' | 'AVERAGE';
export type Side = 'SPENDING' | 'INCOME';
export type GroupBy =
  | 'CATEGORY'
  | 'SUBCATEGORY'
  | 'MERCHANT'
  | 'ACCOUNT'
  | 'TAG'
  | 'MONTH'
  | 'WEEK'
  | 'DAY_OF_WEEK'
  | 'DAY';
export type Compare = 'NONE' | 'PREVIOUS_PERIOD' | 'SAME_DAYS_LAST_YEAR';
export type SortKey = 'value' | 'change' | 'name' | 'count';
export type SortDir = 'asc' | 'desc';

export interface ExploreFilters {
  accountIds: number[];
  categoryId?: number;
  categoryName?: string;
  uncategorized?: boolean;
  merchantId?: number;
  merchantName?: string;
  noMerchant?: boolean;
  tagId?: number;
  noTag?: boolean;
  minAmount?: number;
  maxAmount?: number;
}

export interface Period {
  start: string;
  end: string;
  label: string;
}

export type DrillFilterKey =
  | 'categoryId'
  | 'uncategorized'
  | 'merchantId'
  | 'noMerchant'
  | 'accountIds'
  | 'tagId'
  | 'noTag'
  | 'period';

export interface DrillStep {
  groupBy: GroupBy;
  filterKey: DrillFilterKey;
  label: string;
  value: number | string | true;
  before?: Partial<ExploreFilters>;
}

export interface ExploreState {
  measure: Measure;
  side: Side;
  groupBy: GroupBy;
  startDate: string;
  endDate: string;
  rangeLabel: string;
  compare: Compare;
  sort: SortKey;
  sortDir: SortDir;
  filters: ExploreFilters;
  drill: DrillStep[];
  leaf: boolean;
  period: Period | null;
}

export interface ExploreRow {
  key: string | null;
  label: string;
  value: number | null;
  comparisonValue: number | null;
  count: number;
  refunded?: number;
}

export interface ExploreResult {
  rows: ExploreRow[];
  total: number | null;
  refunded?: number;
  refundCount?: number;
  comparisonTotal: number | null;
  totalCount: number;
  excludedCount: number;
  comparisonStart: string | null;
  comparisonEnd: string | null;
  comparisonLabel: string | null;
  inProgress: boolean;
}

export interface TrendBucket {
  start: string;
  value: number | null;
  partial: boolean;
}

export interface ExploreTrend {
  current: TrendBucket[];
  comparison: TrendBucket[];
  granularity?: 'day' | 'week' | 'month';
}

export interface ExploreTransaction {
  id: number;
  date: string;
  description: string | null;
  merchantName: string | null;
  accountName: string;
  categoryName: string | null;
  amount: number;
  type: 'INCOME' | 'EXPENSE' | 'REFUND';
}
