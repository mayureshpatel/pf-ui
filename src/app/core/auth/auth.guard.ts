import { inject } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import {
  ActivatedRouteSnapshot,
  CanActivateFn,
  Router,
  RouterStateSnapshot,
  UrlTree,
} from '@angular/router';
import { filter, map, Observable, take } from 'rxjs';
import { AuthService } from './auth.service';
import { getSafeReturnUrl } from './utils/return-url.utils';

const HOME = '/dashboard';

type GuardDecision = true | UrlTree;

export const requireAuth: CanActivateFn = (
  _route: ActivatedRouteSnapshot,
  state: RouterStateSnapshot,
): GuardDecision | Observable<GuardDecision> => {
  const authService: AuthService = inject(AuthService);
  const router: Router = inject(Router);

  return onceServerAnswers(authService, (): GuardDecision => {
    if (authService.isAuthenticated()) {
      return true;
    }
    const returnUrl: string | null = state.url === HOME ? null : getSafeReturnUrl(state.url);
    return router.createUrlTree(['/login'], returnUrl ? { queryParams: { returnUrl } } : {});
  });
};

export const guestGuard: CanActivateFn = (
  _route: ActivatedRouteSnapshot,
  _state: RouterStateSnapshot,
): GuardDecision | Observable<GuardDecision> => {
  const authService: AuthService = inject(AuthService);
  const router: Router = inject(Router);

  return onceServerAnswers(authService, (): GuardDecision =>
    authService.isAuthenticated() ? router.createUrlTree([HOME]) : true,
  );
};

function onceServerAnswers(
  authService: AuthService,
  decide: () => GuardDecision,
): GuardDecision | Observable<GuardDecision> {
  if (!authService.serverUnreachable()) {
    return decide();
  }
  return toObservable(authService.serverUnreachable).pipe(
    filter((unreachable: boolean): boolean => !unreachable),
    take(1),
    map(decide),
  );
}
