import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  OnInit,
  inject,
  input,
  InputSignal,
  output,
  OutputEmitterRef,
  Signal,
  signal,
  untracked,
  WritableSignal,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { InputNumberModule } from 'primeng/inputnumber';
import { MessageModule } from 'primeng/message';
import { Account, AccountReconcileRequest } from '@models/account.model';
import { AccountApiService } from '@features/accounts/services/account-api.service';
import { PageSave } from '@core/services/page-save';
import { FormatCurrencyPipe } from '@shared/pipes/format-currency.pipe';
import { toCents } from '../../utils/account-totals';

@Component({
  selector: 'app-account-reconcile-form',
  standalone: true,
  imports: [ReactiveFormsModule, InputNumberModule, MessageModule, FormatCurrencyPipe],
  templateUrl: './account-reconcile-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountReconcileFormComponent implements OnInit {
  private readonly accountService: AccountApiService = inject(AccountApiService);

  account: InputSignal<Account> = input.required<Account>();

  reconciled: OutputEmitterRef<{ adjustment: number }> = output<{ adjustment: number }>();

  reloadRequested: OutputEmitterRef<void> = output<void>();

  private readonly changes: PageSave = new PageSave();
  readonly saving: Signal<boolean> = this.changes.saving;

  errorMessage: WritableSignal<string | null> = signal<string | null>(null);

  form = new FormGroup({
    targetBalance: new FormControl<number | null>(null, {
      validators: [Validators.required],
    }),
  });

  private readonly formValue = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });

  readonly liability: Signal<boolean> = computed(
    (): boolean => this.account().type?.isAsset === false,
  );

  private readonly target: Signal<number | null> = computed((): number | null => {
    const typed: number | null | undefined = this.formValue().targetBalance;
    if (typed === null || typed === undefined) return null;
    return this.liability() ? -typed : typed;
  });

  difference: Signal<number> = computed((): number => {
    const target: number | null = this.target();
    if (target === null) return 0;
    return toCents(target - this.account().currentBalance);
  });

  balanced: Signal<boolean> = computed((): boolean => {
    return this.target() !== null && this.difference() === 0;
  });

  private readonly accountId: Signal<number> = computed((): number => this.account().id);

  private filledFor: string | null = null;

  constructor() {
    effect((): void => {
      const key = String(this.accountId());
      if (key === this.filledFor) return;
      untracked((): void => this.fill(key));
    });
  }

  ngOnInit(): void {
    const key = String(this.accountId());
    if (key !== this.filledFor) this.fill(key);
  }

  private fill(key: string): void {
    this.filledFor = key;
    this.form.reset();
    this.errorMessage.set(null);
  }

  onBalanceKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      this.submit();
    }
  }

  submit(): void {
    if (this.saving()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    if (this.balanced()) return;

    const target: number = this.target()!;
    const adjustment: number = this.difference();
    this.errorMessage.set(null);

    const request: AccountReconcileRequest = {
      accountId: this.account().id,
      newBalance: target,
      version: this.account().version,
    };

    this.changes.run(() => this.accountService.reconcile(request), {
      success: 'Account reconciled successfully',
      fallback: 'Failed to reconcile account',
      onDone: (): void => {
        this.form.markAsPristine();
        this.reconciled.emit({ adjustment });
      },
      onFail: (_error: HttpErrorResponse, message: string): boolean => {
        this.errorMessage.set(message);
        this.reloadRequested.emit();
        return true;
      },
    });
  }
}
