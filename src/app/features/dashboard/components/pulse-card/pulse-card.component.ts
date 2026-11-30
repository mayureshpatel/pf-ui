import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  InputSignal,
  Signal,
} from '@angular/core';
import { CommonModule, formatCurrency } from '@angular/common';
import { Params, RouterLink } from '@angular/router';
import { CardModule } from 'primeng/card';

@Component({
  selector: 'app-pulse-card',
  standalone: true,
  imports: [CommonModule, CardModule, RouterLink],
  templateUrl: './pulse-card.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PulseCardComponent {
  readonly title: InputSignal<string> = input.required<string>();

  readonly value: InputSignal<number> = input.required<number>();

  readonly previousValue: InputSignal<number> = input.required<number>();

  readonly type: InputSignal<'currency' | 'percent'> = input<'currency' | 'percent'>('currency');

  readonly inverseTrend: InputSignal<boolean> = input<boolean>(false);

  readonly link: InputSignal<Params | null> = input<Params | null>(null);

  readonly color: InputSignal<string | null> = input<string | null>(null);

  readonly formattedValue: Signal<string> = computed((): string => {
    if (this.type() === 'percent') {
      return `${this.value().toFixed(1)}%`;
    }
    return formatCurrency(this.value(), 'en-US', '$', '1.2-2');
  });

  readonly trend: Signal<number> = computed((): number => {
    const prev: number = this.previousValue();
    if (prev === 0) {
      return 0;
    }

    return ((this.value() - prev) / Math.abs(prev)) * 100;
  });

  private static readonly FLAT_BELOW = 0.05;

  readonly isFlat: Signal<boolean> = computed(
    (): boolean => Math.abs(this.trend()) < PulseCardComponent.FLAT_BELOW,
  );

  readonly trendLabel: Signal<string> = computed((): string => {
    const size: number = Math.abs(this.trend());
    if (size < 1) {
      return size.toFixed(1);
    }
    return size < 100 ? Math.min(Math.round(size), 99).toString() : size.toFixed(0);
  });

  readonly changeLabel: Signal<string> = computed((): string => {
    if (this.type() === 'percent') {
      return '';
    }
    return formatCurrency(Math.abs(this.value() - this.previousValue()), 'en-US', '$', '1.2-2');
  });

  readonly hasComparison: Signal<boolean> = computed((): boolean => this.previousValue() !== 0);

  readonly previousLabel: Signal<string> = computed((): string => {
    if (this.type() === 'percent') {
      return `${this.previousValue().toFixed(1)}%`;
    }
    return formatCurrency(this.previousValue(), 'en-US', '$', '1.2-2');
  });

  readonly trendStyles = computed(() => {
    const t: number = this.trend();
    if (this.isFlat()) {
      return 'text-muted-color';
    }

    const isPositive: boolean = t > 0;
    const isGood: boolean = this.inverseTrend() ? !isPositive : isPositive;

    return isGood ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400';
  });

  readonly trendIcon: Signal<string> = computed((): string => {
    const t: number = this.trend();
    if (this.isFlat()) {
      return 'pi pi-minus';
    }
    return t > 0 ? 'pi pi-arrow-up' : 'pi pi-arrow-down';
  });

  protected readonly Math = Math;
}
