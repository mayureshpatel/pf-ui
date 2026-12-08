import { Transaction, TransactionType } from '@models/transaction.model';
import { toLocalDateString } from '@shared/utils/transaction.utils';

export interface DayGroup {
  key: string;
  label: string;
  net: number;
  partial: boolean;
  transactions: Transaction[];
}

const WEEKDAY_MONTH_DAY = new Intl.DateTimeFormat('en-US', {
  weekday: 'long',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});
const WEEKDAY_MONTH_DAY_YEAR = new Intl.DateTimeFormat('en-US', {
  weekday: 'long',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

const toCents = (value: number): number => Math.round(value * 100) / 100;

function labelFor(key: string, today: Date): string {
  const todayKey: string = toLocalDateString(today);
  const yesterday: Date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (key === todayKey) return 'Today';
  if (key === toLocalDateString(yesterday)) return 'Yesterday';
  const date: Date = new Date(`${key}T00:00:00Z`);
  const sameYear: boolean = key.substring(0, 4) === todayKey.substring(0, 4);
  return (sameYear ? WEEKDAY_MONTH_DAY : WEEKDAY_MONTH_DAY_YEAR).format(date);
}

function signedAmount(txn: Transaction): number {
  switch (txn.type) {
    case TransactionType.INCOME:
    case TransactionType.CONTRIBUTION:
    case TransactionType.EMPLOYER_CONTRIBUTION:
    case TransactionType.EARNINGS:
    case TransactionType.REFUND:
      return txn.amount;
    case TransactionType.EXPENSE:
      return -txn.amount;
    default:
      return 0;
  }
}

export function groupByDay(
  transactions: Transaction[],
  options: { today: Date; page: number; pageCount: number },
): DayGroup[] {
  const groups: DayGroup[] = [];

  for (const txn of transactions) {
    const key: string = txn.date.substring(0, 10);
    const last: DayGroup | undefined = groups[groups.length - 1];
    if (last && last.key === key) {
      last.transactions.push(txn);
      last.net = toCents(last.net + signedAmount(txn));
    } else {
      groups.push({
        key,
        label: labelFor(key, options.today),
        net: toCents(signedAmount(txn)),
        partial: false,
        transactions: [txn],
      });
    }
  }

  if (groups.length > 0) {
    if (options.page > 0) groups[0].partial = true;
    if (options.page < options.pageCount - 1) groups[groups.length - 1].partial = true;
  }
  return groups;
}
