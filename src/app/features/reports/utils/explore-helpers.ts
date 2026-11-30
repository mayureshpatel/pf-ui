import { Params } from '@angular/router';
import { fromLocalDateString, toLocalDateString } from '@shared/utils/transaction.utils';
import {
  Compare,
  DrillFilterKey,
  DrillStep,
  ExploreFilters,
  ExploreRow,
  ExploreState,
  ExploreTrend,
  GroupBy,
  Measure,
  Period,
  Side,
} from '../models/reports.model';
import {
  effectiveDates,
  fromQueryParams,
  TIME_GROUPINGS,
  TIME_ONLY_MEASURES,
} from './explore-state';

export const OTHER_KEY = '__other__';

export const MEASURE_BAR_CLASS: Record<Measure, string> = {
  SPENDING: 'bg-rose-600 dark:bg-rose-400',
  INCOME: 'bg-emerald-600 dark:bg-emerald-400',
  NET: 'bg-surface-500 dark:bg-surface-400',
  SAVINGS_RATE: 'bg-surface-500 dark:bg-surface-400',
  COUNT: 'bg-surface-500 dark:bg-surface-400',
  AVERAGE: 'bg-surface-500 dark:bg-surface-400',
};

export const MEASURE_LABELS: Record<Measure, string> = {
  SPENDING: 'Spending',
  INCOME: 'Income',
  NET: 'Net',
  SAVINGS_RATE: 'Savings rate',
  COUNT: 'Count',
  AVERAGE: 'Average',
};

export const GROUP_LABELS: Record<GroupBy, string> = {
  CATEGORY: 'Category',
  SUBCATEGORY: 'Subcategory',
  MERCHANT: 'Merchant',
  ACCOUNT: 'Account',
  TAG: 'Tag',
  MONTH: 'Month',
  WEEK: 'Week',
  DAY_OF_WEEK: 'Day of week',
  DAY: 'Day',
};

export const COMPARE_LABELS: Record<Compare, string> = {
  NONE: 'No comparison',
  PREVIOUS_PERIOD: 'Previous period',
  SAME_DAYS_LAST_YEAR: 'Same days last year',
};

const NET_REASON = 'Net is income minus spending, so it only makes sense over time.';
const SAVINGS_RATE_REASON =
  'Savings rate compares income with spending, so it only makes sense over time.';
const TRANSACTIONS_PAGE = "The Transactions page can't";

export function isAllowed(measure: Measure, groupBy: GroupBy): { ok: boolean; reason?: string } {
  if (TIME_ONLY_MEASURES.includes(measure) && !TIME_GROUPINGS.includes(groupBy)) {
    return { ok: false, reason: measure === 'NET' ? NET_REASON : SAVINGS_RATE_REASON };
  }
  return { ok: true };
}

export const isDrillable = (groupBy: GroupBy): boolean => groupBy !== 'DAY_OF_WEEK';

export function nextGrouping(groupBy: GroupBy, drill: DrillStep[] = []): GroupBy | 'TRANSACTIONS' {
  const has = (groupings: GroupBy[]): boolean => drill.some((s) => groupings.includes(s.groupBy));
  switch (groupBy) {
    case 'CATEGORY':
      return has(['MERCHANT', 'ACCOUNT', 'TAG', 'MONTH', 'WEEK', 'DAY_OF_WEEK', 'DAY'])
        ? 'TRANSACTIONS'
        : 'SUBCATEGORY';
    case 'SUBCATEGORY':
      return has(['MERCHANT']) ? 'TRANSACTIONS' : 'MERCHANT';
    default:
      return has(['CATEGORY', 'SUBCATEGORY']) ? 'TRANSACTIONS' : 'CATEGORY';
  }
}

const addDays = (date: string, days: number): string => {
  const d: Date = fromLocalDateString(date);
  return toLocalDateString(new Date(d.getFullYear(), d.getMonth(), d.getDate() + days));
};

const lastDayOfMonth = (date: string): string => {
  const d: Date = fromLocalDateString(date);
  return toLocalDateString(new Date(d.getFullYear(), d.getMonth() + 1, 0));
};

const parsePeriodValue = (step: DrillStep): Period => {
  const [start, end] = String(step.value).split('..');
  return { start, end, label: step.label };
};

function windowOf(
  bounds: { startDate: string; endDate: string },
  granularity: Granularity,
  start: string,
  label: string,
): Period {
  const end: string =
    granularity === 'month'
      ? lastDayOfMonth(start)
      : granularity === 'week'
        ? addDays(start, 6)
        : start;
  return {
    start: start > bounds.startDate ? start : bounds.startDate,
    end: end < bounds.endDate ? end : bounds.endDate,
    label,
  };
}

const GRANULARITY_OF: Partial<Record<GroupBy, Granularity>> = {
  MONTH: 'month',
  WEEK: 'week',
  DAY: 'day',
};

function periodOf(state: ExploreState, key: string, label: string): Period {
  return windowOf(effectiveDates(state), GRANULARITY_OF[state.groupBy] ?? 'day', key, label);
}

export function selectPeriod(
  state: ExploreState,
  start: string,
  granularity: Granularity,
  label: string,
): ExploreState {
  const period: Period = windowOf(effectiveDates(state), granularity, start, label);
  const step: DrillStep = {
    groupBy: state.groupBy,
    filterKey: 'period',
    label,
    value: `${period.start}..${period.end}`,
  };
  return { ...state, period, drill: [...state.drill, step], leaf: false };
}

interface Applied {
  filters: ExploreFilters;
  period: Period | null;
  step: DrillStep;
}

const TOUCHED: Record<DrillFilterKey, (keyof ExploreFilters)[]> = {
  categoryId: ['categoryId', 'categoryName'],
  uncategorized: ['uncategorized'],
  merchantId: ['merchantId', 'merchantName'],
  noMerchant: ['noMerchant'],
  accountIds: ['accountIds'],
  tagId: ['tagId'],
  noTag: ['noTag'],
  period: [],
};

function applyRow(state: ExploreState, row: ExploreRow): Applied {
  const filters: ExploreFilters = { ...state.filters };
  let period: Period | null = state.period;
  const groupBy: GroupBy = state.groupBy;
  const id: number | null = row.key === null ? null : Number(row.key);
  const step = (
    filterKey: DrillFilterKey,
    value: DrillStep['value'],
    label: string = row.label,
  ): DrillStep => {
    const before: Partial<ExploreFilters> = {};
    TOUCHED[filterKey].forEach((key) => {
      if (state.filters[key] !== undefined) Object.assign(before, { [key]: state.filters[key] });
    });
    return { groupBy, filterKey, label, value, before };
  };

  switch (groupBy) {
    case 'CATEGORY':
    case 'SUBCATEGORY':
      if (id === null) {
        filters.uncategorized = true;
        return { filters, period, step: step('uncategorized', true) };
      }
      if (groupBy === 'CATEGORY' && state.filters.categoryId !== undefined) {
        return {
          filters,
          period,
          step: step(
            'categoryId',
            state.filters.categoryId,
            state.filters.categoryName ?? row.label,
          ),
        };
      }
      filters.categoryId = id;
      filters.categoryName = row.label;
      return { filters, period, step: step('categoryId', id) };
    case 'MERCHANT':
      if (id === null) {
        filters.noMerchant = true;
        return { filters, period, step: step('noMerchant', true) };
      }
      filters.merchantId = id;
      filters.merchantName = row.label;
      return { filters, period, step: step('merchantId', id) };
    case 'ACCOUNT':
      filters.accountIds = [id as number];
      return { filters, period, step: step('accountIds', id as number) };
    case 'TAG':
      if (id === null) {
        filters.noTag = true;
        return { filters, period, step: step('noTag', true) };
      }
      filters.tagId = id;
      return { filters, period, step: step('tagId', id) };
    default: {
      period = periodOf(state, row.key as string, row.label);
      return { filters, period, step: step('period', `${period.start}..${period.end}`) };
    }
  }
}

type RowMode = 'drill' | 'filter' | 'transactions';

function applyMode(state: ExploreState, row: ExploreRow, mode: RowMode): ExploreState {
  if (!isDrillable(state.groupBy)) return state;
  const { filters, period, step } = applyRow(state, row);
  const drillAfter: DrillStep[] = [...state.drill, step];
  const from: GroupBy = step.filterKey === 'uncategorized' ? 'SUBCATEGORY' : state.groupBy;
  let next: GroupBy | 'TRANSACTIONS' | null =
    mode === 'drill' ? nextGrouping(from, drillAfter) : null;
  if (next && next !== 'TRANSACTIONS' && !isAllowed(state.measure, next).ok) next = 'TRANSACTIONS';
  return {
    ...state,
    filters,
    period,
    drill: drillAfter,
    groupBy: next && next !== 'TRANSACTIONS' ? next : state.groupBy,
    leaf: mode === 'transactions' || next === 'TRANSACTIONS',
  };
}

export const drill = (state: ExploreState, row: ExploreRow): ExploreState =>
  applyMode(state, row, 'drill');

export const filterOnly = (state: ExploreState, row: ExploreRow): ExploreState =>
  applyMode(state, row, 'filter');

export const openTransactions = (state: ExploreState, row: ExploreRow): ExploreState =>
  applyMode(state, row, 'transactions');

function restore(filters: ExploreFilters, key: DrillFilterKey, kept: DrillStep[]): void {
  const last: DrillStep | undefined = [...kept].reverse().find((s) => s.filterKey === key);
  switch (key) {
    case 'categoryId':
      filters.categoryId = last ? (last.value as number) : undefined;
      filters.categoryName = last?.label;
      break;
    case 'merchantId':
      filters.merchantId = last ? (last.value as number) : undefined;
      filters.merchantName = last?.label;
      break;
    case 'accountIds':
      filters.accountIds = last ? [last.value as number] : [];
      break;
    case 'tagId':
      filters.tagId = last ? (last.value as number) : undefined;
      break;
    case 'uncategorized':
    case 'noMerchant':
    case 'noTag':
      filters[key] = last ? true : undefined;
      break;
    default:
      break;
  }
}

export function stepBack(state: ExploreState, index: number): ExploreState {
  if (index < 0 || index >= state.drill.length) return state;
  const kept: DrillStep[] = state.drill.slice(0, index);
  const removed: DrillStep[] = state.drill.slice(index);
  const filters: ExploreFilters = { ...state.filters };
  [...removed].reverse().forEach((step: DrillStep) => {
    if (step.before === undefined) {
      restore(filters, step.filterKey, kept);
      return;
    }
    TOUCHED[step.filterKey].forEach((key) => delete filters[key]);
    if (step.filterKey === 'accountIds') filters.accountIds = [];
    Object.assign(filters, step.before);
  });
  const lastPeriod: DrillStep | undefined = [...kept]
    .reverse()
    .find((s) => s.filterKey === 'period');
  const period: Period | null = removed.some((s) => s.filterKey === 'period')
    ? lastPeriod
      ? parsePeriodValue(lastPeriod)
      : null
    : state.period;
  return { ...state, filters, period, drill: kept, groupBy: removed[0].groupBy, leaf: false };
}

export type Polarity = 'up-bad' | 'up-good' | 'neutral';
export type Tone = 'good' | 'bad' | 'neutral';

export function polarity(measure: Measure): Polarity {
  switch (measure) {
    case 'SPENDING':
      return 'up-bad';
    case 'INCOME':
    case 'NET':
    case 'SAVINGS_RATE':
      return 'up-good';
    default:
      return 'neutral';
  }
}

const trimmed = (n: number): string => String(Number(Math.abs(n).toFixed(1)));

export function changeText(
  value: number | null | undefined,
  comparison: number | null | undefined,
  measure: Measure,
): { text: string; tone: Tone } {
  const none = { text: '', tone: 'neutral' as Tone };
  if (value === null || value === undefined || comparison === null || comparison === undefined) {
    return none;
  }
  const unchanged = { text: 'no change', tone: 'neutral' as Tone };
  let change: number;
  let suffix: string;
  if (measure === 'SAVINGS_RATE') {
    change = value - comparison;
    suffix = ' pts';
  } else if (comparison === 0) {
    return value === 0 ? unchanged : { text: 'new', tone: 'neutral' };
  } else {
    change = ((value - comparison) / Math.abs(comparison)) * 100;
    suffix = '%';
  }
  if (Math.abs(change) < 0.05) return unchanged;
  const up: boolean = change > 0;
  const rule: Polarity = polarity(measure);
  const tone: Tone = rule === 'neutral' ? 'neutral' : up === (rule === 'up-good') ? 'good' : 'bad';
  return { text: `${up ? '▲ up' : '▼ down'} ${trimmed(change)}${suffix}`, tone };
}

export interface TopRows {
  rows: ExploreRow[];
  other: ExploreRow | null;
  hiddenCount: number;
}

export function topWithOther(
  rows: ExploreRow[],
  n = 10,
  expandedOther = false,
  additive = true,
): TopRows {
  const hidden: ExploreRow[] = rows.filter((r, i) => i >= n && r.key !== null);
  if (hidden.length === 0) return { rows, other: null, hiddenCount: 0 };
  if (expandedOther) return { rows, other: null, hiddenCount: hidden.length };

  const sum = (pick: (r: ExploreRow) => number | null): number | null =>
    additive && hidden.every((r) => pick(r) !== null)
      ? hidden.reduce((total, r) => total + (pick(r) as number), 0)
      : null;
  return {
    rows: rows.filter((r, i) => i < n || r.key === null),
    other: {
      key: OTHER_KEY,
      label: `Other (${hidden.length} more)`,
      value: sum((r) => r.value),
      comparisonValue: sum((r) => r.comparisonValue),
      count: hidden.reduce((total, r) => total + r.count, 0),
    },
    hiddenCount: hidden.length,
  };
}

export function isTransactionsLinkable(
  filters: ExploreFilters,
  measure?: Measure,
): { ok: boolean; reason?: string } {
  const no = (reason: string): { ok: boolean; reason: string } => ({
    ok: false,
    reason: `${TRANSACTIONS_PAGE} ${reason}.`,
  });
  if (filters.accountIds.length > 1) return no('show several accounts at once');
  if (filters.noMerchant) return no('show only transactions without a merchant');
  if (filters.noTag) return no('show only transactions without a tag');
  if (measure === 'NET' || measure === 'SAVINGS_RATE')
    return no('show income and spending together');
  if (
    (filters.categoryId !== undefined && !filters.categoryName) ||
    (filters.merchantId !== undefined && !filters.merchantName)
  ) {
    return no('open a category or merchant it has no name for');
  }
  return { ok: true };
}

export function toTransactionsQuery(state: ExploreState): Params | null {
  if (!isTransactionsLinkable(state.filters, state.measure).ok) return null;
  const f: ExploreFilters = state.filters;
  const income: boolean =
    state.measure === 'INCOME' ||
    ((state.measure === 'COUNT' || state.measure === 'AVERAGE') && state.side === 'INCOME');
  const { startDate, endDate } = effectiveDates(state);
  const query: Params = { type: income ? 'INCOME' : 'EXPENSE', startDate, endDate };
  if (f.accountIds.length === 1) query['accountId'] = String(f.accountIds[0]);
  if (f.merchantName) query['merchant'] = f.merchantName;
  if (f.categoryName) query['categoryName'] = f.categoryName;
  if (f.uncategorized) query['categoryName'] = 'null';
  if (f.tagId !== undefined) query['tagId'] = String(f.tagId);
  if (f.minAmount !== undefined) query['minAmount'] = String(f.minAmount);
  if (f.maxAmount !== undefined) query['maxAmount'] = String(f.maxAmount);
  return query;
}

export interface StartView {
  key: string;
  label: string;
  state: Partial<ExploreState>;
}

export const startViews: StartView[] = [
  {
    key: 'top-merchants',
    label: 'Top merchants',
    state: { measure: 'SPENDING', groupBy: 'MERCHANT' },
  },
  {
    key: 'monthly-cash-flow',
    label: 'Monthly cash flow',
    state: { measure: 'NET', groupBy: 'MONTH', compare: 'PREVIOUS_PERIOD' },
  },
  {
    key: 'biggest-movers',
    label: 'Biggest movers',
    state: {
      measure: 'SPENDING',
      groupBy: 'CATEGORY',
      compare: 'SAME_DAYS_LAST_YEAR',
      sort: 'change',
    },
  },
  {
    key: 'uncategorized',
    label: 'Uncategorized',
    state: {
      measure: 'SPENDING',
      groupBy: 'MERCHANT',
      filters: { accountIds: [], uncategorized: true },
    },
  },
];

export function applyStartView(state: ExploreState, view: StartView): ExploreState {
  return {
    ...state,
    measure: 'SPENDING',
    side: 'SPENDING',
    groupBy: 'CATEGORY',
    compare: 'NONE',
    sort: 'value',
    ...view.state,
    filters: { accountIds: [], ...view.state.filters },
    drill: [],
    leaf: false,
    period: null,
  };
}

export interface RangePreset {
  key: string;
  label: string;
  startDate: string;
  endDate: string;
}

export function rangePresets(today: Date = new Date()): RangePreset[] {
  const y: number = today.getFullYear();
  const m: number = today.getMonth();
  const d: number = today.getDate();
  const quarterStart: number = Math.floor(m / 3) * 3;
  const preset = (key: string, label: string, start: Date, end: Date): RangePreset => ({
    key,
    label,
    startDate: toLocalDateString(start),
    endDate: toLocalDateString(end),
  });
  return [
    preset('this-month', 'This month', new Date(y, m, 1), new Date(y, m + 1, 0)),
    preset('last-month', 'Last month', new Date(y, m - 1, 1), new Date(y, m, 0)),
    preset(
      'this-quarter',
      'This quarter',
      new Date(y, quarterStart, 1),
      new Date(y, quarterStart + 3, 0),
    ),
    preset('this-year', 'This year', new Date(y, 0, 1), new Date(y, 11, 31)),
    preset('last-12-months', 'Last 12 months', new Date(y - 1, m, d + 1), today),
    preset('all-time', 'All time', new Date(2000, 0, 1), today),
  ];
}

const MONEY = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const WHOLE = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

export function formatMeasure(measure: Measure, value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  switch (measure) {
    case 'SAVINGS_RATE':
      return `${trimmed(value).replace(/^/, value < 0 ? '-' : '')}%`;
    case 'COUNT':
      return WHOLE.format(value);
    default:
      return MONEY.format(value);
  }
}

export const isAdditive = (measure: Measure): boolean =>
  measure !== 'SAVINGS_RATE' && measure !== 'AVERAGE';

export type Granularity = 'day' | 'week' | 'month';

export function trendGranularity(trend: ExploreTrend | null): Granularity {
  return trend?.granularity ?? granularityOf((trend?.current ?? []).map((b) => b.start));
}

export function granularityOf(starts: string[]): Granularity {
  if (starts.length < 2) {
    return starts.length === 1 && !starts[0].endsWith('-01') ? 'day' : 'month';
  }
  const gap: number = Math.round(
    (fromLocalDateString(starts[1]).getTime() - fromLocalDateString(starts[0]).getTime()) /
      86_400_000,
  );
  return gap <= 1 ? 'day' : gap <= 7 ? 'week' : 'month';
}

export function bucketLabel(start: string, granularity: Granularity): string {
  const date: Date = fromLocalDateString(start);
  const format = (options: Intl.DateTimeFormatOptions): string =>
    date.toLocaleDateString('en-US', options);
  switch (granularity) {
    case 'day':
      return format({ month: 'short', day: 'numeric' });
    case 'week':
      return `Week of ${format({ month: 'short', day: 'numeric' })}`;
    default:
      return format({ month: 'short', year: 'numeric' });
  }
}

const SHORT_DAY: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' };

export function rangeText(startDate: string, endDate: string, today: Date = new Date()): string {
  const last: string = endDate > toLocalDateString(today) ? toLocalDateString(today) : endDate;
  const from: Date = fromLocalDateString(startDate);
  const to: Date = fromLocalDateString(last);
  const withYear = (d: Date): string =>
    d.toLocaleDateString('en-US', { ...SHORT_DAY, year: 'numeric' });
  const sameYear: boolean = from.getFullYear() === to.getFullYear();
  const fromText: string = sameYear ? from.toLocaleDateString('en-US', SHORT_DAY) : withYear(from);
  return `${fromText} to ${withYear(to)}`;
}

export function rootCrumb(measure: Measure, side: Side): string {
  const looksAt: Side | null =
    measure === 'INCOME'
      ? 'INCOME'
      : measure === 'SPENDING'
        ? 'SPENDING'
        : measure === 'COUNT' || measure === 'AVERAGE'
          ? side
          : null;
  if (looksAt === null) return 'All activity';
  return looksAt === 'INCOME' ? 'All income' : 'All spending';
}

export function biggestRow(rows: ExploreRow[], compare: Compare): ExploreRow | null {
  if (compare === 'NONE') return rows[0] ?? null;
  let best: ExploreRow | null = null;
  let bestDelta = 0;
  for (const row of rows) {
    const delta: number = (row.value ?? 0) - (row.comparisonValue ?? 0);
    if (row.comparisonValue !== null && delta > bestDelta) {
      best = row;
      bestDelta = delta;
    }
  }
  return best;
}

function stepHolds(step: DrillStep, state: ExploreState): boolean {
  const f: ExploreFilters = state.filters;
  switch (step.filterKey) {
    case 'categoryId':
      return f.categoryId === step.value;
    case 'merchantId':
      return f.merchantId === step.value;
    case 'tagId':
      return f.tagId === step.value;
    case 'accountIds':
      return f.accountIds.length === 1 && f.accountIds[0] === step.value;
    case 'uncategorized':
    case 'noMerchant':
    case 'noTag':
      return f[step.filterKey] === true;
    default:
      return state.period !== null;
  }
}

export function reconcileDrill(state: ExploreState): ExploreState {
  const latest = new Map<DrillFilterKey, DrillStep>();
  state.drill.forEach((step: DrillStep) => latest.set(step.filterKey, step));
  const drill: DrillStep[] = state.drill.filter((step: DrillStep) =>
    stepHolds(latest.get(step.filterKey) as DrillStep, state),
  );
  return drill.length === state.drill.length ? state : { ...state, drill };
}

export function hydrateState(
  params: Params,
  today: Date = new Date(),
): { state: ExploreState; note: string | null } {
  const { state, note } = fromQueryParams(params, today);
  const reconciled: ExploreState = reconcileDrill(state);
  if (reconciled === state) return { state, note };
  const dropped = 'Part of the drill path in this link had no matching filter, so it was dropped.';
  return { state: reconciled, note: note ? `${note} ${dropped}` : dropped };
}
