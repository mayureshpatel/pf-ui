import { TransactionFilter, TransactionType } from '@models/transaction.model';

export const UNCATEGORIZED = 'null';

export type FilterChipKey = 'accountId' | 'categoryName' | 'merchant' | 'type' | 'amount' | 'tagId';

export interface FilterChip {
  key: FilterChipKey;
  label: string;
}

const TYPE_LABELS: Partial<Record<TransactionType, string>> = {
  [TransactionType.INCOME]: 'Income',
  [TransactionType.EXPENSE]: 'Expense',
  [TransactionType.TRANSFER]: 'Transfer',
  [TransactionType.ADJUSTMENT]: 'Adjustment',
  [TransactionType.CONTRIBUTION]: 'Contribution',
  [TransactionType.EMPLOYER_CONTRIBUTION]: 'Employer contribution',
  [TransactionType.EARNINGS]: 'Earnings',
  [TransactionType.REFUND]: 'Refund',
};

const money = (value: number): string => `$${value.toLocaleString('en-US')}`;

function amountLabel(min?: number, max?: number): string {
  if (min !== undefined && max !== undefined) return `${money(min)} to ${money(max)}`;
  if (min !== undefined) return `Over ${money(min)}`;
  return `Under ${money(max as number)}`;
}

export function buildFilterChips(
  filter: TransactionFilter,
  lookups: { accounts: { id: number; name: string }[]; tags: { id: number; name: string }[] },
): FilterChip[] {
  const chips: FilterChip[] = [];

  if (filter.accountId) {
    const account = lookups.accounts.find((a) => a.id === filter.accountId);
    chips.push({ key: 'accountId', label: account?.name ?? `Account ${filter.accountId}` });
  }
  if (filter.categoryName) {
    const uncategorized: boolean =
      filter.categoryName === UNCATEGORIZED || filter.categoryName === '__UNDEFINED__';
    chips.push({
      key: 'categoryName',
      label: uncategorized ? 'Uncategorized' : filter.categoryName,
    });
  }
  if (filter.merchant) {
    chips.push({ key: 'merchant', label: `Merchant: ${filter.merchant}` });
  }
  if (filter.type) {
    chips.push({ key: 'type', label: TYPE_LABELS[filter.type] ?? filter.type });
  }
  const min: number | undefined = filter.minAmount ?? undefined;
  const max: number | undefined = filter.maxAmount ?? undefined;
  if (min !== undefined || max !== undefined) {
    chips.push({ key: 'amount', label: amountLabel(min, max) });
  }
  if (filter.tagId) {
    const tag = lookups.tags.find((t) => t.id === filter.tagId);
    chips.push({ key: 'tagId', label: `Tag: ${tag?.name ?? filter.tagId}` });
  }
  return chips;
}

export function removeFilterChip(filter: TransactionFilter, key: FilterChipKey): TransactionFilter {
  if (key === 'amount') {
    return { ...filter, minAmount: undefined, maxAmount: undefined };
  }
  if (key === 'categoryName') {
    return { ...filter, categoryName: undefined, categoryId: undefined };
  }
  return { ...filter, [key]: undefined };
}
