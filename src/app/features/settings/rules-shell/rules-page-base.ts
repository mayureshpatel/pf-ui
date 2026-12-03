import {
  afterNextRender,
  computed,
  DestroyRef,
  inject,
  Injector,
  Signal,
  signal,
  WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { finalize, Observable, Subscription } from 'rxjs';
import { ConfirmationService } from 'primeng/api';
import { ToastService } from '@core/services/toast.service';
import { SettingsGuard } from '../settings.guard';
import { sortRules } from '../utils/settings-helpers';
import { RulePanelMode } from './rules-page-shell.component';

export interface RuleLike {
  id: number;
  keywords: string[];
  priority: number;
}

export interface RuleFormHandle {
  form: { dirty: boolean; markAsPristine(): void };
  errorMessage: WritableSignal<string | null>;
  submit(): void;
}

export abstract class RulesPageBase<R extends RuleLike> {
  protected readonly toast: ToastService = inject(ToastService);
  protected readonly confirmationService: ConfirmationService = inject(ConfirmationService);
  protected readonly destroyRef: DestroyRef = inject(DestroyRef);
  protected readonly injector: Injector = inject(Injector);
  private readonly guard: SettingsGuard | null = inject(SettingsGuard, { optional: true });

  protected readonly rules: WritableSignal<R[]> = signal([]);
  protected readonly loading: WritableSignal<boolean> = signal(false);
  protected readonly loadError: WritableSignal<boolean> = signal(false);
  protected readonly loadedOnce: WritableSignal<boolean> = signal(false);
  protected readonly saving: WritableSignal<boolean> = signal(false);
  protected readonly applying: WritableSignal<boolean> = signal(false);
  protected readonly search: WritableSignal<string> = signal('');
  protected readonly panelMode: WritableSignal<RulePanelMode> = signal('overview');
  protected readonly selectedRuleId: WritableSignal<number | null> = signal(null);
  protected readonly showApplyDialog: WritableSignal<boolean> = signal(false);

  protected readonly visibleRules: Signal<R[]> = computed((): R[] =>
    sortRules(this.filterRules(this.rules(), this.search())),
  );
  protected readonly selectedRule: Signal<R | null> = computed(
    (): R | null => this.rules().find((r: R): boolean => r.id === this.selectedRuleId()) ?? null,
  );
  protected readonly onlyAddMode: Signal<boolean> = computed(
    (): boolean =>
      this.loadedOnce() &&
      this.rules().length === 0 &&
      !this.loading() &&
      !this.loadError() &&
      this.panelMode() === 'add',
  );
  protected readonly panelTitle: Signal<string> = computed((): string => {
    switch (this.panelMode()) {
      case 'add':
        return 'Add rule';
      case 'rule':
        return 'Edit rule';
      default:
        return 'Overview';
    }
  });

  private loadSubscription: Subscription | null = null;
  private loadRun = 0;
  private focusReturn: HTMLElement | null = null;

  private readonly isDirty = (): boolean =>
    this.panelMode() !== 'overview' && !!this.formHandle()?.form.dirty;

  constructor() {
    this.guard?.register(this.isDirty);
    this.destroyRef.onDestroy((): void => this.guard?.unregister(this.isDirty));
  }

  protected abstract readonly loadFailureMessage: string;
  protected abstract fetchRules(): Observable<R[]>;
  protected abstract removeRule(id: number): Observable<unknown>;
  protected abstract filterRules(rules: R[], search: string): R[];
  protected abstract formHandle(): RuleFormHandle | undefined;
  protected abstract focusShellPanel(): void;
  protected abstract resetDraft(): void;

  loadRules(afterLoad?: () => void): void {
    this.loadSubscription?.unsubscribe();
    const run: number = ++this.loadRun;
    this.loading.set(true);
    this.loadError.set(false);
    this.loadSubscription = this.fetchRules()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => {
          if (run === this.loadRun) this.loading.set(false);
        }),
      )
      .subscribe({
        next: (data: R[]): void => {
          this.rules.set(data);
          this.loadedOnce.set(true);
          this.afterRulesLoaded(data);
          afterLoad?.();
        },
        error: (err: unknown): void => {
          console.error('Failed to load rules:', err);
          if (this.panelMode() === 'overview') this.rules.set([]);
          else this.toast.error(this.loadFailureMessage);
          this.loadError.set(true);
        },
      });
  }

  private afterRulesLoaded(data: R[]): void {
    if (data.length === 0) {
      if (this.panelMode() === 'rule') this.toast.info('That rule no longer exists.');
      this.selectedRuleId.set(null);
      this.panelMode.set('add');
      return;
    }
    if (this.panelMode() === 'rule' && !data.some((r: R) => r.id === this.selectedRuleId())) {
      this.toast.info('That rule no longer exists.');
      this.closePanel();
    }
  }

  openRule(rule: R): void {
    if (this.panelMode() === 'rule' && this.selectedRuleId() === rule.id) return;
    this.confirmDiscardIfDirty((): void => {
      this.selectedRuleId.set(rule.id);
      this.go('rule');
    });
  }

  startAdd(): void {
    if (this.panelMode() === 'add') {
      this.focusShellPanel();
      return;
    }
    this.confirmDiscardIfDirty((): void => {
      this.selectedRuleId.set(null);
      this.go('add');
    });
  }

  back(): void {
    if (this.panelMode() === 'overview') return;
    this.confirmDiscardIfDirty((): void => this.closePanel());
  }

  closePanel(): void {
    this.selectedRuleId.set(null);
    this.go('overview');
  }

  onPanelClose(): void {
    if (this.panelMode() === 'overview' || this.onlyAddMode()) return;
    this.back();
  }

  onPanelSave(): void {
    this.formHandle()?.submit();
  }

  protected persist(call: Observable<number | null | undefined>, existingId: number | null): void {
    if (this.saving()) return;
    this.saving.set(true);
    call
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => this.saving.set(false)),
      )
      .subscribe({
        next: (created: number | null | undefined): void => {
          const id: number = existingId ?? (created as number);
          this.formHandle()?.form.markAsPristine();
          this.toast.success(existingId === null ? 'Rule added' : 'Rule saved');
          this.selectedRuleId.set(id);
          this.go('rule');
          this.loadRules();
        },
        error: (err: HttpErrorResponse): void => {
          console.error('Saving the rule failed:', err);
          if (this.isGone(err)) {
            this.formHandle()?.form.markAsPristine();
            this.loadRules();
            return;
          }
          this.formHandle()?.errorMessage.set(err.error?.detail || 'Failed to save the rule.');
        },
      });
  }

  deleteSelected(): void {
    const rule: R | null = this.selectedRule();
    if (!rule) return;
    this.confirmationService.confirm({
      header: 'Delete rule?',
      message: `Delete the rule for "${rule.keywords.join(', ')}"?`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-danger',
      accept: (): void => this.performDelete(rule),
    });
  }

  private performDelete(rule: R): void {
    if (this.saving()) return;
    this.saving.set(true);
    this.removeRule(rule.id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => this.saving.set(false)),
      )
      .subscribe({
        next: (): void => {
          this.toast.success('Rule deleted');
          this.formHandle()?.form.markAsPristine();
          this.focusReturn = null;
          this.closePanel();
          this.loadRules();
        },
        error: (err: HttpErrorResponse): void => {
          console.error('Delete failed:', err);
          if (this.isGone(err)) {
            this.formHandle()?.form.markAsPristine();
            this.loadRules();
            return;
          }
          this.toast.error(err.error?.detail || 'Failed to delete rule.');
        },
      });
  }

  protected isGone(err: HttpErrorResponse): boolean {
    return err.status === 403 || err.status === 404;
  }

  private confirmDiscardIfDirty(proceed: () => void): void {
    if (!this.isDirty()) {
      proceed();
      return;
    }
    this.confirmationService.confirm({
      header: 'Discard changes?',
      message: 'You have unsaved changes. Discard them?',
      acceptLabel: 'Discard',
      rejectLabel: 'Keep editing',
      acceptButtonStyleClass: 'p-button-danger',
      accept: proceed,
    });
  }

  private go(mode: RulePanelMode): void {
    if (mode === 'overview' && this.panelMode() === 'overview') return;
    if (this.panelMode() === 'overview' && mode !== 'overview') {
      this.focusReturn = document.activeElement as HTMLElement | null;
    }
    if (mode !== this.panelMode()) this.resetDraft();
    this.panelMode.set(mode);
    afterNextRender(
      (): void => {
        const target: HTMLElement | null = this.focusReturn;
        if (mode === 'overview' && target?.isConnected) {
          target.focus();
        } else {
          this.focusShellPanel();
        }
        if (mode === 'overview') this.focusReturn = null;
      },
      { injector: this.injector },
    );
  }
}
