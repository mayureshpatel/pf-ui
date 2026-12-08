import { Budget, BudgetStatus } from '@models/budget.model';
import { Category } from '@models/category.model';
import { toCents } from '@shared/utils/money.utils';

export const CLOSE_THRESHOLD_PERCENT = 85;

export type BudgetGroupKey = 'OVER' | 'CLOSE' | 'ON_TRACK' | 'UNBUDGETED';

export interface BudgetRow {
  status: BudgetStatus;
  budgetId: number | null;
}

export interface BudgetRowGroup {
  key: BudgetGroupKey;
  label: 'Over the limit' | 'Close to the limit' | 'On track' | 'No limit set';
  leftSubtotal: number;
  spentSubtotal: number;
  rows: BudgetRow[];
}

export interface BudgetTotals {
  budgeted: number;
  spent: number;
  left: number;
  unbudgeted: number;
  limitCount: number;
  overCount: number;
  overAmount: number;
  remaining: number;
}

const cents = (value: number): number => Math.round(value * 100);

export function isUnbudgeted(row: BudgetRow): boolean {
  return row.budgetId === null && cents(row.status.budgetedAmount) === 0;
}

export function budgetRows(statuses: BudgetStatus[], budgets: Budget[]): BudgetRow[] {
  const ids = new Map<number, number>(budgets.map((b: Budget) => [b.category.id, b.id]));
  return statuses.map((status: BudgetStatus): BudgetRow => ({
    status,
    budgetId: ids.get(status.category.id) ?? null,
  }));
}

export function usedPercent(status: BudgetStatus): number {
  if (status.budgetedAmount > 0) {
    return Math.max(0, Math.round((status.spentAmount / status.budgetedAmount) * 1000) / 10);
  }
  return status.spentAmount > 0 ? 100 : 0;
}

export function groupKeyOf(status: BudgetStatus): BudgetGroupKey {
  const budgeted: number = cents(status.budgetedAmount);
  const spent: number = cents(status.spentAmount);
  if (spent > budgeted) return 'OVER';
  if (budgeted > 0 && spent * 100 >= budgeted * CLOSE_THRESHOLD_PERCENT) return 'CLOSE';
  return 'ON_TRACK';
}

const GROUP_LABELS: Record<BudgetGroupKey, BudgetRowGroup['label']> = {
  OVER: 'Over the limit',
  CLOSE: 'Close to the limit',
  ON_TRACK: 'On track',
  UNBUDGETED: 'No limit set',
};

export function groupBudgetRows(rows: BudgetRow[]): BudgetRowGroup[] {
  const keys: BudgetGroupKey[] = ['OVER', 'CLOSE', 'ON_TRACK', 'UNBUDGETED'];
  const name = (row: BudgetRow): string => row.status.category.name;
  return keys
    .map((key: BudgetGroupKey): BudgetRowGroup => {
      const members: BudgetRow[] = rows
        .filter((row: BudgetRow): boolean =>
          key === 'UNBUDGETED'
            ? isUnbudgeted(row)
            : !isUnbudgeted(row) && groupKeyOf(row.status) === key,
        )
        .sort((a: BudgetRow, b: BudgetRow): number => {
          const byUse: number =
            key === 'UNBUDGETED'
              ? b.status.spentAmount - a.status.spentAmount
              : usedPercent(b.status) - usedPercent(a.status);
          return byUse || name(a).localeCompare(name(b), undefined, { sensitivity: 'base' });
        });
      return {
        key,
        label: GROUP_LABELS[key],
        leftSubtotal: toCents(
          members.reduce(
            (sum: number, row: BudgetRow): number =>
              sum + row.status.budgetedAmount - row.status.spentAmount,
            0,
          ),
        ),
        spentSubtotal: toCents(
          members.reduce((sum: number, row: BudgetRow): number => sum + row.status.spentAmount, 0),
        ),
        rows: members,
      };
    })
    .filter((group: BudgetRowGroup): boolean => group.rows.length > 0);
}

export function budgetTotals(rows: BudgetRow[]): BudgetTotals {
  const budgetedRows: BudgetRow[] = rows.filter((row: BudgetRow): boolean => !isUnbudgeted(row));
  const budgeted: number = toCents(
    budgetedRows.reduce((sum: number, r: BudgetRow): number => sum + r.status.budgetedAmount, 0),
  );
  const spent: number = toCents(
    budgetedRows.reduce((sum: number, r: BudgetRow): number => sum + r.status.spentAmount, 0),
  );
  const unbudgeted: number = toCents(
    rows
      .filter(isUnbudgeted)
      .reduce((sum: number, r: BudgetRow): number => sum + r.status.spentAmount, 0),
  );
  const overRows: BudgetRow[] = budgetedRows.filter(
    (r: BudgetRow): boolean => cents(r.status.spentAmount) > cents(r.status.budgetedAmount),
  );
  const overAmount: number = toCents(
    overRows.reduce(
      (sum: number, r: BudgetRow): number => sum + r.status.spentAmount - r.status.budgetedAmount,
      0,
    ),
  );
  const remaining: number = toCents(
    budgetedRows
      .filter((r: BudgetRow): boolean => !overRows.includes(r))
      .reduce(
        (sum: number, r: BudgetRow): number => sum + r.status.budgetedAmount - r.status.spentAmount,
        0,
      ),
  );
  return {
    budgeted,
    spent,
    left: toCents(budgeted - spent),
    unbudgeted,
    limitCount: budgetedRows.length,
    overCount: overRows.length,
    overAmount,
    remaining,
  };
}

export function copyPlan(
  last: Budget[],
  current: Budget[],
): { add: Budget[]; overwrite: Budget[] } {
  const now = new Map<number, number>(current.map((b: Budget) => [b.category.id, b.amount]));
  const add: Budget[] = last.filter((b: Budget): boolean => !now.has(b.category.id));
  const overwrite: Budget[] = last.filter(
    (b: Budget): boolean =>
      now.has(b.category.id) && cents(now.get(b.category.id)!) !== cents(b.amount),
  );
  return { add, overwrite };
}

export function unbudgetedCategories(categories: Category[], budgets: Budget[]): Category[] {
  const used = new Set<number>(budgets.map((b: Budget): number => b.category.id));
  return categories.filter((c: Category): boolean => !used.has(c.id));
}

export const MONTH_NAMES: string[] = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function monthName(month: number): string {
  return MONTH_NAMES[month - 1] ?? String(month);
}

export function monthLabel(month: number, year: number): string {
  return `${monthName(month)} ${year}`;
}

export function shiftMonth(
  month: number,
  year: number,
  delta: number,
): { month: number; year: number } {
  const index: number = year * 12 + (month - 1) + delta;
  return { month: (index % 12) + 1, year: Math.floor(index / 12) };
}

export function isSameMonth(month: number, year: number, now: Date = new Date()): boolean {
  return month === now.getMonth() + 1 && year === now.getFullYear();
}

export function parseMonthParam(value: unknown): number | undefined {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 12 ? n : undefined;
}

export function parseYearParam(value: unknown): number | undefined {
  const n = Number(value);
  return Number.isInteger(n) && n >= 2000 && n <= 9999 ? n : undefined;
}

export interface CopyPreviewRow {
  name: string;
  from?: number;
  to: number;
}

export interface CopyPreview {
  adds: CopyPreviewRow[];
  overwrites: CopyPreviewRow[];
}
