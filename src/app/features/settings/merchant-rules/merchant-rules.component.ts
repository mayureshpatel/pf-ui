import {
  ChangeDetectionStrategy,
  Component,
  inject,
  OnInit,
  output,
  OutputEmitterRef,
  signal,
  viewChild,
  WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { finalize, Observable } from 'rxjs';
import { SkeletonModule } from 'primeng/skeleton';
import { MerchantApiService } from '@features/merchants/services/merchant-api.service';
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
import { RulesPageShellComponent } from '../rules-shell/rules-page-shell.component';
import { RuleFormHandle, RulesPageBase } from '../rules-shell/rules-page-base';
import { RuleRowComponent } from '../rules-shell/rule-row.component';
import { filterMerchantRules, ruleKeywordsText } from '../utils/settings-helpers';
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
export class MerchantRulesComponent extends RulesPageBase<MerchantRule> implements OnInit {
  readonly openMerchant: OutputEmitterRef<Merchant> = output<Merchant>();

  private readonly api: MerchantRuleApiService = inject(MerchantRuleApiService);
  private readonly merchantApi: MerchantApiService = inject(MerchantApiService);
  protected readonly merchants: WritableSignal<Merchant[]> = signal([]);
  protected readonly draft: WritableSignal<MerchantRuleDraft | null> = signal(null);
  protected readonly previewItems: WritableSignal<RuleChangePreview[]> = signal([]);

  private readonly shell = viewChild(RulesPageShellComponent);
  protected readonly ruleForm = viewChild<MerchantRuleEditFormComponent>('ruleForm');

  protected readonly loadFailureMessage: string = 'Failed to load merchant rules.';

  protected fetchRules(): Observable<MerchantRule[]> {
    return this.api.getRules();
  }

  protected removeRule(id: number): Observable<unknown> {
    return this.api.deleteRule(id);
  }

  protected filterRules(rules: MerchantRule[], search: string): MerchantRule[] {
    return filterMerchantRules(rules, search);
  }

  protected formHandle(): RuleFormHandle | undefined {
    return this.ruleForm();
  }

  protected focusShellPanel(): void {
    this.shell()?.focusPanel();
  }

  protected resetDraft(): void {
    this.draft.set(null);
  }

  ngOnInit(): void {
    this.loadRules();
    this.loadMerchants();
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

  saveRule(
    request: MerchantRuleCreateRequest | MerchantRuleUpdateRequest | MerchantRuleNewMerchantRequest,
  ): void {
    if (this.saving() || 'newMerchantName' in request) return;
    const call: Observable<number | null | undefined> =
      'id' in request
        ? this.api.updateRule(request)
        : this.api.createRule(request as MerchantRuleCreateRequest);
    this.persist(call, 'id' in request ? request.id : null);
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
}
