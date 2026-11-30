import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  signal,
  WritableSignal,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize } from 'rxjs';
import { ActivatedRoute, Router } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { CheckboxModule } from 'primeng/checkbox';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { AuthService } from '@core/auth/auth.service';
import { getSafeReturnUrl } from '@core/auth/utils/return-url.utils';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    ButtonModule,
    CardModule,
    CheckboxModule,
    InputTextModule,
    MessageModule,
  ],
  templateUrl: './login.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginComponent {
  private readonly authService: AuthService = inject(AuthService);
  private readonly router: Router = inject(Router);
  private readonly route: ActivatedRoute = inject(ActivatedRoute);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);

  constructor() {
    afterNextRender((): void => this.focusField('username'));
  }

  readonly form = new FormGroup({
    username: new FormControl<string>('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    password: new FormControl<string>('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    rememberMe: new FormControl<boolean>(false, {
      nonNullable: true,
    }),
  });

  readonly isSubmitting: WritableSignal<boolean> = signal(false);

  readonly errorMessage: WritableSignal<string | null> = signal<string | null>(null);

  readonly showPassword: WritableSignal<boolean> = signal(false);

  usernameInvalid(): boolean {
    const control = this.form.controls.username;
    return control.invalid && control.touched;
  }

  passwordInvalid(): boolean {
    const control = this.form.controls.password;
    return control.invalid && control.touched;
  }

  togglePasswordVisibility(): void {
    this.showPassword.update((visible: boolean): boolean => !visible);
  }

  private focusField(id: 'username' | 'password'): void {
    this.host.nativeElement.querySelector<HTMLInputElement>(`#${id}`)?.focus();
  }

  onSubmit(): void {
    this.form.markAllAsTouched();

    if (this.form.invalid) {
      this.focusField(this.form.controls.username.invalid ? 'username' : 'password');
      return;
    }

    if (this.isSubmitting()) {
      return;
    }

    this.isSubmitting.set(true);
    this.errorMessage.set(null);

    const { username, password, rememberMe } = this.form.getRawValue();

    this.authService
      .login({ username, password }, rememberMe)
      .pipe(finalize((): void => this.isSubmitting.set(false)))
      .subscribe({
        next: (): void => {
          const returnUrl: string | null = getSafeReturnUrl(
            this.route.snapshot.queryParamMap.get('returnUrl'),
          );
          this.router.navigateByUrl(returnUrl ?? '/dashboard');
        },
        error: (err: Error): void => {
          this.errorMessage.set(err.message);
        },
      });
  }
}
