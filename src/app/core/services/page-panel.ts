import { afterNextRender, inject, Injector, Signal, signal, WritableSignal } from '@angular/core';
import { Confirmation, ConfirmationService } from 'primeng/api';

export const DISCARD_CHANGES: Readonly<Confirmation> = {
  header: 'Discard changes?',
  message: 'You have unsaved changes. Discard them?',
  acceptLabel: 'Discard',
  rejectLabel: 'Keep editing',
  acceptButtonStyleClass: 'p-button-danger',
};

export interface PagePanelOptions<M extends string> {
  closed: M;
  dirty: (mode: M) => boolean;
  focus: (mode: M) => void;
  opener?: () => HTMLElement | null;
}

export class PagePanel<M extends string> {
  private readonly confirmation: ConfirmationService = inject(ConfirmationService);
  private readonly injector: Injector = inject(Injector);
  private readonly current: WritableSignal<M>;
  private opener: HTMLElement | null = null;

  readonly mode: Signal<M>;

  constructor(private readonly options: PagePanelOptions<M>) {
    this.current = signal(options.closed);
    this.mode = this.current.asReadonly();
  }

  dirty(): boolean {
    return this.options.dirty(this.current());
  }

  go(mode: M, moveFocus = true): void {
    const closed: M = this.options.closed;
    const wasClosed: boolean = this.current() === closed;
    if (!moveFocus) {
      this.opener = null;
      this.current.set(mode);
      return;
    }
    if (wasClosed && mode === closed) return;
    if (wasClosed) {
      this.opener = this.options.opener?.() ?? (document.activeElement as HTMLElement | null);
    }
    this.current.set(mode);
    afterNextRender(
      (): void => {
        if (mode === closed && this.opener?.isConnected) this.opener.focus();
        else this.options.focus(mode);
        if (mode === closed) this.opener = null;
      },
      { injector: this.injector },
    );
  }

  forgetOpener(): void {
    this.opener = null;
  }

  confirmDiscard(proceed: () => void, question: Confirmation = {}): void {
    if (!this.dirty()) {
      proceed();
      return;
    }
    this.confirmation.confirm({ ...DISCARD_CHANGES, ...question, accept: proceed });
  }
}
