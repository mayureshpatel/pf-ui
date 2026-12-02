import {
  ChangeDetectionStrategy,
  Component,
  input,
  InputSignal,
  output,
  OutputEmitterRef,
} from '@angular/core';
import { CurrencyPipe } from '@angular/common';
import { RecurringTransaction } from '@models/recurring.model';
import { RecurringTotals, nextDateOf, shortDate } from '../../utils/recurring-helpers';

@Component({
  selector: 'app-recurring-overview',
  standalone: true,
  imports: [CurrencyPipe],
  templateUrl: './recurring-overview.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecurringOverviewComponent {
  readonly totals: InputSignal<RecurringTotals> = input.required<RecurringTotals>();
  readonly comingUp: InputSignal<RecurringTransaction[]> = input.required<RecurringTransaction[]>();
  readonly priceChanges: InputSignal<RecurringTransaction[]> =
    input.required<RecurringTransaction[]>();
  readonly patternCount: InputSignal<number> = input.required<number>();
  readonly pausedCount: InputSignal<number> = input<number>(0);

  readonly openItem: OutputEmitterRef<RecurringTransaction> = output<RecurringTransaction>();
  readonly reviewPatterns: OutputEmitterRef<void> = output<void>();

  sinceOf(item: RecurringTransaction): string {
    return item.priceChange ? shortDate(item.priceChange.since) : '';
  }

  dateOf(item: RecurringTransaction): string {
    return shortDate(nextDateOf(item));
  }

  servicesLabel(count: number): string {
    return count === 1 ? '1 service' : `${count} services`;
  }
}
