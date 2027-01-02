import { ToastService } from '@core/services/toast.service';

export class LoadedView {
  private shown: string | null = null;

  constructor(private readonly toast: Pick<ToastService, 'error'>) {}

  loaded(view: string): void {
    this.shown = view;
  }

  keepAfterFailure(view: string, retry: () => void): boolean {
    if (this.shown !== view) {
      this.shown = null;
      return false;
    }
    this.toast.error("Couldn't refresh", 'Showing what was loaded before.', {
      label: 'Retry',
      run: retry,
    });
    return true;
  }
}
