import {
  HttpContext,
  HttpContextToken,
  HttpEvent,
  HttpErrorResponse,
  HttpHandlerFn,
  HttpInterceptorFn,
  HttpRequest,
} from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, from, Observable, switchMap, throwError } from 'rxjs';
import { AuthService } from './auth.service';
import { markErrorShown, SKIP_GENERIC_ERROR_TOAST } from './error-toast';
import { ToastService } from '../services/toast.service';

const RENEWAL_REPLAY = new HttpContextToken<boolean>((): boolean => false);

export const errorInterceptor: HttpInterceptorFn = (
  req: HttpRequest<unknown>,
  next: HttpHandlerFn,
) => {
  const authService: AuthService = inject(AuthService);
  const toastService: ToastService = inject(ToastService);

  const handle = (request: HttpRequest<unknown>): Observable<HttpEvent<unknown>> =>
    next(request).pipe(
      catchError((error: HttpErrorResponse): Observable<HttpEvent<unknown>> => {
        if (error.status === 401 && !request.url.includes('/auth/')) {
          if (request.context.get(RENEWAL_REPLAY)) {
            authService.handleUnauthorized();
            markErrorShown(error);
            return throwError((): HttpErrorResponse => error);
          }
          return from(authService.renewSession()).pipe(
            switchMap((renewed: boolean): Observable<HttpEvent<unknown>> => {
              const token: string | null = renewed ? authService.getToken() : null;
              if (!token) {
                authService.handleUnauthorized();
                markErrorShown(error);
                return throwError((): HttpErrorResponse => error);
              }
              return handle(
                request.clone({
                  setHeaders: { Authorization: `Bearer ${token}` },
                  context: copyContext(request.context).set(RENEWAL_REPLAY, true),
                }),
              );
            }),
          );
        }
        if (!request.context.get(SKIP_GENERIC_ERROR_TOAST)) {
          toastService.error('Something went wrong', 'Please try again.');
          markErrorShown(error);
        }
        return throwError((): HttpErrorResponse => error);
      }),
    );

  return handle(req);
};

function copyContext(source: HttpContext): HttpContext {
  const copy = new HttpContext();
  for (const key of source.keys()) {
    copy.set(key as HttpContextToken<unknown>, source.get(key as HttpContextToken<unknown>));
  }
  return copy;
}
