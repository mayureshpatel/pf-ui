import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideAppInitializer } from '@angular/core';
import {
  ActivatedRouteSnapshot,
  provideRouter,
  Router,
  RouterStateSnapshot,
  UrlTree,
} from '@angular/router';
import { Observable } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { AuthService } from './auth.service';
import { guestGuard, requireAuth } from './auth.guard';
import { restoreSessionOnStartup } from './auth.initializer';

describe('auth guards after session restore', () => {
  const route = {} as ActivatedRouteSnapshot;
  const state = { url: '/dashboard' } as RouterStateSnapshot;

  function setup(restored: boolean, unreachable = false) {
    const authenticated = signal(false);
    const serverUnreachable = signal(unreachable);
    const restoreSession = vi.fn(async () => {
      await Promise.resolve();
      authenticated.set(restored);
      return restored;
    });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: { isAuthenticated: authenticated, serverUnreachable, restoreSession },
        },
        provideAppInitializer(restoreSessionOnStartup),
      ],
    });
    return { restoreSession, serverUnreachable };
  }

  it('runs the restore once from the app initializer', async () => {
    const { restoreSession } = setup(true);

    await TestBed.inject(Router).navigateByUrl('/');

    expect(restoreSession).toHaveBeenCalledOnce();
  });

  it('lets requireAuth through once the restore signed the user in', async () => {
    setup(true);
    await TestBed.inject(Router).navigateByUrl('/');

    expect(TestBed.runInInjectionContext(() => requireAuth(route, state))).toBe(true);
  });

  it('sends requireAuth to /login when the restore found no session', async () => {
    setup(false);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/');

    const result = TestBed.runInInjectionContext(() => requireAuth(route, state));

    expect(router.serializeUrl(result as ReturnType<Router['createUrlTree']>)).toBe('/login');
  });

  it.each([
    ['/reports?view=networth', '/login?returnUrl=%2Freports%3Fview%3Dnetworth'],
    ['/transactions?page=2&q=a%20b', '/login?returnUrl=%2Ftransactions%3Fpage%3D2%26q%3Da%2520b'],
    ['//evil.com', '/login'],
    ['/dashboard', '/login'],
  ])('asks sign-in to return to %s', async (url, expected) => {
    setup(false);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/');

    const result = TestBed.runInInjectionContext(() =>
      requireAuth(route, { url } as RouterStateSnapshot),
    );

    expect(router.serializeUrl(result as UrlTree)).toBe(expected);
  });

  it.each([
    ['requireAuth', requireAuth, true],
    ['guestGuard', guestGuard, '/dashboard'],
  ])(
    'holds %s during an outage and decides once the server answers',
    async (_n, guard, allowed) => {
      const { serverUnreachable } = setup(true, true);
      const router = TestBed.inject(Router);
      await router.navigateByUrl('/');
      const decided = vi.fn();

      const pending = TestBed.runInInjectionContext(
        () => guard(route, state) as Observable<true | UrlTree>,
      );
      pending.subscribe(decided);
      TestBed.tick();
      expect(decided).not.toHaveBeenCalled();

      serverUnreachable.set(false);
      TestBed.tick();

      expect(decided).toHaveBeenCalledOnce();
      const result: true | UrlTree = decided.mock.calls[0][0];
      expect(result === true ? result : router.serializeUrl(result)).toBe(allowed);
    },
  );

  it('sends guestGuard to /dashboard when a session was restored, else lets guests in', async () => {
    setup(true);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/');
    const redirect = TestBed.runInInjectionContext(() => guestGuard(route, state));
    expect(router.serializeUrl(redirect as ReturnType<Router['createUrlTree']>)).toBe('/dashboard');
  });

  it('lets guestGuard through when no session was restored', async () => {
    setup(false);
    await TestBed.inject(Router).navigateByUrl('/');

    expect(TestBed.runInInjectionContext(() => guestGuard(route, state))).toBe(true);
  });
});
