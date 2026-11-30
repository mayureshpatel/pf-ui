import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  InputSignal,
  Signal,
} from '@angular/core';
import { FormatCurrencyPipe } from '@shared/pipes/format-currency.pipe';
import { AccountTotals } from '../../utils/account-totals';

@Component({
  selector: 'app-account-overview',
  standalone: true,
  imports: [FormatCurrencyPipe],
  templateUrl: './account-overview.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountOverviewComponent {
  readonly totals: InputSignal<AccountTotals> = input.required<AccountTotals>();

  private readonly currency: FormatCurrencyPipe = new FormatCurrencyPipe();

  readonly assetsShare: Signal<number> = computed((): number => {
    const assets: number = Math.max(this.totals().assets, 0);
    const liabilities: number = Math.max(this.totals().liabilities, 0);
    const sum: number = assets + liabilities;
    return sum > 0 ? Math.round((assets / sum) * 1000) / 10 : 0;
  });

  readonly liabilitiesShare: Signal<number> = computed((): number => {
    const sum: number = Math.max(this.totals().assets, 0) + Math.max(this.totals().liabilities, 0);
    return sum > 0 ? Math.round((100 - this.assetsShare()) * 10) / 10 : 0;
  });

  readonly barLabel: Signal<string> = computed(
    (): string =>
      `Assets ${this.currency.transform(this.totals().assets)}, liabilities ${this.currency.transform(this.totals().liabilities)}`,
  );
}
