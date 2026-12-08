import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  InputSignal,
  Signal,
} from '@angular/core';
import { CommonModule, formatDate } from '@angular/common';
import { CardModule } from 'primeng/card';
import { ChartModule } from 'primeng/chart';
import type { ChartData } from 'chart.js';
import { CashFlowTrend } from '@models/dashboard.model';
import { ThemeService } from '@core/services/theme.service';
import { CHART_PALETTE } from '@shared/utils/chart-palette';
import { FormatCurrencyPipe } from '@shared/pipes/format-currency.pipe';

export interface FocusMonth {
  month: number;
  year: number;
}

const DIMMED_ALPHA = '66';

interface TrendRow {
  month: number;
  year: number;
  label: string;
  income: number;
  expense: number;
  net: number;
}

@Component({
  selector: 'app-cash-flow-trend',
  standalone: true,
  imports: [CommonModule, CardModule, ChartModule, FormatCurrencyPipe],
  templateUrl: './cash-flow-trend.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CashFlowTrendComponent {
  readonly data: InputSignal<CashFlowTrend[]> = input.required<CashFlowTrend[]>();

  readonly focus: InputSignal<FocusMonth | null> = input<FocusMonth | null>(null);

  private readonly theme: ThemeService = inject(ThemeService);

  private readonly palette = computed(() =>
    this.theme.isDarkMode() ? CHART_PALETTE.dark : CHART_PALETTE.light,
  );

  private readonly shown: Signal<CashFlowTrend[]> = computed((): CashFlowTrend[] => {
    const all: CashFlowTrend[] = this.data();
    let end: number = all.length;
    while (end > 0 && all[end - 1].income === 0 && all[end - 1].expense === 0) {
      end--;
    }
    return all.slice(0, end);
  });

  readonly rows: Signal<TrendRow[]> = computed((): TrendRow[] =>
    this.shown().map((d: CashFlowTrend): TrendRow => ({
      month: d.month,
      year: d.year,
      label: formatDate(new Date(d.year, d.month - 1), 'MMM yy', 'en-US'),
      income: d.income,
      expense: d.expense,
      net: d.income - d.expense,
    })),
  );

  private readonly span: Signal<string | null> = computed((): string | null => {
    const rows: TrendRow[] = this.rows();
    if (rows.length === 0) {
      return null;
    }
    const name = (r: TrendRow): string =>
      formatDate(new Date(r.year, r.month - 1), 'MMM y', 'en-US');
    const first: string = name(rows[0]);
    const last: string = name(rows[rows.length - 1]);
    return first === last ? first : `${first} to ${last}`;
  });

  readonly scope: Signal<string> = computed((): string =>
    this.rows().length >= 12 || this.span() === null ? 'Last 12 months' : (this.span() as string),
  );

  readonly chartLabel: Signal<string> = computed((): string => {
    const covers: string = this.scope() === 'Last 12 months' ? 'the last 12 months' : this.scope();
    return `Bar chart of income and expenses for ${covers}. A table with the same figures follows.`;
  });

  private readonly focusIndex: Signal<number> = computed((): number => {
    const target: FocusMonth | null = this.focus();
    return target
      ? this.rows().findIndex(
          (r: TrendRow): boolean => r.month === target.month && r.year === target.year,
        )
      : -1;
  });

  readonly latest: Signal<TrendRow | null> = computed((): TrendRow | null => {
    const index: number = this.focusIndex();
    return index >= 0 ? this.rows()[index] : (this.rows().at(-1) ?? null);
  });

  readonly chartData: Signal<ChartData<'bar'>> = computed(() => {
    const trendData: CashFlowTrend[] = this.shown();
    const p = this.palette();
    const selected: number = this.focusIndex();
    const paint = (color: string): string | string[] =>
      selected < 0
        ? color
        : trendData.map((_: CashFlowTrend, i: number): string =>
            i === selected ? color : color + DIMMED_ALPHA,
          );

    const labels: string[] = trendData.map((d: CashFlowTrend): string => {
      const date = new Date(d.year, d.month - 1);
      return formatDate(date, 'MMM yy', 'en-US');
    });

    return {
      labels,
      datasets: [
        {
          label: 'Income',
          backgroundColor: paint(p.income),
          borderRadius: 6,
          data: trendData.map((d: CashFlowTrend): number => d.income),
        },
        {
          label: 'Expenses',
          backgroundColor: paint(p.expense),
          borderRadius: 6,
          data: trendData.map((d: CashFlowTrend): number => Math.max(d.expense, 0)),
        },
      ],
    };
  });

  readonly chartOptions = computed(() => {
    const p = this.palette();
    return {
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'top',
          align: 'end',
          labels: {
            usePointStyle: true,
            pointStyle: 'circle',
            padding: 20,
            font: { size: 12, weight: '700' },
            color: p.legend,
          },
        },
        tooltip: {
          backgroundColor: p.tooltip,
          padding: 12,
          titleFont: { size: 14, weight: 'bold' },
          bodyFont: { size: 13 },
          usePointStyle: true,
        },
      },
      scales: {
        x: {
          ticks: { color: p.text, font: { size: 12, weight: '600' } },
          grid: { display: false, drawBorder: false },
        },
        y: {
          beginAtZero: true,
          ticks: {
            color: p.text,
            font: { size: 12, family: 'monospace' },
            callback: (value: number): string => `$${value >= 1000 ? value / 1000 + 'k' : value}`,
          },
          grid: { color: p.grid, drawBorder: false },
        },
      },
    };
  });
}
