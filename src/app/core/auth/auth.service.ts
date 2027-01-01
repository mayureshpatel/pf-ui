import {
  computed,
  DestroyRef,
  inject,
  Injectable,
  Signal,
  signal,
  WritableSignal,
} from '@angular/core';
import { HttpClient, HttpContext, HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { catchError, firstValueFrom, Observable, tap, throwError } from 'rxjs';
import { environment } from '@env';
import { AuthRequest, AuthResponse, RegistrationRequest, User } from '@models/auth.model';
import { ToastService } from '../services/toast.service';
import { getTokenExpiryMs, getUserFromToken } from './utils/jwt.utils';
import { getSafeReturnUrl } from './utils/return-url.utils';
import { SKIP_GENERIC_ERROR_TOAST } from './error.interceptor';

const LEGACY_TOKEN_KEY = 'pf_auth_token';
const LEGACY_STORAGE_TYPE_KEY = 'pf_storage_type';

const CHANNEL_NAME = 'pf-auth';

const REFRESH_LOCK_NAME = 'pf-auth-refresh';

type AuthMessage = { type: 'logout' } | { type: 'token'; token: string };

const AUTH_OPTIONS = {
  context: new HttpContext().set(SKIP_GENERIC_ERROR_TOAST, true),
  withCredentials: true,
};

interface ValidationErrorItem {
  field: string;
  message: string;
}

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private readonly http: HttpClient = inject(HttpClient);
  private readonly router: Router = inject(Router);
  private readonly toast: ToastService = inject(ToastService);

  private readonly _token: WritableSignal<string | null> = signal<string | null>(null);
  private readonly _isAuthenticated: WritableSignal<boolean> = signal<boolean>(false);
  private readonly _user: WritableSignal<User | null> = signal<User | null>(null);

  private readonly _serverUnreachable: WritableSignal<boolean> = signal<boolean>(false);

  private renewal: Promise<boolean> | null = null;

  private sessionEnded = false;

  private readonly channel: BroadcastChannel | null = AuthService.openChannel();

  constructor() {
    AuthService.removeLegacyStorage();
    if (this.channel) {
      this.channel.onmessage = (event: MessageEvent<AuthMessage>): void =>
        this.onChannelMessage(event.data);
      inject(DestroyRef).onDestroy((): void => this.channel?.close());
    }
  }

  readonly tokenExpiresAt: Signal<number | null> = computed((): number | null => {
    const token: string | null = this._token();
    return token ? getTokenExpiryMs(token) : null;
  });

  readonly isAuthenticated: Signal<boolean> = this._isAuthenticated.asReadonly();

  readonly serverUnreachable: Signal<boolean> = this._serverUnreachable.asReadonly();

  readonly user: Signal<User | null> = this._user.asReadonly();

  readonly username: Signal<string> = computed((): string => this.user()?.username ?? '');

  login(credentials: AuthRequest, rememberMe: boolean): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(
        `${environment.apiUrl}/auth/authenticate`,
        { ...credentials, rememberMe },
        AUTH_OPTIONS,
      )
      .pipe(
        tap((response: AuthResponse): void => {
          this.setSession(response.token);
          this.toast.success('Welcome back!');
        }),
        catchError((error: HttpErrorResponse): Observable<never> => {
          const message: string =
            error.status === 401
              ? 'Invalid username or password'
              : 'An error occurred. Please try again.';
          return throwError(() => new Error(message));
        }),
      );
  }

  register(request: RegistrationRequest): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${environment.apiUrl}/auth/register`, request, AUTH_OPTIONS)
      .pipe(
        tap((response: AuthResponse): void => {
          this.setSession(response.token);
          this.toast.success('Welcome! Your account has been created successfully.');
          this.router.navigate(['/dashboard']);
        }),
        catchError((error: HttpErrorResponse): Observable<never> => {
          let message = 'Registration failed. Please try again.';
          if (error.status === 409) {
            message = error.error?.detail || 'Username or email already exists';
          } else if (error.status === 400 && error.error?.validationErrors) {
            message = error.error.validationErrors
              .map((e: ValidationErrorItem): string => e.message)
              .join('. ');
          }
          return throwError(() => new Error(message));
        }),
      );
  }

  async restoreSession(): Promise<boolean> {
    try {
      const response: AuthResponse = await firstValueFrom(
        this.http.post<AuthResponse>(`${environment.apiUrl}/auth/refresh`, null, AUTH_OPTIONS),
      );
      this.setSession(response.token);
      this._serverUnreachable.set(false);
      return this.isAuthenticated();
    } catch (error: unknown) {
      this.clearSession();
      const signedOut: boolean = error instanceof HttpErrorResponse && error.status === 401;
      this._serverUnreachable.set(!signedOut);
      return false;
    }
  }

  logout(): void {
    this.http.post<void>(`${environment.apiUrl}/auth/logout`, null, AUTH_OPTIONS).subscribe({
      error: (): void => undefined,
    });
    this.clearSession();
    this.sessionEnded = true;
    this.post({ type: 'logout' });
    this.toast.info('Logged out');
    this.router.navigate(['/login']);
  }

  renewSession(): Promise<boolean> {
    this.renewal ??= this.withRefreshLock(() => this.refresh()).finally((): void => {
      this.renewal = null;
    });
    return this.renewal;
  }

  handleUnauthorized(): void {
    if (this.sessionEnded) {
      return;
    }
    this.sessionEnded = true;
    const returnUrl: string | null = getSafeReturnUrl(this.router.url);
    this.toast.warn('Your session has expired. Please log in again.');
    this.clearSession();
    if (returnUrl) {
      this.router.navigate(['/login'], { queryParams: { returnUrl } });
    } else {
      this.router.navigate(['/login']);
    }
  }

  getToken(): string | null {
    return this._token();
  }

  private async refresh(): Promise<boolean> {
    try {
      const response: AuthResponse = await firstValueFrom(
        this.http.post<AuthResponse>(`${environment.apiUrl}/auth/refresh`, null, AUTH_OPTIONS),
      );
      this.setSession(response.token);
      if (!this.isAuthenticated()) {
        return false;
      }
      this.post({ type: 'token', token: response.token });
      return true;
    } catch {
      return false;
    }
  }

  private async withRefreshLock(task: () => Promise<boolean>): Promise<boolean> {
    const locks: LockManager | undefined =
      typeof navigator === 'undefined' ? undefined : navigator.locks;
    return locks ? await locks.request(REFRESH_LOCK_NAME, task) : task();
  }

  private onChannelMessage(message: AuthMessage): void {
    if (message?.type === 'logout') {
      if (this.isAuthenticated()) {
        this.clearSession();
        this.sessionEnded = true;
        this.router.navigate(['/login']);
      }
    } else if (message?.type === 'token' && this.isAuthenticated()) {
      const incoming: number | null =
        typeof message.token === 'string' ? getTokenExpiryMs(message.token) : null;
      const current: number | null = this.tokenExpiresAt();
      if (incoming !== null && (current === null || incoming > current)) {
        this.setSession(message.token);
      }
    }
  }

  private post(message: AuthMessage): void {
    try {
      this.channel?.postMessage(message);
    } catch {}
  }

  private static openChannel(): BroadcastChannel | null {
    return typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL_NAME);
  }

  private setSession(token: string): void {
    this.sessionEnded = false;
    const user: User | null = getUserFromToken(token);
    this._token.set(user ? token : null);
    this._user.set(user);
    this._isAuthenticated.set(user !== null);
  }

  private clearSession(): void {
    this._token.set(null);
    this._user.set(null);
    this._isAuthenticated.set(false);
  }

  private static removeLegacyStorage(): void {
    try {
      for (const storage of [localStorage, sessionStorage]) {
        storage.removeItem(LEGACY_TOKEN_KEY);
        storage.removeItem(LEGACY_STORAGE_TYPE_KEY);
      }
    } catch {}
  }
}
