import {
  ApplicationConfig,
  ErrorHandler,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { providePrimeNG } from 'primeng/config';
import { ConfirmationService, MessageService } from 'primeng/api';

import { routes } from './app.routes';
import { jwtInterceptor } from '@core/auth/jwt.interceptor';
import { restoreSessionOnStartup } from '@core/auth/auth.initializer';
import { errorInterceptor } from '@core/auth/error.interceptor';
import { AppErrorHandler } from '@core/services/app-error-handler';
import { primeNgConfig } from './primeng.config';

function initPrimengLeaveAnimationFix(): void {
  if (typeof document === 'undefined') return;

  document.addEventListener(
    'animationend',
    (event: AnimationEvent) => {
      if (event.animationName.startsWith('p-animate-') && event.animationName.includes('leave')) {
        (event.target as HTMLElement).style.visibility = 'hidden';
      }
    },
    true,
  );
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideAppInitializer(initPrimengLeaveAnimationFix),
    provideAppInitializer(restoreSessionOnStartup),
    provideBrowserGlobalErrorListeners(),
    { provide: ErrorHandler, useClass: AppErrorHandler },
    provideRouter(routes),
    provideHttpClient(withInterceptors([jwtInterceptor, errorInterceptor])),
    providePrimeNG(primeNgConfig),
    MessageService,
    ConfirmationService,
  ],
};
