import { HttpEvent, HttpHandlerFn, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { from, Observable, switchMap } from 'rxjs';
import { AuthService } from './auth.service';

const RENEW_BEFORE_EXPIRY_MS = 30_000;

export const jwtInterceptor: HttpInterceptorFn = (
  req: HttpRequest<unknown>,
  next: HttpHandlerFn,
): Observable<HttpEvent<unknown>> => {
  const authService: AuthService = inject(AuthService);

  if (req.url.includes('/auth/')) {
    return next(req);
  }

  const send = (): Observable<HttpEvent<unknown>> => {
    const token: string | null = authService.getToken();
    return next(token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req);
  };

  const expiresAt: number | null = authService.tokenExpiresAt();
  if (
    authService.getToken() &&
    expiresAt !== null &&
    expiresAt - Date.now() <= RENEW_BEFORE_EXPIRY_MS
  ) {
    return from(authService.renewSession()).pipe(switchMap(send));
  }
  return send();
};
