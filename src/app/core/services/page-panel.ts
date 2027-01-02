import {
  afterNextRender,
  DestroyRef,
  inject,
  Injector,
  Signal,
  signal,
  WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Confirmation, ConfirmationService } from 'primeng/api';
import { filter, Subscription, take } from 'rxjs';

export const DISCARD_CHANGES: Readonly<Confirmation> = {
  header: 'Discard changes?',
  message: 'You have unsaved changes. Discard them?',
  acceptLabel: 'Discard',
  rejectLabel: 'Keep editing',
  acceptButtonStyleClass: 'p-button-danger',
  defaultFocus: 'reject',
};

export interface PagePanelOptions<M extends string> {
  closed: M;
  dirty: (mode: M) => boolean;
  focus?: (mode: M) => void;
  opener?: () => HTMLElement | null;
  question?: () => Confirmation;
  saving?: () => boolean;
}

export class PagePanel<M extends string> {
  private readonly confirmation: ConfirmationService = inject(ConfirmationService);
  private readonly injector: Injector = inject(Injector);
  private readonly destroyRef: DestroyRef = inject(DestroyRef);
  private readonly current: WritableSignal<M>;
  private opener: HTMLElement | null = null;
  private session = 0;
  private watch: Subscription | null = null;
  private leaving: Promise<boolean> | null = null;

  readonly mode: Signal<M>;

  constructor(private readonly options: PagePanelOptions<M>) {
    this.current = signal(options.closed);
    this.mode = this.current.asReadonly();
    const warn = (event: Event): void => {
      if (this.dirty()) event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    this.destroyRef.onDestroy((): void => window.removeEventListener('beforeunload', warn));
  }

  dirty(): boolean {
    return this.options.dirty(this.current());
  }

  watchSession(): () => boolean {
    const started: number = this.session;
    return (): boolean => this.session === started;
  }

  go(mode: M, moveFocus = true): void {
    this.session++;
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
        else this.options.focus?.(mode);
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
    this.ask({
      ...DISCARD_CHANGES,
      ...this.options.question?.(),
      ...question,
      accept: proceed,
    });
  }

  canLeave(losesEdits: boolean = this.dirty() && !this.options.saving?.()): Promise<boolean> {
    if (this.leaving) return this.leaving;
    if (this.watch) return Promise.resolve(false);
    if (!losesEdits) return Promise.resolve(true);
    this.leaving = new Promise<boolean>((resolve: (leave: boolean) => void): void => {
      const settle = (leave: boolean): void => {
        this.leaving = null;
        resolve(leave);
      };
      this.ask({
        ...DISCARD_CHANGES,
        accept: (): void => settle(true),
        reject: (): void => settle(false),
      });
    });
    return this.leaving;
  }

  ask(confirmation: Confirmation): void {
    this.watch?.unsubscribe();
    const settle =
      (then?: () => void): (() => void) =>
      (): void => {
        this.watch?.unsubscribe();
        this.watch = null;
        then?.();
      };
    const reject: () => void = settle(confirmation.reject as (() => void) | undefined);
    const asked: Confirmation = {
      ...confirmation,
      accept: settle(confirmation.accept as (() => void) | undefined),
      reject,
    };
    this.watch = this.confirmation.requireConfirmation$
      .pipe(
        filter((next: Confirmation | null): boolean => next !== asked),
        take(1),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(reject);
    this.confirmation.confirm(asked);
  }
}
