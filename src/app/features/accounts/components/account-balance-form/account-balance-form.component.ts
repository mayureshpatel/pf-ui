import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  InputSignal,
  OnInit,
  output,
  OutputEmitterRef,
  Signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { DatePicker } from 'primeng/datepicker';
import { InputNumberModule } from 'primeng/inputnumber';
import { Account, BalanceEntryRequest, LOAN_TYPE_CODE } from '@models/account.model';
import { loanPositionFromAccount } from '../../utils/loan-balance';
import { FormatCurrencyPipe } from '@shared/pipes/format-currency.pipe';
import { toLocalDateString } from '@shared/utils/transaction.utils';
import { toCents } from '../../utils/account-totals';

function startOfToday(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

@Component({
  selector: 'app-account-balance-form',
  standalone: true,
  imports: [ReactiveFormsModule, InputNumberModule, DatePicker, FormatCurrencyPipe],
  templateUrl: './account-balance-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountBalanceFormComponent implements OnInit {
  readonly account: InputSignal<Account> = input.required<Account>();
  readonly saving: InputSignal<boolean> = input<boolean>(false);

  readonly recorded: OutputEmitterRef<BalanceEntryRequest> = output<BalanceEntryRequest>();

  readonly maxDate: Date = startOfToday();

  readonly isLoan: Signal<boolean> = computed(
    (): boolean => this.account().type.code === LOAN_TYPE_CODE,
  );

  form = new FormGroup({
    balance: new FormControl<number | null>(null, { validators: [Validators.required] }),
    asOfDate: new FormControl<Date | null>(startOfToday(), { validators: [Validators.required] }),
  });

  private readonly formValue = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });

  readonly shownBalance: Signal<number> = computed((): number =>
    this.isLoan()
      ? loanPositionFromAccount(this.account().currentBalance).amount
      : this.account().currentBalance,
  );

  balanceInvalid(): boolean {
    const control = this.form.controls.balance;
    return control.invalid && (control.touched || !!control.errors?.['min']);
  }

  balanceDescribedBy(): string | undefined {
    const control = this.form.controls.balance;
    if (control.errors?.['min']) return 'balance-min-error';
    return this.balanceInvalid() ? 'balance-error' : undefined;
  }

  readonly unchanged: Signal<boolean> = computed((): boolean => {
    const typed: number | null | undefined = this.formValue().balance;
    return typed !== null && typed !== undefined && toCents(typed) === toCents(this.shownBalance());
  });

  private filledFor: number | null = null;

  constructor() {
    effect((): void => {
      const id: number = this.account().id;
      untracked((): void => this.fill(id, this.isLoan()));
    });
  }

  ngOnInit(): void {
    this.fill(this.account().id, this.isLoan());
  }

  private fill(id: number, loan: boolean): void {
    const validators: ValidatorFn[] = [Validators.required];
    if (loan) validators.push(Validators.min(0));
    this.form.controls.balance.setValidators(validators);
    if (id !== this.filledFor) {
      this.filledFor = id;
      this.form.reset({ balance: null, asOfDate: startOfToday() });
    }
    this.form.controls.balance.updateValueAndValidity({ emitEvent: false });
  }

  onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Enter') this.submit();
  }

  submit(): void {
    if (this.saving()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { balance, asOfDate } = this.form.getRawValue();
    this.recorded.emit({
      accountId: this.account().id,
      balance: balance!,
      asOfDate: toLocalDateString(asOfDate!),
      version: this.account().version,
    });
  }
}
