import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  InputSignal,
  output,
  OutputEmitterRef,
  Signal,
} from '@angular/core';
import { SkeletonModule } from 'primeng/skeleton';
import { FormatCurrencyPipe } from '@shared/pipes/format-currency.pipe';
import { BudgetTotals } from '../../utils/budget-helpers';

@Component({
  selector: 'app-budget-overview',
  standalone: true,
  imports: [FormatCurrencyPipe, SkeletonModule],
  templateUrl: './budget-overview.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BudgetOverviewComponent {
  readonly totals: InputSignal<BudgetTotals> = input.required<BudgetTotals>();
  readonly monthLabel: InputSignal<string> = input.required<string>();
  readonly canCopy: InputSignal<boolean> = input.required<boolean>();
  readonly loading: InputSignal<boolean> = input<boolean>(false);

  readonly copyLimits: OutputEmitterRef<void> = output<void>();

  readonly spentWidth: Signal<number> = computed((): number => {
    const { budgeted, spent } = this.totals();
    return budgeted > 0 ? Math.min(Math.round((spent / budgeted) * 1000) / 10, 100) : 0;
  });

  readonly barLabel: Signal<string> = computed((): string => {
    const money = (n: number): string =>
      new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);
    return `Spent ${money(this.totals().spent)} of ${money(this.totals().budgeted)} budgeted`;
  });
}
