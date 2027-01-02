import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Route, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { beforeEach, describe, expect, it, Mock, vi } from 'vitest';
import { AuthService } from '@core/auth/auth.service';
import { routes } from '../../app.routes';
import { unsavedChangesGuard } from './unsaved-changes.guard';

const canLeave: Mock<() => Promise<boolean>> = vi.fn();

@Component({ template: 'Form', changeDetection: ChangeDetectionStrategy.OnPush })
class FormPageComponent {
  readonly canLeave = canLeave;
}

@Component({ template: 'Other', changeDetection: ChangeDetectionStrategy.OnPush })
class OtherPageComponent {}

describe('unsavedChangesGuard', () => {
  const signedIn = signal(true);
  let router: Router;

  beforeEach(async () => {
    signedIn.set(true);
    canLeave.mockReset().mockResolvedValue(true);
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { isAuthenticated: signedIn } },
        provideRouter([
          { path: 'form', component: FormPageComponent, canDeactivate: [unsavedChangesGuard] },
          { path: 'other', component: OtherPageComponent },
        ]),
      ],
    });
    router = TestBed.inject(Router);
    await RouterTestingHarness.create('/form?type=EXPENSE');
  });

  it('leaves when the page agrees', async () => {
    await router.navigateByUrl('/other');

    expect(router.url).toBe('/other');
  });

  it('stays at the same address when the page does not agree', async () => {
    canLeave.mockResolvedValue(false);

    await router.navigateByUrl('/other');

    expect(router.url).toBe('/form?type=EXPENSE');
  });

  it('does not ask when only the query changes', async () => {
    await router.navigateByUrl('/form?type=INCOME');

    expect(router.url).toBe('/form?type=INCOME');
    expect(canLeave).not.toHaveBeenCalled();
  });

  it('never holds up signing out', async () => {
    canLeave.mockResolvedValue(false);
    signedIn.set(false);

    await router.navigateByUrl('/other');

    expect(router.url).toBe('/other');
    expect(canLeave).not.toHaveBeenCalled();
  });

  it.each([
    'transactions',
    'accounts',
    'budgets',
    'categories',
    'recurring',
    'merchants',
    'settings',
  ])('protects %s', (path) => {
    const pages: Route[] = routes.find((route) => route.children)!.children!;

    expect(pages.find((page) => page.path === path)!.canDeactivate).toEqual([unsavedChangesGuard]);
  });
});
