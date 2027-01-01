import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  effect,
  inject,
  Signal,
  signal,
  WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Event, NavigationEnd, NavigationError, Router, RouterOutlet } from '@angular/router';
import { filter, take } from 'rxjs';
import { MessageService } from 'primeng/api';
import { ToastModule } from 'primeng/toast';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { AuthService } from '@core/auth/auth.service';
import { PageErrorStateComponent } from '@shared/components/page-error-state/page-error-state.component';
import { ACTION_TOAST_KEY, ToastAction } from '@core/services/toast.service';
import { RestoreFocusOnHideDirective } from '@shared/directives/restore-focus-on-hide.directive';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    PageErrorStateComponent,
    RouterOutlet,
    ToastModule,
    ConfirmDialogModule,
    RestoreFocusOnHideDirective,
  ],
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  private readonly messages: MessageService = inject(MessageService);

  private readonly authService: AuthService = inject(AuthService);

  private readonly document: Document = inject(DOCUMENT);

  protected readonly actionKey: string = ACTION_TOAST_KEY;

  protected readonly serverUnreachable: Signal<boolean> = this.authService.serverUnreachable;

  protected readonly checkingServer: WritableSignal<boolean> = signal(false);

  constructor() {
    inject(Router)
      .events.pipe(
        filter(
          (event: Event): boolean =>
            event instanceof NavigationEnd || event instanceof NavigationError,
        ),
        take(1),
        takeUntilDestroyed(),
      )
      .subscribe((): void => this.removeStartupFrame());
    effect((): void => {
      if (this.serverUnreachable()) this.removeStartupFrame();
    });
  }

  protected async retryStartup(): Promise<void> {
    if (this.checkingServer()) return;
    this.checkingServer.set(true);
    await this.authService.restoreSession();
    this.checkingServer.set(false);
  }

  private removeStartupFrame(): void {
    this.document.getElementById('startup-frame')?.remove();
  }

  protected closeActionToast(): void {
    this.messages.clear(ACTION_TOAST_KEY);
  }

  protected runToastAction(action: ToastAction): void {
    this.messages.clear(ACTION_TOAST_KEY);
    action.run();
  }

  protected readonly confirmDialogPt = {
    host: { role: 'presentation' },
    pcCloseButton: { root: { 'aria-label': 'Close', class: 'max-lg:size-11' } },
    pcAcceptButton: { root: { class: 'max-lg:min-h-11' } },
    pcRejectButton: { root: { class: 'max-lg:min-h-11' } },
  };

  protected readonly confirmDialogStyle = { width: '28rem', maxWidth: 'calc(100vw - 2rem)' };

  protected readonly toastStyle = { top: '4.75rem' };

  protected readonly toastBreakpoints = {
    '480px': { width: 'calc(100vw - 2rem)', top: 'auto', bottom: '5.5rem' },
  };
}
