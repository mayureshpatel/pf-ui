import { ToastService } from '@core/services/toast.service';

interface FailedLookup {
  reload: () => void;
  shown: boolean;
}

export class LookupWarnings {
  private readonly failed = new Map<string, FailedLookup>();

  constructor(
    private readonly toast: Pick<ToastService, 'error'>,
    private readonly listLoaded: () => boolean,
  ) {}

  fail(message: string, reload: () => void): void {
    this.failed.set(message, { reload, shown: false });
    this.flush();
  }

  loaded(message: string): void {
    this.failed.delete(message);
  }

  flush(): void {
    if (!this.listLoaded()) {
      return;
    }
    this.failed.forEach((lookup: FailedLookup, message: string): void => {
      if (lookup.shown) return;
      lookup.shown = true;
      this.toast.error(message, undefined, { label: 'Retry', run: (): void => this.retry() });
    });
  }

  retry(): void {
    const lookups: FailedLookup[] = [...this.failed.values()];
    this.failed.clear();
    lookups.forEach((lookup: FailedLookup): void => lookup.reload());
  }
}
