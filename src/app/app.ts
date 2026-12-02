import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ToastModule } from 'primeng/toast';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { ACTION_TOAST_KEY, ToastAction } from '@core/services/toast.service';
import { RestoreFocusOnHideDirective } from '@shared/directives/restore-focus-on-hide.directive';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, ToastModule, ConfirmDialogModule, RestoreFocusOnHideDirective],
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  private readonly messages: MessageService = inject(MessageService);

  protected readonly actionKey: string = ACTION_TOAST_KEY;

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
