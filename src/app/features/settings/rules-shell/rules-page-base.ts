import { computed, DestroyRef, inject, Signal, signal, WritableSignal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { finalize, Observable, Subscription } from 'rxjs';
import { ConfirmationService } from 'primeng/api';
import { PagePanel } from '@core/services/page-panel';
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
  private readonly pagePanel: PagePanel<RulePanelMode> = new PagePanel<RulePanelMode>({
    closed: 'overview',
    dirty: (mode: RulePanelMode): boolean => mode !== 'overview' && !!this.formHandle()?.form.dirty,
    focus: (): void => this.focusShellPanel(),
  });
  protected readonly panelMode: Signal<RulePanelMode> = this.pagePanel.mode;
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

  private readonly isDirty = (): boolean => this.pagePanel.dirty();

  constructor() {
    this.guard?.register(this.isDirty, this.saving);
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
      this.pagePanel.go('add', false);
      return;
    }
    if (this.panelMode() === 'rule' && !data.some((r: R) => r.id === this.selectedRuleId())) {
      this.toast.info(RULE_GONE);
      this.closePanel();
    }
  }

  openRule(rule: R): void {
    if (this.panelMode() === 'rule' && this.selectedRuleId() === rule.id) return;
    this.pagePanel.confirmDiscard((): void => {
      this.selectedRuleId.set(rule.id);
      this.show('rule');
    });
  }

  startAdd(): void {
    if (this.panelMode() === 'add') {
      this.focusShellPanel();
      return;
    }
    this.pagePanel.confirmDiscard((): void => {
      this.selectedRuleId.set(null);
      this.show('add');
    });
  }

  back(): void {
    if (this.panelMode() === 'overview') return;
    this.pagePanel.confirmDiscard((): void => this.closePanel());
  }

  closePanel(): void {
    this.selectedRuleId.set(null);
    this.show('overview');
  }

  onPanelClose(): void {
    if (this.panelMode() === 'overview' || this.onlyAddMode()) return;
    this.back();
  }

  onPanelSave(): void {
    this.formHandle()?.submit();
  }

  protected persist(call: Observable<number | null | undefined>, existingId: number | null): void {
    const stillHere: () => boolean = this.pagePanel.watchSession();
    this.changes.run(() => call, {
      success: existingId === null ? 'Rule added' : 'Rule saved',
      fallback: 'Failed to save the rule.',
      reason: goneReason,
      onDone: (created: number | null | undefined): void => {
        if (stillHere()) {
          this.formHandle()?.form.markAsPristine();
          this.selectedRuleId.set(existingId ?? (created as number));
          this.show('rule');
        }
        this.loadRules();
      },
      onFail: (error: HttpErrorResponse, message: string): boolean => {
        if (!stillHere()) return this.reloadElsewhere(error);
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
    const stillHere: () => boolean = this.pagePanel.watchSession();
    this.changes.run(() => this.removeRule(rule.id), {
      success: 'Rule deleted',
      fallback: 'Failed to delete rule.',
      reason: goneReason,
      onDone: (): void => {
        if (stillHere()) {
          this.formHandle()?.form.markAsPristine();
          this.pagePanel.forgetOpener();
          this.closePanel();
        }
        this.loadRules();
      },
      onFail: (error: HttpErrorResponse): boolean =>
        stillHere() ? this.reloadIfGone(error) : this.reloadElsewhere(error),
    });
  }

  private reloadElsewhere(error: HttpErrorResponse): false {
    if (isGone(error)) this.loadRules();
    return false;
  }

  private reloadIfGone(error: HttpErrorResponse): boolean {
    if (!isGone(error)) return false;
    this.formHandle()?.form.markAsPristine();
    this.loadRules();
    return true;
  }

  private show(mode: RulePanelMode): void {
    if (mode !== this.panelMode()) this.resetDraft();
    this.pagePanel.go(mode);
  }
}
