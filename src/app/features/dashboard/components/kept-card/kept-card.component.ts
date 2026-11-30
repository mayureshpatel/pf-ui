import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  InputSignal,
  Signal,
} from '@angular/core';
import { CardModule } from 'primeng/card';
import { FormatCurrencyPipe } from '@shared/pipes/format-currency.pipe';

const toCents = (value: number): number => Math.round(value * 100) / 100;

@Component({
  selector: 'app-kept-card',
  standalone: true,
  imports: [CardModule, FormatCurrencyPipe],
  templateUrl: './kept-card.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class KeptCardComponent {
  readonly income: InputSignal<number> = input.required<number>();

  readonly expense: InputSignal<number> = input.required<number>();

  readonly previousIncome: InputSignal<number> = input.required<number>();

  readonly previousExpense: InputSignal<number> = input.required<number>();

  readonly savingsRate: InputSignal<number> = input.required<number>();

  readonly kept: Signal<number> = computed((): number => toCents(this.income() - this.expense()));

  readonly isNegative: Signal<boolean> = computed((): boolean => this.kept() < 0);

  readonly change: Signal<number> = computed((): number =>
    toCents(this.kept() - (this.previousIncome() - this.previousExpense())),
  );

  readonly changeAmount: Signal<number> = computed((): number => Math.abs(this.change()));

  readonly rateLabel: Signal<string> = computed((): string =>
    this.income() > 0 ? `${this.savingsRate().toFixed(1)}% of income` : 'No income',
  );

  readonly barWidth: Signal<number> = computed((): number =>
    this.income() > 0 ? Math.min(Math.max(this.savingsRate(), 0), 100) : 0,
  );
}
