import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  OnInit,
  input,
  InputSignal,
  output,
  OutputEmitterRef,
  Signal,
  signal,
  untracked,
  WritableSignal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { InputNumberModule } from 'primeng/inputnumber';
import { MessageModule } from 'primeng/message';
import { DatePickerModule } from 'primeng/datepicker';
import {
  Account,
  AccountCreateRequest,
  AccountType,
  AccountUpdateRequest,
  BankName,
} from '@models/account.model';
import { FieldInvalidDirective } from '@shared/directives/field-invalid.directive';
import { focusFirstInvalid } from '@shared/utils/focus-first-invalid';
import { BankOption } from '@models/transaction.model';
import { fromLocalDateString, toLocalDateString } from '@shared/utils/transaction.utils';
import { FormatCurrencyPipe } from '@shared/pipes/format-currency.pipe';

@Component({
  selector: 'app-account-edit-form',
  imports: [
    CommonModule,
    ReactiveFormsModule,
    ButtonModule,
    InputTextModule,
    SelectModule,
    InputNumberModule,
    MessageModule,
    DatePickerModule,
    FormatCurrencyPipe,
    FieldInvalidDirective,
  ],
  templateUrl: './account-edit-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountEditFormComponent implements OnInit {
  account: InputSignal<Account | null> = input<Account | null>(null);
  accountTypes: InputSignal<AccountType[]> = input.required<AccountType[]>();
  saving: InputSignal<boolean> = input<boolean>(false);

  save: OutputEmitterRef<AccountUpdateRequest | AccountCreateRequest> = output<
    AccountUpdateRequest | AccountCreateRequest
  >();

  errorMessage: WritableSignal<string | null> = signal(null);

  private readonly attempted: WritableSignal<boolean> = signal(false);

  isEditMode: Signal<boolean> = computed((): boolean => this.account() !== null);

  bankOptions: BankOption[] = [
    {
      label: 'Standard CSV',
      value: BankName.STANDARD,
      description: 'Generic format (Date, Description, Amount, Type)',
    },
    {
      label: 'Capital One',
      value: BankName.CAPITAL_ONE,
      description: 'Capital One bank export format',
    },
    {
      label: 'Discover',
      value: BankName.DISCOVER,
      description: 'Discover credit card export format',
    },
    { label: 'Synovus', value: BankName.SYNOVUS, description: 'Synovus bank export format' },
    {
      label: 'Ally savings',
      value: BankName.ALLY,
      description: 'Ally savings account export format',
    },
    {
      label: 'Fidelity 401(k)',
      value: BankName.FIDELITY_RETIREMENT,
      description: 'Fidelity 401(k) history export format',
    },
    {
      label: 'Fidelity brokerage',
      value: BankName.FIDELITY_BROKERAGE,
      description: 'Fidelity brokerage (Roth IRA) activity export format',
    },
    {
      label: 'Universal CSV',
      value: BankName.UNIVERSAL,
      description: 'Auto-detect columns (Date, Amount, Description)',
    },
  ];

  readonly today: Date = new Date();

  private readonly defaultCurrency: string =
    Intl.NumberFormat().resolvedOptions().currency ?? 'USD';

  form = new FormGroup({
    id: new FormControl<number | null>({ value: null, disabled: true }),
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(100)],
    }),
    type: new FormControl<AccountType | null>(null, { validators: [Validators.required] }),
    currencyCode: new FormControl(
      { value: this.defaultCurrency, disabled: true },
      {
        nonNullable: true,
        validators: [Validators.required],
      },
    ),
    currentBalance: new FormControl(0, { nonNullable: true, validators: [Validators.required] }),
    bankName: new FormControl<BankName | null>(null),
    manualBalance: new FormControl(false, { nonNullable: true }),
    openedOn: new FormControl<Date | null>(null),
  });

  private readonly host: ElementRef<HTMLElement> = inject(ElementRef<HTMLElement>);

  private readonly status: Signal<string> = toSignal(this.form.statusChanges, {
    initialValue: this.form.status,
  });

  readonly valid: Signal<boolean> = computed((): boolean => this.status() === 'VALID');

  private readonly manualOn: Signal<boolean> = toSignal(
    this.form.controls.manualBalance.valueChanges,
    { initialValue: false },
  );

  switchingToTransactions: Signal<boolean> = computed(
    (): boolean => this.account()?.balanceMode === 'MANUAL' && !this.manualOn(),
  );

  private readonly accountId: Signal<number | null> = computed(
    (): number | null => this.account()?.id ?? null,
  );

  private filledFor: string | null = null;

  private readonly formKey: Signal<string> = computed((): string =>
    String(this.accountId() ?? 'new'),
  );

  constructor() {
    this.form.controls.type.valueChanges.pipe(takeUntilDestroyed()).subscribe((type): void => {
      if (!this.isEditMode() && type?.code === 'LOAN') {
        this.form.controls.manualBalance.setValue(true);
      }
    });

    effect((): void => {
      const key: string = this.formKey();
      if (key === this.filledFor) return;
      untracked((): void => this.fill(key));
    });
  }

  ngOnInit(): void {
    const key: string = this.formKey();
    if (key !== this.filledFor) this.fill(key);
  }

  private fill(key: string): void {
    this.filledFor = key;
    this.onShow();
  }

  typeInvalid(): boolean {
    const type = this.form.controls.type;
    return type.touched && type.invalid;
  }

  nameError(): boolean {
    const name = this.form.controls.name;
    return name.invalid && (this.attempted() || (name.touched && name.dirty));
  }

  submit(): void {
    this.onSubmit();
  }

  onSubmit(): void {
    if (this.form.invalid) {
      this.attempted.set(true);
      this.form.markAllAsTouched();
      focusFirstInvalid(this.host.nativeElement);
      return;
    }

    const rawValue = this.form.getRawValue();
    const selectedAccount: Account | null = this.account();

    if (selectedAccount) {
      const updateRequest: AccountUpdateRequest = {
        id: selectedAccount.id,
        name: rawValue.name,
        type: rawValue.type!.code,
        currencyCode: rawValue.currencyCode,
        bankName: rawValue.bankName ?? null,
        version: selectedAccount.version,
      };
      if (rawValue.manualBalance) {
        updateRequest.balanceMode = 'MANUAL';
      } else if (selectedAccount.balanceMode === 'MANUAL') {
        updateRequest.balanceMode = 'DERIVED';
      }

      if (rawValue.openedOn) updateRequest.openedOn = toLocalDateString(rawValue.openedOn);

      this.save.emit(updateRequest);
    } else {
      const createRequest: AccountCreateRequest = {
        name: rawValue.name,
        type: rawValue.type!.code,
        startingBalance: rawValue.currentBalance,
        currencyCode: rawValue.currencyCode,
        bankName: rawValue.bankName ?? null,
      };
      if (rawValue.manualBalance) createRequest.balanceMode = 'MANUAL';

      if (rawValue.openedOn) createRequest.openedOn = toLocalDateString(rawValue.openedOn);

      this.save.emit(createRequest);
    }
  }

  onShow(): void {
    this.form.reset();
    this.attempted.set(false);
    this.errorMessage.set(null);

    const account: Account | null = this.account();

    if (account) {
      this.form.patchValue({
        id: account.id,
        name: account.name,
        type: account.type,
        currencyCode: account.currency.code,
        currentBalance: account.currentBalance,
        bankName: account.bank,
        manualBalance: account.balanceMode === 'MANUAL',
        openedOn: account.openedOn ? fromLocalDateString(account.openedOn) : null,
      });
      this.form.controls.currentBalance.disable();
    } else {
      this.form.patchValue({
        id: null,
        name: '',
        type: null,
        currencyCode: this.defaultCurrency,
        currentBalance: 0,
        bankName: null,
        manualBalance: false,
        openedOn: null,
      });
      this.form.controls.currentBalance.enable();
    }
  }
}
