import { Params } from '@angular/router';
import {
  NetWorthGroup,
  NetWorthMeasure,
  NetWorthMoved,
  NetWorthPoint,
} from '../models/reports.model';
import { defaultState, toQueryParams } from './explore-state';
import { NetWorthState } from './net-worth-state';

export type ChangeTone = 'good' | 'bad' | 'neutral';

const WHOLE_DOLLARS = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});
const MONTH_NAMES: string[] = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function percent(value: number): string {
  return `${Number(Math.abs(value).toFixed(1))}%`;
}

export function changeForGroup(group: NetWorthGroup): { text: string; tone: ChangeTone } {
  const baseline: number = group.comparisonBalance ?? group.previousBalance;
  const diff: number = group.balance - baseline;
  if (diff === 0) return { text: 'no change', tone: 'neutral' };
  const debt: boolean = group.kind === 'DEBT';
  const grew: boolean = debt ? diff < 0 : diff > 0;
  const arrow: string = grew ? '▲' : '▼';
  const word = `${debt ? 'debt ' : ''}${grew ? 'up' : 'down'}`;
  const size: string =
    baseline === 0 ? WHOLE_DOLLARS.format(Math.abs(diff)) : percent((diff / baseline) * 100);
  return {
    text: `${arrow} ${word} ${size}`,
    tone: debt ? (grew ? 'bad' : 'good') : grew ? 'good' : 'bad',
  };
}

export function debtPaidDownText(decrease: number): string {
  if (decrease === 0) return 'no change';
  return decrease > 0
    ? `paid down ${WHOLE_DOLLARS.format(decrease)}`
    : `owe ${WHOLE_DOLLARS.format(-decrease)} more`;
}

export function monthsCoveredText(months: number | null): string {
  if (months === null) return 'Not enough spending history';
  const rounded: number = Math.round(months * 10) / 10;
  return `covers ${rounded === 1 ? '1 month' : `${rounded.toFixed(1)} months`} of spending`;
}

export function movedRows(moved: NetWorthMoved): { label: string; amount: number }[] {
  return [
    { label: 'Saved: income minus spending', amount: moved.saved },
    { label: 'Everything else (market moves, interest, corrections)', amount: moved.other },
    { label: 'Total change', amount: moved.change },
  ];
}

export function pointMonth(date: string): string {
  return date.slice(0, 7);
}

export function chartData(
  points: NetWorthPoint[],
  measure: NetWorthMeasure,
): { labels: string[]; assets: number[]; debts: number[]; netWorth: number[] } {
  const years = new Set<string>(points.map((p) => p.date.slice(0, 4)));
  const labels: string[] = points.map((p) => {
    const name: string = MONTH_NAMES[Number(p.date.slice(5, 7)) - 1];
    return years.size > 1 ? `${name} '${p.date.slice(2, 4)}` : name;
  });
  return {
    labels,
    assets: measure === 'DEBTS' ? [] : points.map((p) => p.assets),
    debts: measure === 'ASSETS' ? [] : points.map((p) => -p.debts),
    netWorth: measure === 'NET_WORTH' ? points.map((p) => p.netWorth) : [],
  };
}

const round1 = (value: number): number => Number(value.toFixed(1));

export function sparkline(series: (number | null)[], width = 80, height = 24): string {
  const values: number[] = series.filter((v): v is number => v !== null);
  if (values.length < 2) return '';
  const min: number = Math.min(...values);
  const max: number = Math.max(...values);
  const step: number = series.length > 1 ? width / (series.length - 1) : 0;
  const y = (v: number): number =>
    max === min ? height / 2 : height - ((v - min) / (max - min)) * height;
  const segments: string[][] = [];
  let current: string[] = [];
  series.forEach((value, i) => {
    if (value === null) {
      if (current.length) segments.push(current);
      current = [];
      return;
    }
    current.push(`${current.length === 0 ? 'M' : 'L'}${round1(i * step)},${round1(y(value))}`);
  });
  if (current.length) segments.push(current);
  return segments
    .filter((segment) => segment.length >= 2)
    .map((segment) => segment.join(' '))
    .join(' ');
}

export function accountExplorerQuery(
  account: NetWorthGroup,
  state: NetWorthState,
  today: Date = new Date(),
): Params {
  return toQueryParams({
    ...defaultState(today),
    startDate: state.startDate,
    endDate: state.endDate,
    rangeLabel: state.rangeLabel,
    filters: { accountIds: [Number(account.key)] },
  });
}

export function accountsQuery(accountId: number): Params {
  return { accountId };
}

export function shareOfAssets(group: NetWorthGroup, totalAssets: number): number {
  if (group.kind === 'DEBT' || totalAssets <= 0) return 0;
  return Math.min(100, Math.max(0, (group.balance / totalAssets) * 100));
}
