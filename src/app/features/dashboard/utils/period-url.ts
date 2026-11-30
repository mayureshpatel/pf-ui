import { Params } from '@angular/router';

export type PeriodPreset = 'THIS_MONTH' | 'LAST_MONTH' | 'THIS_YEAR' | 'LAST_YEAR' | 'CUSTOM';

export interface PeriodSelection {
  preset: PeriodPreset;
  month: number;
  year: number;
}

const DEFAULT_PRESET: PeriodPreset = 'LAST_MONTH';

const PRESETS: readonly PeriodPreset[] = [
  'THIS_MONTH',
  'LAST_MONTH',
  'THIS_YEAR',
  'LAST_YEAR',
  'CUSTOM',
];

export const YEARS_BACK = 5;
export const YEARS_AHEAD = 1;

const toInt = (value: unknown, digits: number): number | null => {
  if (typeof value === 'number') {
    return Number.isInteger(value) ? value : null;
  }
  return typeof value === 'string' && new RegExp(`^\\d{1,${digits}}$`).test(value)
    ? Number(value)
    : null;
};

export function parsePeriodParams(
  params: Params,
  now: Date,
  fallback: { month: number; year: number },
): PeriodSelection | null {
  const preset = PRESETS.find((candidate: PeriodPreset): boolean => candidate === params['period']);
  if (!preset) {
    return null;
  }

  if (preset !== 'CUSTOM') {
    return { preset, ...fallback };
  }

  const month: number | null = toInt(params['month'], 2);
  const year: number | null = toInt(params['year'], 4);
  const thisYear: number = now.getFullYear();
  if (
    month === null ||
    year === null ||
    month < 1 ||
    month > 12 ||
    year < thisYear - YEARS_BACK ||
    year > thisYear + YEARS_AHEAD
  ) {
    return null;
  }
  return { preset, month, year };
}

export function buildPeriodParams(preset: PeriodPreset, month: number, year: number): Params {
  if (preset === DEFAULT_PRESET) {
    return {};
  }
  return preset === 'CUSTOM' ? { period: preset, month, year } : { period: preset };
}
