import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  InputSignal,
  Signal,
} from '@angular/core';
import { AccountSnapshot } from '@models/account.model';
import { DatePipe } from '@angular/common';
import { FormatCurrencyPipe } from '@shared/pipes/format-currency.pipe';
import { LoanPosition, loanPositionFromSnapshot } from '../../utils/loan-balance';

@Component({
  selector: 'app-account-balance-history',
  standalone: true,
  imports: [DatePipe, FormatCurrencyPipe],
  templateUrl: './account-balance-history.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountBalanceHistoryComponent {
  readonly entries: InputSignal<AccountSnapshot[]> = input.required<AccountSnapshot[]>();
  readonly currencyCode: InputSignal<string> = input<string>('USD');
  readonly isLoan: InputSignal<boolean> = input<boolean>(false);

  readonly sorted: Signal<AccountSnapshot[]> = computed((): AccountSnapshot[] =>
    [...this.entries()].sort(
      (a: AccountSnapshot, b: AccountSnapshot): number =>
        b.snapshotDate.localeCompare(a.snapshotDate) || b.id - a.id,
    ),
  );

  abs(value: number): number {
    return Math.abs(value);
  }

  loanPosition(balance: number): LoanPosition {
    return loanPositionFromSnapshot(balance);
  }
}
