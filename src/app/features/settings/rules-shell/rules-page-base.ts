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
import { PageSave } from '@core/services/page-save';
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

const RULE_GONE = 'That rule no longer exists.';

function isGone(error: HttpErrorResponse): boolean {
  return error.status === 403 || error.status === 404;
}

function goneReason(error: HttpErrorResponse): string | null {
  return isGone(error) ? RULE_GONE : null;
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
  private readonly changes: PageSave = new PageSave();
  protected readonly saving: Signal<boolean> = this.changes.saving;
  protected readonly applyChanges: PageSave = new PageSave();
  protected readonly previewing: WritableSignal<boolean> = signal(false);
  protected readonly applying: Signal<boolean> = computed(
    (): boolean => this.previewing() || this.applyChanges.saving(),
  );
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
      if (this.panelMode() === 'rule') this.toast.info(RULE_GONE);
      this.selectedRuleId.set(null);
      this.panelMode.set('add');
      return;
    }
    if (this.panelMode() === 'rule' && !data.some((r: R) => r.id === this.selectedRuleId())) {
      this.toast.info(RULE_GONE);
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
    this.changes.run(() => call, {
      success: existingId === null ? 'Rule added' : 'Rule saved',
      fallback: 'Failed to save the rule.',
      reason: goneReason,
      onDone: (created: number | null | undefined): void => {
        this.formHandle()?.form.markAsPristine();
        this.selectedRuleId.set(existingId ?? (created as number));
        this.go('rule');
        this.loadRules();
      },
      onFail: (error: HttpErrorResponse, message: string): boolean => {
        if (!this.reloadIfGone(error)) this.formHandle()?.errorMessage.set(message);
        return true;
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
    this.changes.run(() => this.removeRule(rule.id), {
      success: 'Rule deleted',
      fallback: 'Failed to delete rule.',
      reason: goneReason,
      onDone: (): void => {
        this.formHandle()?.form.markAsPristine();
        this.focusReturn = null;
        this.closePanel();
        this.loadRules();
      },
      onFail: (error: HttpErrorResponse): boolean => this.reloadIfGone(error),
    });
  }

  private reloadIfGone(error: HttpErrorResponse): boolean {
    if (!isGone(error)) return false;
    this.formHandle()?.form.markAsPristine();
    this.loadRules();
    return true;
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
