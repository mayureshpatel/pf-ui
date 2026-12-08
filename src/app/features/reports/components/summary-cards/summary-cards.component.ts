import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  InputSignal,
  Signal,
} from '@angular/core';
import { Compare, ExploreResult, ExploreRow, Measure } from '../../models/reports.model';
import {
  changeText,
  formatMeasure,
  isAdditive,
  MEASURE_LABELS,
  refundBreakdown,
  shareBase,
  Tone,
} from '../../utils/explore-helpers';

interface Change {
  text: string;
  tone: Tone;
}

const SHARE_OF: Partial<Record<Measure, string>> = {
  SPENDING: 'spending',
  INCOME: 'income',
  COUNT: 'transactions',
};

@Component({
  selector: 'app-summary-cards',
  standalone: true,
  templateUrl: './summary-cards.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SummaryCardsComponent {
  readonly result: InputSignal<ExploreResult> = input.required<ExploreResult>();
  readonly measure: InputSignal<Measure> = input.required<Measure>();
  readonly compare: InputSignal<Compare> = input.required<Compare>();
  readonly biggest: InputSignal<ExploreRow | null> = input.required<ExploreRow | null>();

  readonly leaf: InputSignal<boolean> = input<boolean>(false);
  readonly loading: InputSignal<boolean> = input<boolean>(false);
  protected readonly showBiggest: Signal<boolean> = computed(
    (): boolean => !this.leaf() && this.measure() !== 'SAVINGS_RATE',
  );

  protected readonly measureLabel: Signal<string> = computed(
    (): string => MEASURE_LABELS[this.measure()],
  );
  protected readonly totalText: Signal<string> = computed((): string =>
    formatMeasure(this.measure(), this.result().total),
  );

  protected readonly breakdown: Signal<string | null> = computed((): string | null =>
    refundBreakdown(this.measure(), this.result().total, this.result().refunded),
  );

  protected readonly totalChange: Signal<Change | null> = computed((): Change | null => {
    const result: ExploreResult = this.result();
    if (this.compare() === 'NONE' || result.comparisonTotal === null) return null;
    return changeText(result.total, result.comparisonTotal, this.measure());
  });
  protected readonly comparisonLabel: Signal<string> = computed(
    (): string => this.result().comparisonLabel ?? 'the earlier period',
  );

  protected readonly noSavingsRate: Signal<boolean> = computed(
    (): boolean => this.measure() === 'SAVINGS_RATE' && this.result().total === null,
  );

  protected readonly comparing: Signal<boolean> = computed(
    (): boolean => this.compare() !== 'NONE',
  );
  protected readonly biggestTitle: Signal<string> = computed((): string =>
    this.comparing() ? 'Biggest increase' : 'Biggest group',
  );

  protected readonly biggestDetail: Signal<string> = computed((): string => {
    const row: ExploreRow | null = this.biggest();
    if (!row || row.value === null) return '';
    const measure: Measure = this.measure();
    if (this.comparing()) {
      const delta: number = row.value - (row.comparisonValue ?? 0);
      return `${delta < 0 ? '-' : '+'}${formatMeasure(measure, Math.abs(delta))}`;
    }
    const total: number | null = this.result().total;
    const noun: string | undefined = SHARE_OF[measure];
    const base: number =
      measure === 'SPENDING'
        ? shareBase(
            total,
            this.result().rows.map((r: ExploreRow) => r.value),
          )
        : (total ?? 0);
    return total && total > 0 && row.value > 0 && noun && isAdditive(measure)
      ? `${Math.round((row.value / base) * 100)}% of ${noun}`
      : formatMeasure(measure, row.value);
  });
  protected readonly biggestChange: Signal<Change | null> = computed((): Change | null => {
    const row: ExploreRow | null = this.biggest();
    return this.comparing() && row
      ? changeText(row.value, row.comparisonValue, this.measure())
      : null;
  });

  protected toneClass(tone: Tone): string {
    return tone === 'bad'
      ? 'text-amber-700 dark:text-amber-400'
      : tone === 'good'
        ? 'text-primary-700 dark:text-primary-400'
        : 'text-muted-color';
  }

  protected readonly countText: Signal<string> = computed((): string => {
    const count: number = this.result().totalCount;
    return `${count.toLocaleString('en-US')} ${count === 1 ? 'transaction' : 'transactions'}`;
  });
  protected readonly averageText: Signal<string | null> = computed((): string | null => {
    const { total, totalCount, refunded, refundCount } = this.result();
    const measure: Measure = this.measure();
    if ((measure !== 'SPENDING' && measure !== 'INCOME') || total === null || totalCount === 0) {
      return null;
    }
    if (measure === 'INCOME') return formatMeasure(measure, total / totalCount);
    const purchases: number = totalCount - (refundCount ?? 0);
    return purchases > 0 ? formatMeasure(measure, (total + (refunded ?? 0)) / purchases) : null;
  });
}
