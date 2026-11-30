import { PriceChange, RecurringFrequency, RecurringTransaction } from '@models/recurring.model';

export type RecurringGroupKey = RecurringFrequency | 'PAUSED';

export interface RecurringGroup {
  key: RecurringGroupKey;
  label: string;
  items: RecurringTransaction[];
  monthlyTotal: number | null;
}

export interface RecurringTotals {
  monthly: number;
  yearly: number;
  services: number;
}

export const FREQUENCY_ORDER: RecurringFrequency[] = [
  'WEEKLY',
  'BI_WEEKLY',
  'MONTHLY',
  'QUARTERLY',
  'YEARLY',
];

export const FREQUENCY_LABELS: Record<RecurringFrequency, string> = {
  WEEKLY: 'Weekly',
  BI_WEEKLY: 'Bi-weekly',
  MONTHLY: 'Monthly',
  QUARTERLY: 'Quarterly',
  YEARLY: 'Yearly',
};

const PER_MONTH: Record<RecurringFrequency, number> = {
  WEEKLY: 52 / 12,
  BI_WEEKLY: 26 / 12,
  MONTHLY: 1,
  QUARTERLY: 1 / 3,
  YEARLY: 1 / 12,
};

const toCents = (value: number): number => Math.round(value * 100) / 100;

const exactMonthly = (item: RecurringTransaction): number =>
  item.amount * PER_MONTH[item.frequency];

export const nextDateOf = (item: RecurringTransaction): string =>
  item.projectedNextDate ?? item.nextDate;

const byNextDate = (a: RecurringTransaction, b: RecurringTransaction): number =>
  nextDateOf(a).localeCompare(nextDateOf(b));

const formatMoney = (value: number): string =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value);

const parseDay = (value: string): Date => {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day);
};

const formatDay = (value: string, now: Date): string => {
  const date: Date = parseDay(value);
  const text: string = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(
    date,
  );
  return date.getFullYear() === now.getFullYear() ? text : `${text}, ${date.getFullYear()}`;
};

export function monthlyEquivalent(amount: number, frequency: RecurringFrequency): number {
  return toCents(amount * PER_MONTH[frequency]);
}

export function groupByFrequency(items: RecurringTransaction[]): RecurringGroup[] {
  const groups: RecurringGroup[] = [];
  for (const frequency of FREQUENCY_ORDER) {
    const members: RecurringTransaction[] = items
      .filter((i: RecurringTransaction): boolean => i.active && i.frequency === frequency)
      .sort(byNextDate);
    if (members.length > 0) {
      groups.push({
        key: frequency,
        label: FREQUENCY_LABELS[frequency],
        items: members,
        monthlyTotal: toCents(members.reduce((sum: number, i) => sum + exactMonthly(i), 0)),
      });
    }
  }
  const paused: RecurringTransaction[] = items
    .filter((i: RecurringTransaction): boolean => !i.active)
    .sort(byNextDate);
  if (paused.length > 0) {
    groups.push({ key: 'PAUSED', label: 'Paused', items: paused, monthlyTotal: null });
  }
  return groups;
}

export function totals(items: RecurringTransaction[]): RecurringTotals {
  const active: RecurringTransaction[] = items.filter(
    (i: RecurringTransaction): boolean => i.active,
  );
  const monthly: number = active.reduce((sum: number, i) => sum + exactMonthly(i), 0);
  return { monthly: toCents(monthly), yearly: toCents(monthly * 12), services: active.length };
}

export function comingUp(items: RecurringTransaction[], limit = 3): RecurringTransaction[] {
  return items
    .filter((i: RecurringTransaction): boolean => i.active && !i.overdue)
    .sort(byNextDate)
    .slice(0, limit);
}

export function confidenceLabel(score: number): 'High' | 'Medium' {
  return score >= 70 ? 'High' : 'Medium';
}

export function priceChangeText(change: PriceChange, now: Date = new Date()): string {
  return `Was ${formatMoney(change.previousAmount)}, now ${formatMoney(change.newAmount)} since ${formatDay(change.since, now)}`;
}

export function expectedText(item: RecurringTransaction, now: Date = new Date()): string | null {
  return item.overdue ? `Expected ${formatDay(nextDateOf(item), now)}` : null;
}

export function shortDate(value: string, now: Date = new Date()): string {
  return formatDay(value, now);
}
