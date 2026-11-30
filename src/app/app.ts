import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ToastModule } from 'primeng/toast';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { RestoreFocusOnHideDirective } from '@shared/directives/restore-focus-on-hide.directive';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, ToastModule, ConfirmDialogModule, RestoreFocusOnHideDirective],
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  protected readonly confirmDialogPt = {
    host: { role: 'presentation' },
    pcCloseButton: { root: { 'aria-label': 'Close' } },
  };

  protected readonly confirmDialogStyle = { width: '28rem', maxWidth: 'calc(100vw - 2rem)' };

  protected readonly toastStyle = { top: '4.75rem' };

  protected readonly toastBreakpoints = { '480px': { width: 'calc(100vw - 2rem)' } };
}
