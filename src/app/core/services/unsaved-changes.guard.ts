import { inject } from '@angular/core';
import { CanDeactivateFn } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';

export interface LeavablePage {
  canLeave(): Promise<boolean>;
}

export const unsavedChangesGuard: CanDeactivateFn<LeavablePage> = (
  page: LeavablePage,
): boolean | Promise<boolean> => !inject(AuthService).isAuthenticated() || page.canLeave();
