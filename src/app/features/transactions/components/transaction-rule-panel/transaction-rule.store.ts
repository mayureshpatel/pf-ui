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
import { Observable } from 'rxjs';
import { PagePanel } from '@core/services/page-panel';
import { PageSave, PageSaveOptions } from '@core/services/page-save';
import { MerchantApiService } from '@core/services/merchant-api.service';
import { ToastService } from '@core/services/toast.service';
import { CategoryApiService } from '@features/categories/services/category-api.service';
import {
  RuleCreateValue,
  RuleEditFormComponent,
} from '@features/rules/category-rules/components/rule-edit-form/rule-edit-form.component';
import {
  merchantMatchConfig,
  RuleMatchConfig,
} from '@features/rules/category-rules/components/rule-match-list/rule-match-config';
import { CategoryRuleApiService } from '@features/rules/category-rules/services/category-rule-api.service';
import { MerchantRuleEditFormComponent } from '@features/rules/merchant-rules/components/merchant-rule-edit-form/merchant-rule-edit-form.component';
import { MerchantRuleApiService } from '@features/rules/merchant-rules/merchant-rule-api.service';
import { RuleApplicationApiService } from '@features/rules/services/rule-application-api.service';
import { RuleKind } from '@features/rules/utils/rule-kind';
import { CategoryGroup } from '@models/category.model';
import {
  CategoryRuleApplyResult,
  CategoryRuleCreateRequest,
  CategoryRuleUpdateRequest,
  CreateBothAndApplyResult,
  RuleApplicationUndoResult,
  RuleDraft,
} from '@models/category-rule.model';
import { Merchant } from '@models/merchant.model';
import {
  MerchantRuleApplyResult,
  MerchantRuleApplyRule,
  MerchantRuleCreateRequest,
  MerchantRuleDraft,
  MerchantRuleNewMerchantRequest,
  MerchantRuleUpdateRequest,
} from '@models/merchant-rule.model';
import { PageResponse, Transaction } from '@models/transaction.model';
import { NEW_MERCHANT_ID } from '@shared/utils/merchant-options';

interface RuleStart {
  key: number;
  keyword: string;
  context: Transaction[];
}

interface RuleOutcome extends UndoOffer {
  changed: number;
}

interface UndoOffer {
  message: string;
  category?: CategoryRuleApplyResult;
  merchant?: MerchantRuleApplyResult;
}

const NO_ROWS_CHANGED = 'Rule added, no transactions changed';
const UNDO_FAILED = 'Could not undo the rule. Nothing was changed.';

const RULE_MERCHANT_PAGE_SIZE = 2000;

export type TransactionRuleForm = RuleEditFormComponent | MerchantRuleEditFormComponent;

export interface TransactionRuleOptions {
  panel: Pick<PagePanel<string>, 'confirmDiscard' | 'watchSession'>;
  form: () => TransactionRuleForm | undefined;
  close: () => void;
  rulesChanged: () => void;
  rowsChanged: () => void;
}

export class TransactionRuleStore {
  private readonly categoryApi: CategoryApiService = inject(CategoryApiService);
  private readonly merchantApi: MerchantApiService = inject(MerchantApiService);
  private readonly ruleApi: CategoryRuleApiService = inject(CategoryRuleApiService);
  private readonly merchantRuleApi: MerchantRuleApiService = inject(MerchantRuleApiService);
  private readonly ruleApplicationApi: RuleApplicationApiService =
    inject(RuleApplicationApiService);
  private readonly toast: ToastService = inject(ToastService);
  private readonly injector: Injector = inject(Injector);
  private readonly destroyRef: DestroyRef = inject(DestroyRef);

  readonly start: WritableSignal<RuleStart | null> = signal<RuleStart | null>(null);

  readonly draft: WritableSignal<RuleDraft | null> = signal<RuleDraft | null>(null);

  readonly undoOffer: WritableSignal<UndoOffer | null> = signal<UndoOffer | null>(null);
  readonly undoMessage: Signal<string | null> = computed(
    (): string | null => this.undoOffer()?.message ?? null,
  );
  private readonly undoChanges: PageSave = new PageSave();

  readonly kind: WritableSignal<RuleKind> = signal<RuleKind>('category');

  readonly kinds: RuleKind[] = ['category', 'merchant', 'both'];

  readonly merchants: WritableSignal<Merchant[]> = signal<Merchant[]>([]);
  private merchantsRequested = false;

  readonly bothMerchant: WritableSignal<Merchant | null> = signal<Merchant | null>(null);

  readonly merchantApplyIds: WritableSignal<number[]> = signal<number[]>([]);

  readonly bothMerchantError: WritableSignal<string | null> = signal<string | null>(null);

  readonly bothMerchantDraft: Signal<MerchantRuleDraft | null> = computed(
    (): MerchantRuleDraft | null => {
      const draft: RuleDraft | null = this.draft();
      const merchant: Merchant | null = this.bothMerchant();
      if (!draft) return null;
      return {
        ...draft,
        merchantId: merchant && merchant.id !== NEW_MERCHANT_ID ? merchant.id : null,
      };
    },
  );

  readonly merchantConfig: RuleMatchConfig = merchantMatchConfig(this.merchantRuleApi);

  readonly applyIds: WritableSignal<number[]> = signal<number[]>([]);

  readonly becomes: WritableSignal<string | null> = signal<string | null>(null);

  readonly saveLabel: Signal<string> = computed((): string => {
    const count: number =
      this.kind() === 'both'
        ? new Set([...this.applyIds(), ...this.merchantApplyIds()]).size
        : this.applyIds().length;
    if (count === 0) return 'Add rule, no transactions changed';
    return `Add rule and update ${count} ${count === 1 ? 'transaction' : 'transactions'}`;
  });

  readonly groups: WritableSignal<CategoryGroup[]> = signal<CategoryGroup[]>([]);

  private sessions = 0;
  private groupsRequested = false;

  private readonly changes: PageSave = new PageSave();
  readonly saving: Signal<boolean> = this.changes.saving;

  constructor(private readonly options: TransactionRuleOptions) {}

  begin(keyword: string, context: Transaction[]): void {
    this.loadGroups();
    this.clear();
    this.start.set({ key: ++this.sessions, keyword, context });
    this.focusKeywords();
  }

  changeKind(kind: RuleKind): void {
    if (kind === this.kind()) return;
    this.options.panel.confirmDiscard((): void => {
      const { keyword, context } = this.start() ?? { keyword: '', context: [] };
      const typed: string | undefined = this.options.form()?.form.controls.keywordsInput.value;
      if (kind !== 'category') this.loadMerchants();
      this.clear();
      this.kind.set(kind);
      this.start.set({ key: ++this.sessions, keyword: typed ?? keyword, context });
      this.focusKeywords();
    });
  }

  clear(): void {
    this.start.set(null);
    this.draft.set(null);
    this.applyIds.set([]);
    this.merchantApplyIds.set([]);
    this.bothMerchant.set(null);
    this.bothMerchantError.set(null);
    this.becomes.set(null);
    this.kind.set('category');
  }

  private focusKeywords(): void {
    afterNextRender(
      { read: (): void => this.options.form()?.focusKeywords() },
      { injector: this.injector },
    );
  }

  selectMerchantMatches(ids: number[]): void {
    this.merchantApplyIds.set(ids);
  }

  selectMatches(ids: number[]): void {
    this.applyIds.set(ids);
  }

  private loadMerchants(): void {
    if (this.merchantsRequested) return;
    this.merchantsRequested = true;
    this.merchantApi
      .getMerchants(null, { page: 0, size: RULE_MERCHANT_PAGE_SIZE, sort: 'name' })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page: PageResponse<Merchant>): void => this.merchants.set(page.content),
        error: (): void => {
          this.merchantsRequested = false;
          this.toast.error('Failed to load merchants.');
        },
      });
  }

  saveMerchantRule(
    value: MerchantRuleCreateRequest | MerchantRuleUpdateRequest | MerchantRuleNewMerchantRequest,
  ): void {
    if ('id' in value) return;
    const ids: number[] = this.applyIds();
    if (ids.length === 0 && !('newMerchantName' in value)) {
      this.addRule(() => this.merchantRuleApi.createRule(value));
      return;
    }
    this.addAndApplyRule(
      () => this.merchantRuleApi.createAndApply({ rule: value, transactionIds: ids }),
      (result: MerchantRuleApplyResult): RuleOutcome =>
        ruleOutcome(result.changes.length, { merchant: result }),
      'newMerchantName' in value,
    );
  }

  private loadGroups(): void {
    if (this.groupsRequested) return;
    this.groupsRequested = true;
    this.categoryApi
      .getGroupedCategories()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (groups: CategoryGroup[]): void => this.groups.set(groups),
        error: (): void => {
          this.groupsRequested = false;
          this.toast.error('Failed to load categories.');
        },
      });
  }

  saveCategoryRule(value: RuleCreateValue | CategoryRuleUpdateRequest): void {
    if ('id' in value) return;
    const rule: CategoryRuleCreateRequest = value as CategoryRuleCreateRequest;
    if (this.kind() === 'both') {
      this.saveBoth(rule);
      return;
    }
    const ids: number[] = this.applyIds();
    if (ids.length === 0) {
      this.addRule(() => this.ruleApi.createRule(rule));
      return;
    }
    this.addAndApplyRule(
      () => this.ruleApi.createAndApply({ rule, transactionIds: ids }),
      (result: CategoryRuleApplyResult): RuleOutcome =>
        ruleOutcome(result.changes.length, { category: result }),
    );
  }

  private saveBoth(category: CategoryRuleCreateRequest): void {
    const merchant: Merchant | null = this.bothMerchant();
    if (!merchant) {
      this.bothMerchantError.set('Choose a merchant.');
      return;
    }
    this.bothMerchantError.set(null);
    const shared = {
      keywords: category.keywords,
      matchType: category.matchType,
      priority: category.priority,
      minAmount: category.minAmount,
      maxAmount: category.maxAmount,
    };
    const merchantRule: MerchantRuleApplyRule =
      merchant.id === NEW_MERCHANT_ID
        ? { ...shared, newMerchantName: merchant.name }
        : { ...shared, merchantId: merchant.id };
    this.addAndApplyRule(
      () =>
        this.ruleApplicationApi.createBothAndApply({
          category: { rule: category, transactionIds: this.applyIds() },
          merchant: { rule: merchantRule, transactionIds: this.merchantApplyIds() },
        }),
      bothRulesOutcome,
      merchant.id === NEW_MERCHANT_ID,
    );
  }

  private addRule(request: () => Observable<number>): void {
    this.saveNewRule(request, {
      success: NO_ROWS_CHANGED,
      onDone: (): void => this.options.rulesChanged(),
    });
  }

  private addAndApplyRule<T>(
    request: () => Observable<T>,
    describe: (result: T) => RuleOutcome,
    createsMerchant = false,
  ): void {
    this.saveNewRule(request, {
      success: (result: T): string => describe(result).message,
      shownOnPage: (result: T): boolean => describe(result).changed > 0,
      onDone: (result: T): void => {
        const { changed, ...offer } = describe(result);
        if (createsMerchant) this.merchantsRequested = false;
        this.undoOffer.set(changed > 0 ? offer : null);
        this.options.rowsChanged();
      },
    });
  }

  private saveNewRule<T>(
    request: () => Observable<T>,
    options: Pick<PageSaveOptions<T>, 'success' | 'shownOnPage' | 'onDone'>,
  ): void {
    const stillHere: () => boolean = this.options.panel.watchSession();
    this.changes.run(request, {
      ...options,
      onDone: (result: T): void => {
        if (stillHere()) {
          this.options.form()?.form.markAsPristine();
          this.options.close();
        }
        options.onDone?.(result);
      },
      fallback: 'Failed to save the rule.',
      onFail: (_error: HttpErrorResponse, message: string): boolean => {
        const form = stillHere() ? this.options.form() : undefined;
        form?.errorMessage.set(message);
        return form !== undefined;
      },
    });
  }

  undo(): void {
    const offer: UndoOffer | null = this.undoOffer();
    if (!offer) return;
    this.undoChanges.run(
      () =>
        this.ruleApplicationApi.undo({
          ...(offer.category ? { category: offer.category } : {}),
          ...(offer.merchant ? { merchant: offer.merchant } : {}),
        }),
      {
        success: undoneMessage,
        fallback: UNDO_FAILED,
        reason: (): string => UNDO_FAILED,
        onDone: (): void => {
          this.undoOffer.set(null);
          this.options.rowsChanged();
        },
        onFail: (): boolean => {
          this.undoOffer.set(null);
          return false;
        },
      },
    );
  }

  dismissUndo(): void {
    this.undoOffer.set(null);
  }
}

function ruleOutcome(changed: number, offer: Omit<UndoOffer, 'message'>): RuleOutcome {
  const message: string =
    changed === 0
      ? NO_ROWS_CHANGED
      : `Rule added. ${changed} ${changed === 1 ? 'transaction' : 'transactions'} updated.`;
  return { changed, message, ...offer };
}

function bothRulesOutcome(result: CreateBothAndApplyResult): RuleOutcome {
  const { category, merchant } = result;
  const categorized: number = category.changes.length;
  const merchants: number = merchant.changes.length;
  const changed: number = categorized + merchants;
  const message: string =
    changed === 0
      ? 'Rules added, no transactions changed'
      : `Rules added. ${categorized} ${categorized === 1 ? 'transaction' : 'transactions'} categorized, ${merchants} given a merchant.`;
  return { changed, message, category, merchant };
}

function undoneMessage(undone: RuleApplicationUndoResult): string {
  const left: number = undone.skippedTransactionIds.length;
  const restored = `${undone.restoredCount} ${undone.restoredCount === 1 ? 'transaction' : 'transactions'} restored`;
  return left > 0
    ? `Rule undone. ${restored}; ${left} changed since and ${left === 1 ? 'was' : 'were'} left alone.`
    : `Rule undone. ${restored}.`;
}
