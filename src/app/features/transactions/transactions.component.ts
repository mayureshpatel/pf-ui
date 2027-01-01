import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  OnInit,
  Signal,
  signal,
  untracked,
  viewChild,
  WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Params, Router } from '@angular/router';
import {
  catchError,
  finalize,
  forkJoin,
  map,
  Observable,
  of,
  skip,
  Subscription,
  switchMap,
} from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { PaginatorModule } from 'primeng/paginator';
import { ConfirmationService, SelectItemGroup } from 'primeng/api';

import {
  PageResponse,
  Transaction,
  TransactionCreateRequest,
  TransactionFilter,
  TransactionFormSaveEvent,
  TransactionState,
  TransactionType,
  TransactionUpdateRequest,
  RuleCoverage,
} from '@models/transaction.model';
import { Account } from '@models/account.model';
import { Category, CategoryGroup } from '@models/category.model';
import {
  CategoryRuleCreateRequest,
  CategoryRuleUpdateRequest,
  RuleDraft,
  CategoryRuleApplyResult,
  RuleApplicationUndoResult,
  CreateBothAndApplyResult,
} from '@models/category-rule.model';
import { Merchant } from '@models/merchant.model';
import { Tag } from '@models/tag.model';
import { TransactionApiService } from './services/transaction-api.service';
import { TransactionUrlStateService } from './services/transaction-url-state.service';
import { ReviewCountService } from '@core/services/review-count.service';
import { isSameTransactionState } from './utils/transaction-state';
import {
  describeEmptyPeriod,
  hasAnyFilter,
  hasOnlyPeriodFilter,
  presetRange,
} from './utils/transaction-period';
import { UNCATEGORIZED } from './utils/transaction-filter-chips';
import { TransactionFilterBarComponent } from './components/transaction-filter-bar/transaction-filter-bar.component';
import {
  ReviewTab,
  reviewTabId,
  TRANSACTIONS_TABPANEL_ID,
  TransactionReviewTabsComponent,
} from './components/transaction-review-tabs/transaction-review-tabs.component';
import { TransactionListComponent } from './components/transaction-list/transaction-list.component';
import { TransactionBulkBarComponent } from './components/transaction-bulk-bar/transaction-bulk-bar.component';
import { GridHighlights, NO_HIGHLIGHTS } from './utils/grid-highlights';
import { sharedKeyword, trimmedKeyword } from './utils/rule-keyword';
import { MerchantRuleEditFormComponent } from '@features/settings/merchant-rules/components/merchant-rule-edit-form/merchant-rule-edit-form.component';
import { MerchantRuleApiService } from '@features/settings/merchant-rules/merchant-rule-api.service';
import {
  merchantMatchConfig,
  RuleMatchConfig,
} from '@features/settings/category-rules/components/rule-match-list/rule-match-config';
import { MerchantApiService } from '@features/merchants/services/merchant-api.service';
import {
  MerchantRuleApplyResult,
  MerchantRuleApplyRule,
  MerchantRuleCreateRequest,
  MerchantRuleDraft,
  MerchantRuleNewMerchantRequest,
  MerchantRuleUpdateRequest,
} from '@models/merchant-rule.model';
import { RuleKind } from './utils/rule-kind';
import { NEW_MERCHANT_ID } from '@features/settings/merchant-rules/utils/merchant-options';
import { MerchantPickerComponent } from './components/merchant-picker/merchant-picker.component';
import { RuleKindChooserComponent } from './components/rule-kind-chooser/rule-kind-chooser.component';
import { RuleApplicationApiService } from './services/rule-application-api.service';
import { UndoToastComponent } from './components/undo-toast/undo-toast.component';
import { TransactionGridToolbarComponent } from './components/transaction-grid-toolbar/transaction-grid-toolbar.component';
import { SidePanelComponent } from '@shared/components/side-panel/side-panel.component';
import { TransactionEditFormComponent } from './components/transaction-edit-form/transaction-edit-form.component';
import { TransactionBulkFormComponent } from './components/transaction-bulk-form/transaction-bulk-form.component';
import { AccountApiService } from '@features/accounts/services/account-api.service';
import { CategoryApiService } from '@features/categories/services/category-api.service';
import { TagApiService } from '@features/tags/services/tag-api.service';
import { ToastService } from '@core/services/toast.service';
import { ScreenToolbarComponent } from '@shared/components/screen-toolbar/screen-toolbar';
import { CsvImportDialogComponent } from './components/csv-import-dialog/csv-import-dialog.component';
import { TransferMatchingDialogComponent } from './components/transfer-matching-dialog/transfer-matching-dialog.component';
import { BulkEditData } from './components/transaction-bulk-form/transaction-bulk-form.component';
import { FormatCurrencyPipe } from '@shared/pipes/format-currency.pipe';
import { toApiDateTimeString } from '@shared/utils/transaction.utils';
import { focusAfterClear } from '@shared/utils/focus-after-clear';
import { EmptyStateComponent } from '@shared/components/empty-state/empty-state.component';
import { SkeletonModule } from 'primeng/skeleton';
import { PageErrorStateComponent } from '@shared/components/page-error-state/page-error-state.component';
import { CategoryRuleApiService } from '@features/settings/category-rules/services/category-rule-api.service';
import {
  RuleCreateValue,
  RuleEditFormComponent,
} from '@features/settings/category-rules/components/rule-edit-form/rule-edit-form.component';
import { RuleMatchListComponent } from '@features/settings/category-rules/components/rule-match-list/rule-match-list.component';

export type TransactionPanelMode = 'closed' | 'single' | 'create' | 'bulk' | 'rule';

interface RuleStart {
  key: number;
  keyword: string;
  context: Transaction[];
}

interface UndoOffer {
  message: string;
  category?: CategoryRuleApplyResult;
  merchant?: MerchantRuleApplyResult;
}

const NO_ROWS_CHANGED = 'Rule added, no transactions changed';

const RULE_MERCHANT_PAGE_SIZE = 2000;

interface TransactionDraft {
  savedId: number | null;
  savedTagIds: number[];
}

interface TagChange {
  tagId: number;
  request: Observable<void>;
}

interface TagSyncResult {
  savedTagIds: number[];
  failed: boolean;
}

const newDraft = (): TransactionDraft => ({ savedId: null, savedTagIds: [] });

@Component({
  selector: 'app-transactions',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ButtonModule,
    PaginatorModule,
    FormatCurrencyPipe,
    TransactionFilterBarComponent,
    TransactionReviewTabsComponent,
    TransactionListComponent,
    TransactionBulkBarComponent,
    TransactionGridToolbarComponent,
    UndoToastComponent,
    RuleKindChooserComponent,
    MerchantPickerComponent,
    MerchantRuleEditFormComponent,
    SidePanelComponent,
    TransactionEditFormComponent,
    TransactionBulkFormComponent,
    ScreenToolbarComponent,
    CsvImportDialogComponent,
    TransferMatchingDialogComponent,
    PageErrorStateComponent,
    EmptyStateComponent,
    SkeletonModule,
    RuleEditFormComponent,
    RuleMatchListComponent,
  ],
  templateUrl: './transactions.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransactionsComponent implements OnInit {
  private readonly transactionApi: TransactionApiService = inject(TransactionApiService);
  private readonly urlState: TransactionUrlStateService = inject(TransactionUrlStateService);
  private readonly accountApi: AccountApiService = inject(AccountApiService);
  private readonly categoryApi: CategoryApiService = inject(CategoryApiService);
  private readonly tagApi: TagApiService = inject(TagApiService);
  private readonly toast: ToastService = inject(ToastService);
  private readonly confirmationService: ConfirmationService = inject(ConfirmationService);
  private readonly ruleApplicationApi: RuleApplicationApiService =
    inject(RuleApplicationApiService);
  private readonly merchantRuleApi: MerchantRuleApiService = inject(MerchantRuleApiService);
  private readonly merchantApi: MerchantApiService = inject(MerchantApiService);
  private readonly route: ActivatedRoute = inject(ActivatedRoute);
  private readonly router: Router = inject(Router);
  private readonly destroyRef: DestroyRef = inject(DestroyRef);
  private readonly injector: Injector = inject(Injector);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef<HTMLElement>);
  private readonly ruleApi: CategoryRuleApiService = inject(CategoryRuleApiService);

  readonly state: WritableSignal<TransactionState> = signal({
    filter: {},
    page: 0,
    size: 20,
    sort: 'date,desc',
  });

  readonly transactions: WritableSignal<Transaction[]> = signal([]);

  readonly accounts: WritableSignal<Account[]> = signal([]);

  readonly categories: WritableSignal<Category[]> = signal([]);

  readonly merchants: WritableSignal<Merchant[]> = signal([]);

  readonly tags: WritableSignal<Tag[]> = signal([]);

  readonly loading: WritableSignal<boolean> = signal(false);

  readonly loadError: WritableSignal<boolean> = signal(false);

  readonly savingTransaction: WritableSignal<boolean> = signal(false);

  readonly bulkSaving: WritableSignal<boolean> = signal(false);

  readonly markingAsTransfer: WritableSignal<boolean> = signal(false);

  readonly unmarkingAsTransfer: WritableSignal<boolean> = signal(false);

  readonly panelMode: WritableSignal<TransactionPanelMode> = signal('closed');

  readonly ruleStart: WritableSignal<RuleStart | null> = signal<RuleStart | null>(null);

  readonly ruleDraft: WritableSignal<RuleDraft | null> = signal<RuleDraft | null>(null);

  readonly undoOffer: WritableSignal<UndoOffer | null> = signal<UndoOffer | null>(null);
  readonly undoMessage: Signal<string | null> = computed(
    (): string | null => this.undoOffer()?.message ?? null,
  );
  private readonly undoing: WritableSignal<boolean> = signal(false);

  readonly ruleKind: WritableSignal<RuleKind> = signal<RuleKind>('category');

  readonly ruleKindOptions: RuleKind[] = ['category', 'merchant', 'both'];

  readonly ruleMerchants: WritableSignal<Merchant[]> = signal<Merchant[]>([]);
  private ruleMerchantsRequested = false;

  readonly bothMerchant: WritableSignal<Merchant | null> = signal<Merchant | null>(null);

  readonly merchantApplyIds: WritableSignal<number[]> = signal<number[]>([]);

  readonly bothMerchantError: WritableSignal<string | null> = signal<string | null>(null);

  readonly bothMerchantDraft: Signal<MerchantRuleDraft | null> = computed(
    (): MerchantRuleDraft | null => {
      const draft: RuleDraft | null = this.ruleDraft();
      const merchant: Merchant | null = this.bothMerchant();
      if (!draft) return null;
      return {
        ...draft,
        merchantId: merchant && merchant.id !== NEW_MERCHANT_ID ? merchant.id : null,
      };
    },
  );

  readonly merchantConfig: RuleMatchConfig = merchantMatchConfig(this.merchantRuleApi);

  readonly ruleApplyIds: WritableSignal<number[]> = signal<number[]>([]);

  readonly ruleBecomes: WritableSignal<string | null> = signal<string | null>(null);

  readonly ruleSaveLabel: Signal<string> = computed((): string => {
    const count: number =
      this.ruleKind() === 'both'
        ? new Set([...this.ruleApplyIds(), ...this.merchantApplyIds()]).size
        : this.ruleApplyIds().length;
    if (count === 0) return 'Add rule, no transactions changed';
    return `Add rule and update ${count} ${count === 1 ? 'transaction' : 'transactions'}`;
  });

  readonly ruleGroups: WritableSignal<CategoryGroup[]> = signal<CategoryGroup[]>([]);

  readonly savingRule: WritableSignal<boolean> = signal(false);

  readonly showImportDialog: WritableSignal<boolean> = signal(false);

  readonly showTransferDialog: WritableSignal<boolean> = signal(false);

  readonly selectedTransactions: WritableSignal<Transaction[]> = signal([]);

  readonly selectedTransaction: WritableSignal<Transaction | null> = signal(null);

  readonly totalRecords: WritableSignal<number> = signal(0);

  readonly transactionTypeOptions: { label: string; value: string }[] = [
    { label: 'Income', value: 'INCOME' },
    { label: 'Expense', value: 'EXPENSE' },
    { label: 'Transfer', value: 'TRANSFER' },
    { label: 'Adjustment', value: 'ADJUSTMENT' },
  ];

  readonly uniqueMerchantNames: Signal<string[]> = computed((): string[] => {
    const names: string[] = this.merchants().map(
      (m: Merchant): string => m.name || 'Unknown Merchant',
    );
    return [...new Set(names)].sort((a: string, b: string): number => a.localeCompare(b));
  });

  readonly groupedCategories: Signal<SelectItemGroup<string>[]> = computed(
    (): SelectItemGroup<string>[] => {
      const categories: Category[] = this.categories();
      const subCategories: Category[] = categories.filter((c: Category): boolean => !!c.parent);

      const groups = new Map<number, SelectItemGroup<string>>();

      subCategories.forEach((cat: Category): void => {
        const parentId: number = cat.parent!.id;
        if (!groups.has(parentId)) {
          groups.set(parentId, {
            label: cat.parent!.name || 'Unknown Category',
            value: parentId,
            items: [],
          });
        }
        groups.get(parentId)!.items.push({
          label: cat.name,
          value: cat.name,
        });
      });

      const result: SelectItemGroup<string>[] = Array.from(groups.values()).sort(
        (a: SelectItemGroup<string>, b: SelectItemGroup<string>): number =>
          a.label.localeCompare(b.label),
      );
      result.unshift({
        label: 'Special',
        value: -1,
        items: [{ label: 'Uncategorized', value: UNCATEGORIZED }],
      });

      return result;
    },
  );

  readonly isEmpty: Signal<boolean> = computed(
    (): boolean => this.transactions().length === 0 && !this.loading(),
  );

  readonly highlights: WritableSignal<GridHighlights> = signal<GridHighlights>(NO_HIGHLIGHTS);

  readonly ruleCoverage: WritableSignal<ReadonlyMap<number, RuleCoverage>> = signal<
    ReadonlyMap<number, RuleCoverage>
  >(new Map());

  readonly selectedIds: Signal<number[]> = computed((): number[] =>
    this.selectedTransactions().map((t: Transaction): number => t.id),
  );

  readonly allSelectedAreTransfers: Signal<boolean> = computed((): boolean => {
    const rows: Transaction[] = this.selectedTransactions();
    return (
      rows.length > 0 &&
      rows.every(
        (t: Transaction): boolean =>
          t.type === TransactionType.TRANSFER ||
          t.type === TransactionType.TRANSFER_IN ||
          t.type === TransactionType.TRANSFER_OUT,
      )
    );
  });

  readonly activeTab: Signal<ReviewTab> = computed((): ReviewTab => {
    const category: string | undefined = this.state().filter.categoryName;
    return category === UNCATEGORIZED || category === '__UNDEFINED__' ? 'NEEDS_CATEGORY' : 'ALL';
  });

  readonly selectionNet: Signal<number> = computed((): number => {
    const net: number = this.selectedTransactions().reduce(
      (sum: number, t: Transaction): number => {
        if (t.type === TransactionType.INCOME || t.type === TransactionType.REFUND) {
          return sum + t.amount;
        }
        if (t.type === TransactionType.EXPENSE) return sum - t.amount;
        return sum;
      },
      0,
    );
    return Math.round(net * 100) / 100;
  });

  readonly pageCount: Signal<number> = computed((): number =>
    Math.max(1, Math.ceil(this.totalRecords() / this.state().size)),
  );

  readonly pageReport: Signal<string> = computed((): string => {
    const total: number = this.totalRecords();
    const { page, size } = this.state();
    const fmt = (n: number): string => n.toLocaleString('en-US');
    if (total === 0) return '';
    return `Showing ${fmt(page * size + 1)} to ${fmt(Math.min((page + 1) * size, total))} of ${fmt(total)}`;
  });

  readonly hasAnyActiveFilter: Signal<boolean> = computed((): boolean =>
    hasAnyFilter(this.state().filter),
  );

  readonly anyTransactionsExist: WritableSignal<boolean | null> = signal<boolean | null>(null);

  readonly emptyKind: Signal<'filtered' | 'period' | 'none' | 'checking'> = computed(() => {
    const filter: TransactionFilter = this.state().filter;
    if (hasAnyFilter(filter) && !hasOnlyPeriodFilter(filter)) return 'filtered';
    if (!hasOnlyPeriodFilter(filter)) return 'none';
    const exists: boolean | null = this.anyTransactionsExist();
    if (exists === null) return 'checking';
    return exists ? 'period' : 'none';
  });

  readonly emptyPeriodMessage: Signal<string> = computed((): string =>
    describeEmptyPeriod(
      { startDate: this.state().filter.startDate, endDate: this.state().filter.endDate },
      new Date(),
    ),
  );

  protected readonly tabPanelId: string = TRANSACTIONS_TABPANEL_ID;
  readonly activeTabId: Signal<string> = computed((): string => reviewTabId(this.activeTab()));

  readonly panelTitle: Signal<string> = computed((): string => {
    switch (this.panelMode()) {
      case 'create':
        return 'New transaction';
      case 'bulk':
        return `${this.selectedTransactions().length} selected`;
      case 'rule':
        return 'Create rule';
      default: {
        const transaction: Transaction | null = this.selectedTransaction();
        const name: string | undefined = transaction?.merchant?.name || transaction?.description;
        return name ? `Edit ${name}` : 'Edit transaction';
      }
    }
  });

  protected readonly reviewCounts: ReviewCountService = inject(ReviewCountService);
  private readonly list: Signal<ElementRef<HTMLElement> | undefined> = viewChild('list', {
    read: ElementRef,
  });
  private readonly editForm: Signal<TransactionEditFormComponent | undefined> =
    viewChild<TransactionEditFormComponent>('editForm');
  private readonly bulkForm: Signal<TransactionBulkFormComponent | undefined> =
    viewChild<TransactionBulkFormComponent>('bulkForm');
  private readonly ruleForm: Signal<RuleEditFormComponent | undefined> =
    viewChild<RuleEditFormComponent>('ruleForm');
  private readonly merchantRuleForm: Signal<MerchantRuleEditFormComponent | undefined> =
    viewChild<MerchantRuleEditFormComponent>('merchantRuleForm');

  private listRequest: Subscription | null = null;
  private anyTransactionsRequest: Subscription | null = null;
  private coverageRequest: Subscription | null = null;

  private pageChanged = false;

  private draft: TransactionDraft = newDraft();

  private ruleSessions = 0;
  private ruleGroupsRequested = false;
  private ruleOpener: HTMLElement | null = null;

  readonly panelValid: Signal<boolean> = computed((): boolean => {
    if (this.panelMode() === 'bulk') return this.bulkForm()?.valid() ?? false;
    return true;
  });

  constructor() {
    effect((): void => {
      const rows: Transaction[] = this.transactions();
      const on: boolean = this.highlights().ruleCovers;
      untracked((): void => this.loadRuleCoverage(on ? rows : []));
    });

    effect((): void => {
      const state: TransactionState = this.state();
      this.updateUrlParams(state);

      untracked((): void => {
        this.loadTransactions();
      });
    });
  }

  ngOnInit(): void {
    this.hydrateFromParams(this.route.snapshot.queryParams);
    this.handleActionParam(this.route.snapshot.queryParams);
    this.loadAccounts();
    this.loadCategories();
    this.loadMerchants();
    this.loadTags();
    this.reviewCounts.refreshIfStale();

    this.route.queryParams
      .pipe(skip(1), takeUntilDestroyed(this.destroyRef))
      .subscribe((params: Params): void => this.hydrateFromParams(params));
  }

  private handleActionParam(params: Params): void {
    if (params['action'] !== 'review-transfers') return;

    this.showTransferDialog.set(true);
    const rest = { ...params };
    delete rest['action'];
    this.router.navigate([], { queryParams: rest, replaceUrl: true });
  }

  private loadRuleCoverage(rows: Transaction[]): void {
    this.coverageRequest?.unsubscribe();
    this.coverageRequest = null;
    if (rows.length === 0) {
      this.ruleCoverage.set(new Map());
      return;
    }
    this.coverageRequest = this.transactionApi
      .getRuleCoverage(rows.map((t: Transaction): number => t.id))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (coverage: RuleCoverage[]): void =>
          this.ruleCoverage.set(
            new Map(
              coverage.map((c: RuleCoverage): [number, RuleCoverage] => [c.transactionId, c]),
            ),
          ),
        error: (): void => this.ruleCoverage.set(new Map()),
      });
  }

  private refreshRuleCoverage(): void {
    this.loadRuleCoverage(this.highlights().ruleCovers ? this.transactions() : []);
  }

  private reloadAfterChange(): void {
    this.loadTransactions();
    this.reviewCounts.refresh();
  }

  loadTransactions(): void {
    this.listRequest?.unsubscribe();
    this.loading.set(true);
    this.loadError.set(false);
    const { filter, page, size, sort } = this.state();

    this.listRequest = this.transactionApi
      .getTransactions(filter, { page, size, sort })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => this.loading.set(false)),
      )
      .subscribe({
        next: (res: PageResponse<Transaction>): void => {
          this.transactions.set(res.content);
          this.totalRecords.set(res.page.totalElements);
          this.showTopOfListAfterPageChange();
          this.checkForAnyTransactions(res.content.length === 0);
          this.selectedTransactions.set([]);
          if (this.panelMode() === 'bulk') {
            this.closePanel();
          } else if (this.panelMode() === 'single') {
            const current: Transaction | null = this.selectedTransaction();
            const refreshed: Transaction | undefined = res.content.find(
              (t: Transaction): boolean => t.id === current?.id,
            );
            if (refreshed) {
              this.selectedTransaction.set(refreshed);
            } else {
              this.closePanel();
            }
          }
        },
        error: (err: unknown): void => {
          console.error('Failed to load transactions:', err);
          this.toast.error('Failed to refresh ledger.');
          this.transactions.set([]);
          this.totalRecords.set(0);
          this.selectedTransactions.set([]);
          this.loadError.set(true);
          this.pageChanged = false;
        },
      });
  }

  private checkForAnyTransactions(emptyResult: boolean): void {
    this.anyTransactionsRequest?.unsubscribe();
    this.anyTransactionsExist.set(null);
    if (!emptyResult || !hasOnlyPeriodFilter(this.state().filter)) return;
    this.anyTransactionsRequest = this.transactionApi
      .getTransactions({}, { page: 0, size: 1, sort: this.state().sort })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res: PageResponse<Transaction>): void =>
          this.anyTransactionsExist.set(res.page.totalElements > 0),
        error: (): void => this.anyTransactionsExist.set(true),
      });
  }

  private hydrateFromParams(params: Params): void {
    const hydrated: TransactionState = this.urlState.hydrateFromParams(params);
    const useDefaultPeriod: boolean = params['period'] !== 'all' && !hasAnyFilter(hydrated.filter);
    const newState: TransactionState = useDefaultPeriod
      ? {
          ...hydrated,
          filter: { ...hydrated.filter, ...presetRange('THIS_MONTH', new Date()) },
        }
      : hydrated;
    const currentState: TransactionState = this.state();

    if (!isSameTransactionState(newState, currentState)) {
      this.state.set(newState);
    }
  }

  private updateUrlParams(state: TransactionState): void {
    const queryParams: Params = this.urlState.buildQueryParams(state);

    this.router.navigate([], {
      queryParams,
      queryParamsHandling: 'replace',
      replaceUrl: true,
    });
  }

  private loadAccounts(): void {
    this.accountApi
      .getAccounts()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((data: Account[]): void => this.accounts.set(data));
  }

  private loadCategories(): void {
    this.categoryApi
      .getCategoriesWithTransactions()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((data: Category[]): void => this.categories.set(data));
  }

  private loadMerchants(): void {
    this.categoryApi
      .getMerchantsWithTransactions()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((data: Merchant[]): void => this.merchants.set(data));
  }

  private loadTags(): void {
    this.tagApi
      .getTags()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((data: Tag[]): void => this.tags.set(data));
  }

  readonly noMatchTitle: Signal<string> = computed((): string => {
    const search: string = (this.state().filter.description ?? '').trim();
    return search ? `No transactions match "${search}"` : 'No transactions match these filters';
  });

  clearFiltersFromEmpty(): void {
    this.onFilterChange({});
    afterNextRender((): void => focusAfterClear(this.host.nativeElement), {
      injector: this.injector,
    });
  }

  onFilterChange(filter: TransactionFilter): void {
    this.state.update((s: TransactionState) => ({ ...s, filter, page: 0 }));
  }

  onTabChange(tab: ReviewTab): void {
    if (tab === 'ALL' && this.activeTab() === 'ALL') return;
    const filter: TransactionFilter = { ...this.state().filter };
    filter.categoryName = tab === 'NEEDS_CATEGORY' ? UNCATEGORIZED : undefined;
    filter.categoryId = undefined;
    this.onFilterChange(filter);
  }

  onSortChange(sort: string): void {
    this.state.update((s: TransactionState) => ({ ...s, sort, page: 0 }));
  }

  onPageChange(event: { first?: number; rows?: number }): void {
    const rows: number = event.rows ?? this.state().size;
    this.pageChanged = true;
    this.state.update((s: TransactionState) => ({
      ...s,
      size: rows,
      page: Math.floor((event.first ?? 0) / rows),
    }));
  }

  private showTopOfListAfterPageChange(): void {
    if (!this.pageChanged) return;
    this.pageChanged = false;
    afterNextRender(
      (): void => {
        const list: HTMLElement | undefined = this.list()?.nativeElement;
        if (!list) return;
        const margin: number = Number.parseFloat(getComputedStyle(list).scrollMarginTop) || 0;
        if (list.getBoundingClientRect().top < margin) list.scrollIntoView({ block: 'start' });
      },
      { injector: this.injector },
    );
  }

  onMerchantSelection(ids: number[]): void {
    this.merchantApplyIds.set(ids);
  }

  onRuleSelection(ids: number[]): void {
    this.ruleApplyIds.set(ids);
  }

  onHighlightsChange(highlights: GridHighlights): void {
    this.highlights.set(highlights);
  }

  onSelectionChange(ids: number[]): void {
    this.selectedTransactions.set(
      this.transactions().filter((t: Transaction): boolean => ids.includes(t.id)),
    );
    if (ids.length === 0 && this.panelMode() === 'bulk') this.closePanel();
  }

  onEditMore(): void {
    const rows: Transaction[] = this.selectedTransactions();
    if (rows.length === 0) return;
    if (rows.length === 1) {
      this.openEditDialog(rows[0]);
    } else {
      this.confirmDiscardIfDirty((): void => {
        this.clearRuleState();
        this.panelMode.set('bulk');
      });
    }
  }

  onPanelClose(): void {
    this.confirmDiscardIfDirty((): void => this.closePanel());
  }

  private confirmDiscardIfDirty(proceed: () => void): void {
    const mode: TransactionPanelMode = this.panelMode();
    const editing: boolean = mode === 'single' || mode === 'create';
    const dirty: boolean =
      (editing && !!this.editForm()?.form.dirty) ||
      (mode === 'rule' && !!this.activeRuleForm()?.form.dirty);
    if (!dirty) {
      proceed();
      return;
    }
    const focused: HTMLElement | null = document.activeElement as HTMLElement | null;
    this.confirmationService.confirm({
      header: 'Discard changes?',
      message: `You have unsaved changes to this ${mode === 'rule' ? 'rule' : 'transaction'}. Discard them?`,
      acceptLabel: 'Discard',
      rejectLabel: 'Keep editing',
      acceptButtonStyleClass: 'p-button-danger',
      accept: proceed,
      reject: (): void => this.refocus(focused),
    });
  }

  private refocus(target: HTMLElement | null): void {
    if (!target || target === document.body) return;
    afterNextRender(
      { read: (): void => (target.isConnected ? target.focus() : undefined) },
      { injector: this.injector },
    );
  }

  onPickCategory(txn: Transaction): void {
    this.openEditDialog(txn);
  }

  closePanel(): void {
    const wasRule: boolean = this.panelMode() === 'rule';
    const closedId: number | null =
      this.panelMode() === 'single' ? (this.selectedTransaction()?.id ?? null) : null;
    this.panelMode.set('closed');
    this.selectedTransaction.set(null);
    const opener: HTMLElement | null = this.ruleOpener;
    this.clearRuleState();
    if (!wasRule) {
      if (closedId !== null) this.focusOpenerOf(closedId);
      return;
    }
    afterNextRender(
      {
        read: (): void => {
          const page: HTMLElement = this.host.nativeElement;
          const target: HTMLElement | null | undefined = opener?.isConnected
            ? opener
            : (page.querySelector<HTMLElement>('[data-testid="bulk-create-rule"]') ??
              this.firstVisible(
                page,
                '[data-testid="row-checkbox"]:checked, [data-testid="card-row-checkbox"]:checked',
              ));
          target?.focus();
        },
      },
      { injector: this.injector },
    );
  }

  private focusOpenerOf(id: number): void {
    afterNextRender(
      {
        read: (): void => {
          const active: Element | null = document.activeElement;
          if (active && active !== document.body && this.host.nativeElement.contains(active)) {
            return;
          }
          const target: HTMLElement | null =
            this.firstVisible(this.host.nativeElement, `[data-txn-id="${id}"]`) ??
            this.host.nativeElement.querySelector<HTMLElement>('h1');
          target?.focus();
        },
      },
      { injector: this.injector },
    );
  }

  private firstVisible(root: HTMLElement, selector: string): HTMLElement | null {
    return (
      Array.from(root.querySelectorAll<HTMLElement>(selector)).find((el: HTMLElement): boolean =>
        el.checkVisibility(),
      ) ?? null
    );
  }

  onPanelSave(): void {
    switch (this.panelMode()) {
      case 'bulk':
        this.bulkForm()?.submit();
        break;
      case 'rule':
        this.activeRuleForm()?.submit();
        break;
      default:
        this.editForm()?.submit();
    }
  }

  onCreateRuleFromEditForm(): void {
    const txn: Transaction | null = this.selectedTransaction();
    if (txn) this.openRuleForm(trimmedKeyword(txn.description), []);
  }

  onCreateRuleFromSelection(): void {
    const rows: Transaction[] = this.selectedTransactions();
    if (rows.length === 1) {
      this.openRuleForm(trimmedKeyword(rows[0].description), []);
    } else {
      this.openRuleForm(sharedKeyword(rows.map((t: Transaction): string => t.description)), rows);
    }
  }

  private activeRuleForm(): RuleEditFormComponent | MerchantRuleEditFormComponent | undefined {
    return this.ruleKind() === 'merchant' ? this.merchantRuleForm() : this.ruleForm();
  }

  onRuleKindChange(kind: RuleKind): void {
    if (kind === this.ruleKind()) return;
    this.confirmDiscardIfDirty((): void => {
      const keyword: string =
        this.activeRuleForm()?.form.controls.keywordsInput.value ?? this.ruleStart()?.keyword ?? '';
      this.ruleKind.set(kind);
      if (kind !== 'category') this.loadRuleMerchants();
      this.ruleDraft.set(null);
      this.ruleApplyIds.set([]);
      this.merchantApplyIds.set([]);
      this.bothMerchant.set(null);
      this.bothMerchantError.set(null);
      this.ruleBecomes.set(null);
      this.ruleStart.set({
        key: ++this.ruleSessions,
        keyword,
        context: this.ruleStart()?.context ?? [],
      });
      afterNextRender(
        { read: (): void => this.activeRuleForm()?.focusKeywords() },
        { injector: this.injector },
      );
    });
  }

  private loadRuleMerchants(): void {
    if (this.ruleMerchantsRequested) return;
    this.ruleMerchantsRequested = true;
    this.merchantApi
      .getMerchants(null, { page: 0, size: RULE_MERCHANT_PAGE_SIZE, sort: 'name' })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page: PageResponse<Merchant>): void => this.ruleMerchants.set(page.content),
        error: (err: unknown): void => {
          console.error('Failed to load merchants:', err);
          this.ruleMerchantsRequested = false;
          this.toast.error('Failed to load merchants.');
        },
      });
  }

  onSaveMerchantRule(
    value: MerchantRuleCreateRequest | MerchantRuleUpdateRequest | MerchantRuleNewMerchantRequest,
  ): void {
    if (this.savingRule() || 'id' in value) return;
    const ids: number[] = this.ruleApplyIds();
    this.savingRule.set(true);

    if ('newMerchantName' in value) {
      const { newMerchantName, ...rest } = value;
      this.applyMerchantRule({ ...rest, newMerchantName }, ids);
      return;
    }
    if (ids.length === 0) {
      this.merchantRuleApi
        .createRule(value)
        .pipe(
          takeUntilDestroyed(this.destroyRef),
          finalize((): void => this.savingRule.set(false)),
        )
        .subscribe({
          next: (): void => {
            this.merchantRuleForm()?.form.markAsPristine();
            this.toast.success(NO_ROWS_CHANGED);
            this.refreshRuleCoverage();
            this.closePanel();
          },
          error: (err: HttpErrorResponse): void => this.onRuleSaveFailed(err),
        });
      return;
    }
    this.applyMerchantRule(value, ids);
  }

  private applyMerchantRule(rule: MerchantRuleApplyRule, transactionIds: number[]): void {
    const createsMerchant = !!rule.newMerchantName;
    this.merchantRuleApi
      .createAndApply({ rule, transactionIds })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => this.savingRule.set(false)),
      )
      .subscribe({
        next: (result: MerchantRuleApplyResult): void => {
          if (createsMerchant) this.ruleMerchantsRequested = false;
          this.onMerchantRuleApplied(result);
        },
        error: (err: HttpErrorResponse): void => this.onRuleSaveFailed(err),
      });
  }

  private clearRuleState(): void {
    this.ruleStart.set(null);
    this.ruleDraft.set(null);
    this.ruleApplyIds.set([]);
    this.merchantApplyIds.set([]);
    this.bothMerchant.set(null);
    this.bothMerchantError.set(null);
    this.ruleBecomes.set(null);
    this.ruleKind.set('category');
    this.ruleOpener = null;
  }

  private openRuleForm(keyword: string, context: Transaction[]): void {
    const opener: HTMLElement | null = document.activeElement as HTMLElement | null;
    this.confirmDiscardIfDirty((): void => {
      this.loadRuleGroups();
      this.ruleOpener = opener && opener !== document.body ? opener : null;
      this.selectedTransaction.set(null);
      this.ruleDraft.set(null);
      this.ruleApplyIds.set([]);
      this.merchantApplyIds.set([]);
      this.bothMerchant.set(null);
      this.bothMerchantError.set(null);
      this.ruleBecomes.set(null);
      this.ruleKind.set('category');
      this.ruleStart.set({ key: ++this.ruleSessions, keyword, context });
      this.panelMode.set('rule');
      afterNextRender(
        { read: (): void => this.ruleForm()?.focusKeywords() },
        { injector: this.injector },
      );
    });
  }

  private loadRuleGroups(): void {
    if (this.ruleGroupsRequested) return;
    this.ruleGroupsRequested = true;
    this.categoryApi
      .getGroupedCategories()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (groups: CategoryGroup[]): void => this.ruleGroups.set(groups),
        error: (err: unknown): void => {
          console.error('Failed to load categories:', err);
          this.ruleGroupsRequested = false;
          this.toast.error('Failed to load categories.');
        },
      });
  }

  onSaveRule(value: RuleCreateValue | CategoryRuleUpdateRequest): void {
    if (this.savingRule() || 'id' in value) return;
    const rule: CategoryRuleCreateRequest = value as CategoryRuleCreateRequest;
    if (this.ruleKind() === 'both') {
      this.saveBoth(rule);
      return;
    }
    const ids: number[] = this.ruleApplyIds();
    this.savingRule.set(true);

    if (ids.length === 0) {
      this.ruleApi
        .createRule(rule)
        .pipe(
          takeUntilDestroyed(this.destroyRef),
          finalize((): void => this.savingRule.set(false)),
        )
        .subscribe({
          next: (): void => {
            this.ruleForm()?.form.markAsPristine();
            this.toast.success(NO_ROWS_CHANGED);
            this.refreshRuleCoverage();
            this.closePanel();
          },
          error: (err: HttpErrorResponse): void => this.onRuleSaveFailed(err),
        });
      return;
    }

    this.ruleApi
      .createAndApply({ rule, transactionIds: ids })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => this.savingRule.set(false)),
      )
      .subscribe({
        next: (result: CategoryRuleApplyResult): void => this.onRuleApplied(result),
        error: (err: HttpErrorResponse): void => this.onRuleSaveFailed(err),
      });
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
    this.savingRule.set(true);
    this.ruleApplicationApi
      .createBothAndApply({
        category: { rule: category, transactionIds: this.ruleApplyIds() },
        merchant: { rule: merchantRule, transactionIds: this.merchantApplyIds() },
      })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => this.savingRule.set(false)),
      )
      .subscribe({
        next: (result: CreateBothAndApplyResult): void => {
          if (merchant.id === NEW_MERCHANT_ID) this.ruleMerchantsRequested = false;
          this.onBothApplied(result);
        },
        error: (err: HttpErrorResponse): void => this.onRuleSaveFailed(err),
      });
  }

  private onBothApplied(result: CreateBothAndApplyResult): void {
    const categorized: number = result.category.changes.length;
    const merchants: number = result.merchant.changes.length;
    this.afterRuleApplied(
      categorized + merchants,
      { category: result.category, merchant: result.merchant },
      `Rules added. ${categorized} ${categorized === 1 ? 'transaction' : 'transactions'} categorized, ${merchants} given a merchant.`,
      'Rules added, no transactions changed',
    );
  }

  private onRuleSaveFailed(err: HttpErrorResponse): void {
    console.error('Saving the rule failed:', err);
    this.activeRuleForm()?.errorMessage.set(err.error?.detail || 'Failed to save the rule.');
  }

  private onRuleApplied(result: CategoryRuleApplyResult): void {
    this.afterRuleApplied(result.changes.length, { category: result });
  }

  private onMerchantRuleApplied(result: MerchantRuleApplyResult): void {
    this.afterRuleApplied(result.changes.length, { merchant: result });
  }

  private afterRuleApplied(
    changed: number,
    offer: Omit<UndoOffer, 'message'>,
    message?: string,
    nothingChanged: string = NO_ROWS_CHANGED,
  ): void {
    this.activeRuleForm()?.form.markAsPristine();
    if (changed === 0) {
      this.undoOffer.set(null);
      this.toast.success(nothingChanged);
    } else {
      this.undoOffer.set({
        message:
          message ??
          `Rule added. ${changed} ${changed === 1 ? 'transaction' : 'transactions'} updated.`,
        ...offer,
      });
    }
    this.closePanel();
    this.reloadAfterChange();
  }

  undoLastApply(): void {
    const offer: UndoOffer | null = this.undoOffer();
    if (!offer || this.undoing()) return;
    this.undoing.set(true);
    this.ruleApplicationApi
      .undo({
        ...(offer.category ? { category: offer.category } : {}),
        ...(offer.merchant ? { merchant: offer.merchant } : {}),
      })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => this.undoing.set(false)),
      )
      .subscribe({
        next: (undone: RuleApplicationUndoResult): void => {
          this.undoOffer.set(null);
          this.reloadAfterChange();
          const left: number = undone.skippedTransactionIds.length;
          const restored = `${undone.restoredCount} ${undone.restoredCount === 1 ? 'transaction' : 'transactions'} restored`;
          this.toast.success(
            left > 0
              ? `Rule undone. ${restored}; ${left} changed since and ${left === 1 ? 'was' : 'were'} left alone.`
              : `Rule undone. ${restored}.`,
          );
        },
        error: (): void => {
          this.undoOffer.set(null);
          this.toast.error('Could not undo the rule. Nothing was changed.');
        },
      });
  }

  dismissUndo(): void {
    this.undoOffer.set(null);
  }

  openCreateDialog(): void {
    this.confirmDiscardIfDirty((): void => {
      if (this.panelMode() === 'create') this.editForm()?.onShow();
      this.draft = newDraft();
      this.clearRuleState();
      this.selectedTransaction.set(null);
      this.panelMode.set('create');
    });
  }

  openEditDialog(txn: Transaction): void {
    if (this.panelMode() === 'single' && this.selectedTransaction()?.id === txn.id) return;
    this.confirmDiscardIfDirty((): void => {
      this.clearRuleState();
      this.selectedTransaction.set(txn);
      this.panelMode.set('single');
    });
  }

  onSave(event: TransactionFormSaveEvent): void {
    const { request: formData, tagIds } = event;
    const existing: Transaction | null = this.selectedTransaction();
    const draft: TransactionDraft = this.draft;
    const savedId: number | null = existing?.id ?? draft.savedId;
    const savedTagIds: number[] = existing
      ? (existing.tags ?? []).map((t: Tag): number => t.id)
      : draft.savedTagIds;
    this.savingTransaction.set(true);

    const fields: TransactionCreateRequest = {
      accountId: formData.accountId,
      amount: formData.amount,
      transactionDate: toApiDateTimeString(formData.transactionDate),
      description: formData.description || '',
      type: formData.type,
      categoryId: formData.categoryId,
      merchantId: formData.merchantId,
    };

    const op: Observable<number> =
      savedId === null
        ? this.transactionApi.createTransaction(fields)
        : this.transactionApi
            .updateTransaction({ ...fields, id: savedId })
            .pipe(map((): number => savedId));

    op.pipe(
      switchMap((transactionId: number): Observable<TagSyncResult> => {
        if (!existing) draft.savedId = transactionId;
        return this.syncTags(transactionId, savedTagIds, tagIds);
      }),
      finalize((): void => this.savingTransaction.set(false)),
    ).subscribe({
      next: (tags: TagSyncResult): void => {
        const saved = `Transaction ${existing ? 'updated' : 'created'}`;
        if (tags.failed) {
          this.keepSavedTags(existing, draft, tags.savedTagIds);
          this.toast.warn(
            `${saved}, but not all of its tags were saved`,
            'Check its tags and save again.',
          );
        } else {
          this.toast.success(saved);
          this.editForm()?.form.markAsPristine();
          if (!existing) this.closePanel();
        }
        this.reloadAfterChange();
      },
      error: (err: HttpErrorResponse): void =>
        this.toast.error(err.error?.detail || 'Operation failed'),
    });
  }

  private keepSavedTags(
    existing: Transaction | null,
    draft: TransactionDraft,
    savedTagIds: number[],
  ): void {
    if (!existing) {
      draft.savedTagIds = savedTagIds;
      return;
    }
    if (this.selectedTransaction()?.id !== existing.id) return;
    const known = new Map<number, Tag>(
      [...this.tags(), ...(existing.tags ?? [])].map((t: Tag): [number, Tag] => [t.id, t]),
    );
    const tags: Tag[] = [...known.values()].filter((t: Tag): boolean => savedTagIds.includes(t.id));
    this.selectedTransaction.set({ ...existing, tags });
  }

  private syncTags(
    transactionId: number,
    previousTagIds: number[],
    newTagIds: number[],
  ): Observable<TagSyncResult> {
    const changes: TagChange[] = [
      ...newTagIds
        .filter((id: number): boolean => !previousTagIds.includes(id))
        .map((tagId: number): TagChange => ({
          tagId,
          request: this.tagApi.assignToTransaction(tagId, transactionId),
        })),
      ...previousTagIds
        .filter((id: number): boolean => !newTagIds.includes(id))
        .map((tagId: number): TagChange => ({
          tagId,
          request: this.tagApi.removeFromTransaction(tagId, transactionId),
        })),
    ];
    if (changes.length === 0) return of({ savedTagIds: newTagIds, failed: false });

    return forkJoin(
      changes.map(({ tagId, request }: TagChange): Observable<number | null> =>
        request.pipe(
          map((): null => null),
          catchError((): Observable<number> => of(tagId)),
        ),
      ),
    ).pipe(
      map((results: (number | null)[]): TagSyncResult => {
        const failed: number[] = results.filter((id): id is number => id !== null);
        return {
          savedTagIds: [
            ...newTagIds.filter((id: number): boolean => !failed.includes(id)),
            ...previousTagIds.filter((id: number): boolean => failed.includes(id)),
          ],
          failed: failed.length > 0,
        };
      }),
    );
  }

  onBulkSave(data: BulkEditData): void {
    this.bulkSaving.set(true);

    const updates: TransactionUpdateRequest[] = this.selectedTransactions().map(
      (txn: Transaction): TransactionUpdateRequest => ({
        id: txn.id,
        accountId: txn.account.id,
        amount: txn.amount,
        transactionDate: txn.date,
        description: data.updateDescription ? data.description! : txn.description,
        type: txn.type,
        categoryId: data.updateCategory ? data.category!.id : txn.category?.id,
        merchantId: data.updateMerchant ? data.merchant!.id : txn.merchant?.id,
      }),
    );

    this.transactionApi
      .bulkUpdateTransactions(updates)
      .pipe(finalize((): void => this.bulkSaving.set(false)))
      .subscribe({
        next: (count: number): void => {
          const what: string =
            data.updateCategory && !data.updateMerchant && !data.updateDescription
              ? 'Set category on'
              : data.updateMerchant && !data.updateCategory && !data.updateDescription
                ? 'Set merchant on'
                : 'Updated';
          this.toast.success(`${what} ${count} transaction${count === 1 ? '' : 's'}`);
          this.closePanel();
          this.selectedTransactions.set([]);
          this.reloadAfterChange();
        },
        error: (err: HttpErrorResponse): void =>
          this.toast.error(err.error?.detail || 'Bulk update failed'),
      });
  }

  onMarkAsTransfer(): void {
    const ids: number[] = this.selectedTransactions().map((txn: Transaction): number => txn.id);
    if (ids.length === 0) return;

    this.markingAsTransfer.set(true);
    this.transactionApi
      .markAsTransfer(ids)
      .pipe(finalize((): void => this.markingAsTransfer.set(false)))
      .subscribe({
        next: (): void => {
          this.toast.success(
            `${ids.length} transaction${ids.length === 1 ? '' : 's'} marked as transfer`,
          );
          this.selectedTransactions.set([]);
          this.reloadAfterChange();
        },
        error: (err: HttpErrorResponse): void =>
          this.toast.error(err.error?.detail || 'Failed to mark as transfer'),
      });
  }

  onUnmarkAsTransfer(): void {
    const ids: number[] = this.selectedTransactions().map((txn: Transaction): number => txn.id);
    if (ids.length === 0) return;

    this.unmarkingAsTransfer.set(true);
    this.transactionApi
      .unmarkAsTransfer(ids)
      .pipe(finalize((): void => this.unmarkingAsTransfer.set(false)))
      .subscribe({
        next: (): void => {
          this.toast.success(
            `${ids.length} transaction${ids.length === 1 ? '' : 's'} unmarked as transfer`,
          );
          this.selectedTransactions.set([]);
          this.reloadAfterChange();
        },
        error: (err: HttpErrorResponse): void =>
          this.toast.error(err.error?.detail || 'Failed to unmark as transfer'),
      });
  }

  deleteTransaction(txn: Transaction): void {
    this.confirmationService.confirm({
      header: 'Delete Transaction?',
      message: 'This will permanently remove this record. Continue?',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-danger',
      accept: (): void => {
        this.transactionApi
          .deleteTransaction(txn.id)
          .pipe(finalize((): void => this.savingTransaction.set(false)))
          .subscribe({
            next: (): void => {
              this.toast.success('Transaction deleted');
              this.closePanel();
              this.reloadAfterChange();
            },
            error: (err: unknown): void => {
              console.error('Failed to delete transaction:', err);
              this.toast.error('Failed to delete transaction.');
            },
          });
      },
    });
  }

  onImportComplete(): void {
    this.reloadAfterChange();
  }

  onTransfersChanged(): void {
    this.showTransferDialog.set(false);
    this.reloadAfterChange();
  }

  onImportReviewTransfers(): void {
    this.showTransferDialog.set(true);
  }
}
