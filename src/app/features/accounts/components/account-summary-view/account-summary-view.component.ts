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
import { Account, AccountSnapshot, LOAN_TYPE_CODE } from '@models/account.model';
import { FormatCurrencyPipe } from '@shared/pipes/format-currency.pipe';
import { AccountBalanceHistoryComponent } from '../account-balance-history/account-balance-history.component';
import { bankLabel } from '../../utils/account-totals';
import { loanPositionFromAccount } from '../../utils/loan-balance';

@Component({
  selector: 'app-account-summary-view',
  standalone: true,
  imports: [FormatCurrencyPipe, AccountBalanceHistoryComponent],
  templateUrl: './account-summary-view.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountSummaryViewComponent {
  readonly account: InputSignal<Account> = input.required<Account>();

  readonly history: InputSignal<AccountSnapshot[]> = input<AccountSnapshot[]>([]);

  readonly reconcile: OutputEmitterRef<void> = output<void>();
  readonly updateBalance: OutputEmitterRef<void> = output<void>();
  readonly viewTransactions: OutputEmitterRef<void> = output<void>();
  readonly edit: OutputEmitterRef<void> = output<void>();
  readonly delete: OutputEmitterRef<void> = output<void>();

  readonly isManual: Signal<boolean> = computed(
    (): boolean => this.account().balanceMode === 'MANUAL',
  );

  readonly isLoan: Signal<boolean> = computed(
    (): boolean => this.account().type.code === LOAN_TYPE_CODE,
  );

  readonly shownAmount: Signal<number> = computed((): number =>
    this.isLoan()
      ? loanPositionFromAccount(this.account().currentBalance).amount
      : Math.abs(this.account().currentBalance),
  );

  readonly signPrefix: Signal<string> = computed((): string =>
    !this.isLoan() && this.account().currentBalance < 0 ? '-' : '',
  );

  readonly subtitle: Signal<string> = computed((): string => {
    const a: Account = this.account();
    const bank: string = bankLabel(a.bank);
    return bank ? `${bank}, ${a.type.label}` : a.type.label;
  });
}
