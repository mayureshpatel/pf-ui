import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Signal,
  signal,
  WritableSignal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { finalize } from 'rxjs';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { AuthService } from '@core/auth/auth.service';

function passwordMatchValidator(group: AbstractControl): ValidationErrors | null {
  const password = group.get('password')?.value;
  const confirm = group.get('confirmPassword')?.value;
  return password && confirm && password !== confirm ? { passwordMismatch: true } : null;
}

export const PASSWORD_PATTERN = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z\d\s])\S{8,100}$/;

export interface PasswordRule {
  readonly label: string;
  readonly met: boolean;
}

export function passwordRules(value: string): PasswordRule[] {
  return [
    { label: '8 to 100 characters, no spaces', met: /^\S{8,100}$/.test(value) },
    { label: 'A lowercase letter', met: /[a-z]/.test(value) },
    { label: 'An uppercase letter', met: /[A-Z]/.test(value) },
    { label: 'A number', met: /\d/.test(value) },
    { label: 'A symbol, such as ! # - _', met: /[^A-Za-z\d\s]/.test(value) },
  ];
}

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    ButtonModule,
    CardModule,
    InputTextModule,
    MessageModule,
  ],
  templateUrl: './register.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RegisterComponent {
  private readonly authService: AuthService = inject(AuthService);

  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);

  private readonly USERNAME_PATTERN: RegExp = /^\w{3,50}$/;

  constructor() {
    afterNextRender((): void => this.focusField('username'));
  }

  readonly form = new FormGroup(
    {
      username: new FormControl<string>('', {
        nonNullable: true,
        validators: [
          Validators.required,
          Validators.minLength(3),
          Validators.maxLength(50),
          Validators.pattern(this.USERNAME_PATTERN),
        ],
      }),
      email: new FormControl<string>('', {
        nonNullable: true,
        validators: [Validators.required, Validators.email],
      }),
      password: new FormControl<string>('', {
        nonNullable: true,
        validators: [
          Validators.required,
          Validators.minLength(8),
          Validators.maxLength(100),
          Validators.pattern(PASSWORD_PATTERN),
        ],
      }),
      confirmPassword: new FormControl<string>('', {
        nonNullable: true,
        validators: [Validators.required],
      }),
      website: new FormControl<string>('', { nonNullable: true }),
    },
    { validators: passwordMatchValidator },
  );

  private readonly passwordValue: Signal<string> = toSignal(
    this.form.controls.password.valueChanges,
    { initialValue: '' },
  );

  readonly rules: Signal<PasswordRule[]> = computed((): PasswordRule[] =>
    passwordRules(this.passwordValue()),
  );

  readonly unmetRules: Signal<PasswordRule[]> = computed((): PasswordRule[] =>
    this.rules().filter((rule: PasswordRule): boolean => !rule.met),
  );

  readonly unmetLabels: Signal<string> = computed((): string =>
    this.unmetRules()
      .map((rule: PasswordRule): string => rule.label.charAt(0).toLowerCase() + rule.label.slice(1))
      .join(', '),
  );

  readonly showPassword: WritableSignal<boolean> = signal(false);

  readonly showConfirm: WritableSignal<boolean> = signal(false);

  readonly isSubmitting: WritableSignal<boolean> = signal(false);

  readonly errorMessage: WritableSignal<string | null> = signal<string | null>(null);

  togglePassword(): void {
    this.showPassword.update((visible: boolean): boolean => !visible);
  }

  toggleConfirm(): void {
    this.showConfirm.update((visible: boolean): boolean => !visible);
  }

  fieldInvalid(name: 'username' | 'email' | 'password' | 'confirmPassword'): boolean {
    const control = this.form.controls[name];
    return control.touched && (control.invalid || (name === 'confirmPassword' && this.mismatch()));
  }

  mismatch(): boolean {
    return !!this.form.errors?.['passwordMismatch'] && this.form.controls.confirmPassword.touched;
  }

  private focusField(id: string): void {
    this.host.nativeElement.querySelector<HTMLInputElement>(`#${id}`)?.focus();
  }

  onSubmit(): void {
    this.form.markAllAsTouched();

    if (this.form.invalid) {
      const first = (['username', 'email', 'password', 'confirmPassword'] as const).find(
        (name) => this.form.controls[name].invalid,
      );
      this.focusField(first ?? 'confirmPassword');
      return;
    }

    if (this.isSubmitting()) {
      return;
    }

    this.isSubmitting.set(true);
    this.errorMessage.set(null);

    const { username, email, password, website } = this.form.getRawValue();

    this.authService
      .register({ username, email, password, website })
      .pipe(finalize((): void => this.isSubmitting.set(false)))
      .subscribe({
        error: (err: Error): void => {
          this.errorMessage.set(err.message);
        },
      });
  }
}
