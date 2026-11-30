import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  Injector,
  OnInit,
  output,
  OutputEmitterRef,
  Signal,
  signal,
  viewChild,
  WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { finalize, Subscription } from 'rxjs';
import { ConfirmationService } from 'primeng/api';
import { SkeletonModule } from 'primeng/skeleton';
import { MerchantApiService } from '@features/merchants/services/merchant-api.service';
import { ToastService } from '@core/services/toast.service';
import { Merchant } from '@models/merchant.model';
import { PageResponse } from '@models/transaction.model';
import { RuleChangePreview } from '@models/category-rule.model';
import {
  MerchantRule,
  MerchantRuleChangePreview,
  MerchantRuleCreateRequest,
  MerchantRuleDraft,
  MerchantRuleUpdateRequest,
  MerchantRuleNewMerchantRequest,
} from '@models/merchant-rule.model';
import { RulePanelMode, RulesPageShellComponent } from '../rules-shell/rules-page-shell.component';
import { RuleRowComponent } from '../rules-shell/rule-row.component';
import { SettingsGuard } from '../settings.guard';
import { filterMerchantRules, ruleKeywordsText, sortRules } from '../utils/settings-helpers';
import { ApplyRulesDialogComponent } from '../category-rules/components/apply-rules-dialog/apply-rules-dialog.component';
import {
  merchantMatchConfig,
  RULE_MATCH_CONFIG,
} from '../category-rules/components/rule-match-list/rule-match-config';
import { RuleMatchListComponent } from '../category-rules/components/rule-match-list/rule-match-list.component';
import { MerchantRuleEditFormComponent } from './components/merchant-rule-edit-form/merchant-rule-edit-form.component';
import { MerchantRuleApiService } from './merchant-rule-api.service';

const MERCHANT_PAGE_SIZE = 2000;

@Component({
  selector: 'app-merchant-rules',
  standalone: true,
  imports: [
    SkeletonModule,
    RulesPageShellComponent,
    RuleRowComponent,
    MerchantRuleEditFormComponent,
    RuleMatchListComponent,
    ApplyRulesDialogComponent,
  ],
  templateUrl: './merchant-rules.component.html',
  providers: [
    {
      provide: RULE_MATCH_CONFIG,
      useFactory: () => merchantMatchConfig(inject(MerchantRuleApiService)),
    },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MerchantRulesComponent implements OnInit {
  readonly openMerchant: OutputEmitterRef<Merchant> = output<Merchant>();

  private readonly api: MerchantRuleApiService = inject(MerchantRuleApiService);
  private readonly merchantApi: MerchantApiService = inject(MerchantApiService);
  private readonly toast: ToastService = inject(ToastService);
  private readonly confirmationService: ConfirmationService = inject(ConfirmationService);
  private readonly destroyRef: DestroyRef = inject(DestroyRef);
  private readonly injector: Injector = inject(Injector);
  private readonly guard: SettingsGuard | null = inject(SettingsGuard, { optional: true });

  protected readonly rules: WritableSignal<MerchantRule[]> = signal([]);
  protected readonly merchants: WritableSignal<Merchant[]> = signal([]);
  protected readonly loading: WritableSignal<boolean> = signal(false);
  protected readonly loadError: WritableSignal<boolean> = signal(false);
  protected readonly loadedOnce: WritableSignal<boolean> = signal(false);
  protected readonly saving: WritableSignal<boolean> = signal(false);
  protected readonly applying: WritableSignal<boolean> = signal(false);
  protected readonly search: WritableSignal<string> = signal('');
  protected readonly panelMode: WritableSignal<RulePanelMode> = signal('overview');
  protected readonly selectedRuleId: WritableSignal<number | null> = signal(null);
  protected readonly showApplyDialog: WritableSignal<boolean> = signal(false);
  protected readonly draft: WritableSignal<MerchantRuleDraft | null> = signal(null);
  protected readonly previewItems: WritableSignal<RuleChangePreview[]> = signal([]);

  protected readonly visibleRules: Signal<MerchantRule[]> = computed((): MerchantRule[] =>
    sortRules(filterMerchantRules(this.rules(), this.search())),
  );
  protected readonly selectedRule: Signal<MerchantRule | null> = computed(
    (): MerchantRule | null =>
      this.rules().find((r: MerchantRule): boolean => r.id === this.selectedRuleId()) ?? null,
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

  private readonly shell = viewChild(RulesPageShellComponent);
  protected readonly ruleForm = viewChild<MerchantRuleEditFormComponent>('ruleForm');
  private loadSubscription: Subscription | null = null;
  private loadRun = 0;
  private focusReturn: HTMLElement | null = null;

  private readonly isDirty = (): boolean =>
    this.panelMode() !== 'overview' && !!this.ruleForm()?.form.dirty;

  constructor() {
    this.guard?.register(this.isDirty);
    this.destroyRef.onDestroy((): void => this.guard?.unregister(this.isDirty));
  }

  ngOnInit(): void {
    this.loadRules();
    this.loadMerchants();
  }

  loadRules(afterLoad?: () => void): void {
    this.loadSubscription?.unsubscribe();
    const run: number = ++this.loadRun;
    this.loading.set(true);
    this.loadError.set(false);
    this.loadSubscription = this.api
      .getRules()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => {
          if (run === this.loadRun) this.loading.set(false);
        }),
      )
      .subscribe({
        next: (data: MerchantRule[]): void => {
          this.rules.set(data);
          this.loadedOnce.set(true);
          this.afterRulesLoaded(data);
          afterLoad?.();
        },
        error: (err: unknown): void => {
          console.error('Failed to load rules:', err);
          this.toast.error('Failed to load merchant rules.');
          if (this.panelMode() === 'overview') this.rules.set([]);
          this.loadError.set(true);
        },
      });
  }

  private afterRulesLoaded(data: MerchantRule[]): void {
    if (data.length === 0) {
      if (this.panelMode() === 'rule') this.toast.info('That rule no longer exists.');
      this.selectedRuleId.set(null);
      this.panelMode.set('add');
      return;
    }
    if (
      this.panelMode() === 'rule' &&
      !data.some((r: MerchantRule) => r.id === this.selectedRuleId())
    ) {
      this.toast.info('That rule no longer exists.');
      this.closePanel();
    }
  }

  private loadMerchants(): void {
    this.merchantApi
      .getMerchants(null, { page: 0, size: MERCHANT_PAGE_SIZE, sort: 'name' })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page: PageResponse<Merchant>): void => this.merchants.set(page.content),
        error: (err: unknown): void => {
          console.error('Failed to load merchants:', err);
          this.toast.error('Failed to load merchants.');
        },
      });
  }

  openRule(rule: MerchantRule): void {
    if (this.panelMode() === 'rule' && this.selectedRuleId() === rule.id) return;
    this.confirmDiscardIfDirty((): void => {
      this.selectedRuleId.set(rule.id);
      this.go('rule');
    });
  }

  startAdd(): void {
    if (this.panelMode() === 'add') {
      this.shell()?.focusPanel();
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
    this.ruleForm()?.submit();
  }

  saveRule(
    request: MerchantRuleCreateRequest | MerchantRuleUpdateRequest | MerchantRuleNewMerchantRequest,
  ): void {
    if (this.saving() || 'newMerchantName' in request) return;
    this.saving.set(true);
    const editing: boolean = 'id' in request;
    const call =
      'id' in request
        ? this.api.updateRule(request)
        : this.api.createRule(request as MerchantRuleCreateRequest);
    call
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => this.saving.set(false)),
      )
      .subscribe({
        next: (created: number | null | undefined): void => {
          const id: number = 'id' in request ? request.id : (created as number);
          this.ruleForm()?.form.markAsPristine();
          this.toast.success(editing ? 'Rule saved' : 'Rule added');
          this.selectedRuleId.set(id);
          this.go('rule');
          this.loadRules();
        },
        error: (err: HttpErrorResponse): void => {
          console.error('Saving the rule failed:', err);
          if (this.isGone(err)) {
            this.ruleForm()?.form.markAsPristine();
            this.loadRules();
            return;
          }
          this.ruleForm()?.errorMessage.set(err.error?.detail || 'Failed to save the rule.');
        },
      });
  }

  deleteSelected(): void {
    const rule: MerchantRule | null = this.selectedRule();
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

  private performDelete(rule: MerchantRule): void {
    if (this.saving()) return;
    this.saving.set(true);
    this.api
      .deleteRule(rule.id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => this.saving.set(false)),
      )
      .subscribe({
        next: (): void => {
          this.toast.success('Rule deleted');
          this.ruleForm()?.form.markAsPristine();
          this.focusReturn = null;
          this.closePanel();
          this.loadRules();
        },
        error: (err: HttpErrorResponse): void => {
          console.error('Delete failed:', err);
          if (this.isGone(err)) {
            this.ruleForm()?.form.markAsPristine();
            this.loadRules();
            return;
          }
          this.toast.error(err.error?.detail || 'Failed to delete rule.');
        },
      });
  }

  private isGone(err: HttpErrorResponse): boolean {
    return err.status === 403 || err.status === 404;
  }

  openApplyPreview(): void {
    if (this.applying()) return;
    this.applying.set(true);
    this.api
      .previewApply()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => this.applying.set(false)),
      )
      .subscribe({
        next: (items: MerchantRuleChangePreview[]): void => {
          if (items.length === 0) {
            this.toast.info('No transactions without a merchant match your current rules.');
            return;
          }
          this.previewItems.set(
            items.map((item: MerchantRuleChangePreview): RuleChangePreview => ({
              description: item.description,
              oldValue: '',
              newValue: item.merchant?.name ?? '',
              decidedBy: item.rule
                ? `${ruleKeywordsText(item.rule.keywords)} (priority ${item.rule.priority})`
                : '',
            })),
          );
          this.showApplyDialog.set(true);
        },
        error: (err: HttpErrorResponse): void => {
          console.error('Preview failed:', err);
          this.toast.error(err.error?.detail || 'Failed to generate rule preview.');
        },
      });
  }

  confirmApply(): void {
    if (this.applying()) return;
    this.applying.set(true);
    this.api
      .applyRules()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => this.applying.set(false)),
      )
      .subscribe({
        next: (changed: number): void => {
          this.showApplyDialog.set(false);
          this.toast.success(
            changed === 1
              ? '1 transaction got a merchant.'
              : `${changed} transactions got a merchant.`,
          );
        },
        error: (err: HttpErrorResponse): void => {
          console.error('Rule application failed:', err);
          this.toast.error(err.error?.detail || 'Failed to apply rules.');
        },
      });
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
    if (mode !== this.panelMode()) this.draft.set(null);
    this.panelMode.set(mode);
    afterNextRender(
      (): void => {
        const target: HTMLElement | null = this.focusReturn;
        if (mode === 'overview' && target?.isConnected) {
          target.focus();
        } else {
          this.shell()?.focusPanel();
        }
        if (mode === 'overview') this.focusReturn = null;
      },
      { injector: this.injector },
    );
  }
}
