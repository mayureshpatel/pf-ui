import { TransactionFilter } from '@models/transaction.model';
import { toLocalDateString } from '@shared/utils/transaction.utils';

export type PeriodPreset = 'THIS_MONTH' | 'LAST_MONTH' | 'THIS_YEAR' | 'ALL_TIME' | 'CUSTOM';

export interface PeriodRange {
  startDate?: Date;
  endDate?: Date;
}

export function presetRange(preset: Exclude<PeriodPreset, 'CUSTOM'>, today: Date): PeriodRange {
  const year: number = today.getFullYear();
  const month: number = today.getMonth();
  switch (preset) {
    case 'THIS_MONTH':
      return { startDate: new Date(year, month, 1), endDate: new Date(year, month + 1, 0) };
    case 'LAST_MONTH':
      return { startDate: new Date(year, month - 1, 1), endDate: new Date(year, month, 0) };
    case 'THIS_YEAR':
      return { startDate: new Date(year, 0, 1), endDate: new Date(year, 11, 31) };
    case 'ALL_TIME':
      return {};
  }
}

const dayKey = (date: Date | undefined): string | undefined =>
  date ? toLocalDateString(date) : undefined;

export function detectPreset(range: PeriodRange, today: Date): PeriodPreset {
  if (!range.startDate && !range.endDate) return 'ALL_TIME';
  const presets: Exclude<PeriodPreset, 'CUSTOM' | 'ALL_TIME'>[] = [
    'THIS_MONTH',
    'LAST_MONTH',
    'THIS_YEAR',
  ];
  for (const preset of presets) {
    const candidate: PeriodRange = presetRange(preset, today);
    if (
      dayKey(candidate.startDate) === dayKey(range.startDate) &&
      dayKey(candidate.endDate) === dayKey(range.endDate)
    ) {
      return preset;
    }
  }
  return 'CUSTOM';
}

export function hasAnyFilter(filter: TransactionFilter): boolean {
  return Object.values(filter).some(
    (value: unknown): boolean => value !== undefined && value !== null,
  );
}

export function hasOnlyPeriodFilter(filter: TransactionFilter): boolean {
  const { startDate, endDate, ...rest } = filter;
  return (startDate != null || endDate != null) && !hasAnyFilter(rest);
}

const MONTH_NAME = new Intl.DateTimeFormat('en-US', { month: 'long' });

export function describeEmptyPeriod(range: PeriodRange, today: Date): string {
  switch (detectPreset(range, today)) {
    case 'THIS_MONTH':
      return `No transactions in ${MONTH_NAME.format(today)} yet`;
    case 'LAST_MONTH':
      return `No transactions in ${MONTH_NAME.format(presetRange('LAST_MONTH', today).startDate)}`;
    case 'THIS_YEAR':
      return `No transactions in ${today.getFullYear()} yet`;
    default:
      return 'No transactions in this date range';
  }
}
