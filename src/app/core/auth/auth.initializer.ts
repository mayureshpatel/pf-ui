import { inject } from '@angular/core';
import { AuthService } from './auth.service';

export function restoreSessionOnStartup(): Promise<boolean> {
  return inject(AuthService).restoreSession();
}
