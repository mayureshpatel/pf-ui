import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  InputSignal,
  model,
  ModelSignal,
  output,
  OutputEmitterRef,
  signal,
  Signal,
  viewChild,
  WritableSignal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';

import { Merchant, MerchantCreateRequest, MerchantUpdateRequest } from '@models/merchant.model';
import { MerchantApiService } from '../../services/merchant-api.service';
import { ToastService } from '@core/services/toast.service';
import { AuthService } from '@core/auth/auth.service';
import { RestoreFocusOnHideDirective } from '@shared/directives/restore-focus-on-hide.directive';
import { focusFirstInvalid } from '@shared/utils/focus-first-invalid';

@Component({
  selector: 'app-merchant-form-dialog',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    DialogModule,
    ButtonModule,
    InputTextModule,
    MessageModule,
    RestoreFocusOnHideDirective,
  ],
  templateUrl: './merchant-form-dialog.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MerchantFormDialogComponent {
  private readonly dialogForm: Signal<ElementRef<HTMLElement> | undefined> =
    viewChild<ElementRef<HTMLElement>>('dialogForm');
  private readonly merchantApi: MerchantApiService = inject(MerchantApiService);
  private readonly toast: ToastService = inject(ToastService);
  private readonly authService: AuthService = inject(AuthService);

  readonly visible: ModelSignal<boolean> = model.required<boolean>();

  readonly merchant: InputSignal<Merchant | null> = input.required<Merchant | null>();

  readonly initialName: InputSignal<string | null> = input<string | null>(null);

  readonly save: OutputEmitterRef<Merchant> = output<Merchant>();

  readonly hidden: OutputEmitterRef<void> = output<void>();

  readonly saving: WritableSignal<boolean> = signal(false);

  readonly errorMessage: WritableSignal<string | null> = signal<string | null>(null);

  readonly isCreateMode: Signal<boolean> = computed((): boolean => this.merchant() === null);

  readonly dialogHeader: Signal<string> = computed((): string =>
    this.isCreateMode() ? 'Add merchant' : 'Edit merchant',
  );

  readonly form = new FormGroup({
    name: new FormControl<string>('', {
      nonNullable: true,
      validators: [Validators.required, notBlank, trimmedMaxLength],
    }),
    city: new FormControl<string>('', { nonNullable: true }),
    state: new FormControl<string>('', { nonNullable: true }),
    postalCode: new FormControl<string>('', { nonNullable: true }),
    country: new FormControl<string>('', { nonNullable: true }),
  });

  private readonly nameValue: Signal<string> = toSignal(this.form.controls.name.valueChanges, {
    initialValue: this.form.controls.name.value,
  });

  readonly nameError: Signal<string> = computed((): string => {
    this.nameValue();
    const errors: ValidationErrors | null = this.form.controls.name.errors;
    return errors?.['maxlength'] ? 'Name must be 255 characters or fewer' : 'A name is required';
  });

  onEnter(event: Event): void {
    if ((event as KeyboardEvent).isComposing) return;
    if (!(event.target instanceof HTMLInputElement)) return;
    event.preventDefault();
    this.onSubmit();
  }

  constructor() {
    effect((): void => {
      if (this.visible()) {
        const target: Merchant | null = this.merchant();
        this.form.reset({
          name: target?.name ?? this.initialName() ?? '',
          city: target?.city ?? '',
          state: target?.state ?? '',
          postalCode: target?.postalCode ?? '',
          country: target?.country ?? '',
        });
        this.errorMessage.set(null);
      }
    });
  }

  onHide(): void {
    this.visible.set(false);
  }

  onSubmit(): void {
    this.form.markAllAsTouched();

    if (this.form.invalid) {
      const formElement: HTMLElement | undefined = this.dialogForm()?.nativeElement;
      if (formElement) focusFirstInvalid(formElement);
      return;
    }
    if (this.saving()) {
      return;
    }

    this.saving.set(true);
    this.errorMessage.set(null);

    const raw = this.form.getRawValue();
    const city = blankToUndefined(raw.city);
    const state = blankToUndefined(raw.state);
    const postalCode = blankToUndefined(raw.postalCode);
    const country = blankToUndefined(raw.country);
    const userId: number = this.authService.user()?.id ?? 0;

    const target: Merchant | null = this.merchant();
    const request$ = target
      ? this.merchantApi.updateMerchant({
          id: target.id,
          userId,
          name: raw.name.trim(),
          city,
          state,
          postalCode,
          country,
        } satisfies MerchantUpdateRequest)
      : this.merchantApi.createMerchant({
          userId,
          name: raw.name.trim(),
          city,
          state,
          postalCode,
          country,
        } satisfies MerchantCreateRequest);

    request$.pipe(finalize((): void => this.saving.set(false))).subscribe({
      next: (result: number): void => {
        const saved: Merchant = {
          id: target ? target.id : result,
          userId,
          name: raw.name,
          city: city ?? null,
          state: state ?? null,
          postalCode: postalCode ?? null,
          country: country ?? null,
        };
        this.toast.success(this.isCreateMode() ? 'Merchant created' : 'Merchant updated');
        this.save.emit(saved);
        this.onHide();
      },
      error: (err: HttpErrorResponse): void => {
        console.error('Error saving merchant:', err);
        this.errorMessage.set(err.error?.detail || 'Failed to save merchant. Please try again.');
      },
    });
  }
}

const NAME_MAX_LENGTH = 255;

function notBlank(control: AbstractControl): ValidationErrors | null {
  return String(control.value ?? '').trim() === '' ? { required: true } : null;
}

function trimmedMaxLength(control: AbstractControl): ValidationErrors | null {
  const length: number = String(control.value ?? '').trim().length;
  return length > NAME_MAX_LENGTH
    ? { maxlength: { requiredLength: NAME_MAX_LENGTH, actualLength: length } }
    : null;
}

function blankToUndefined(value: string): string | undefined {
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}
