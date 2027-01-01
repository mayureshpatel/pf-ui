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
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Params, Router } from '@angular/router';
import {
  catchError,
  debounceTime,
  distinctUntilChanged,
  EMPTY,
  filter,
  finalize,
  forkJoin,
  Observable,
  of,
  Subject,
  Subscription,
  switchMap,
  take,
} from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { SelectModule } from 'primeng/select';
import { SkeletonModule } from 'primeng/skeleton';
import { Confirmation, ConfirmationService } from 'primeng/api';

import { MerchantApiService } from './services/merchant-api.service';
import { TransactionApiService } from '@features/transactions/services/transaction-api.service';
import { AuthService } from '@core/auth/auth.service';
import { ToastService } from '@core/services/toast.service';
import { ScreenToolbarComponent } from '@shared/components/screen-toolbar/screen-toolbar';
import { SidePanelComponent } from '@shared/components/side-panel/side-panel.component';
import { PageErrorStateComponent } from '@shared/components/page-error-state/page-error-state.component';
import {
  DescriptionGroup,
  DescriptionGroupPage,
  DescriptionLinkCheck,
  LookAlikeWarning,
  Merchant,
  MerchantDescriptionLink,
  TransactionDescription,
  MerchantListFilter,
} from '@models/merchant.model';
import { PageResponse } from '@models/transaction.model';
import { MerchantListComponent } from './components/merchant-list/merchant-list.component';
import { MerchantOverviewComponent } from './components/merchant-overview/merchant-overview.component';
import {
  MerchantEditFormComponent,
  MerchantFormValue,
} from './components/merchant-edit-form/merchant-edit-form.component';
import { DescriptionPickerComponent } from './components/description-picker/description-picker.component';
import { LinkResultComponent } from './components/link-result/link-result.component';
import {
  LastLink,
  lastLinkOf,
  LinkOutcome,
  linkInBatches,
  UndoOutcome,
  undoLink,
} from './utils/link-helpers';
import {
  MERCHANT_TAB_PANEL_ID,
  MerchantTabsComponent,
  merchantTabId,
  MerchantView,
  viewFromParam,
} from './components/merchant-tabs/merchant-tabs.component';
import {
  CreateForGroup,
  RuleOffer,
  UnlinkedGroupsComponent,
} from './components/unlinked-groups/unlinked-groups.component';
import { RuleOfferComponent } from './components/rule-offer/rule-offer.component';
import {
  MERCHANT_FILTERS,
  MerchantFilterOption,
  merchantCountLabel,
  narrowedCountLabel,
} from './utils/merchant-helpers';
import { MerchantRulesSectionComponent } from './components/merchant-rules-section/merchant-rules-section.component';
import { MerchantRulesComponent } from '@features/settings/merchant-rules/merchant-rules.component';
import { SettingsGuard } from '@features/settings/settings.guard';

export type LinksState = 'loading' | 'loaded' | 'failed';

export type MerchantPanelMode = 'overview' | 'merchant' | 'add' | 'picker';

const PAGE_SIZE = 20;
const PICKER_PAGE_SIZE = 25;
const DEBOUNCE_MS = 300;

@Component({
  selector: 'app-merchants',
  standalone: true,
  imports: [
    ButtonModule,
    SelectModule,
    SkeletonModule,
    ScreenToolbarComponent,
    PageErrorStateComponent,
    SidePanelComponent,
    MerchantListComponent,
    MerchantOverviewComponent,
    MerchantEditFormComponent,
    DescriptionPickerComponent,
    LinkResultComponent,
    MerchantTabsComponent,
    UnlinkedGroupsComponent,
    MerchantRulesComponent,
    RuleOfferComponent,
    MerchantRulesSectionComponent,
  ],
  providers: [SettingsGuard],
  templateUrl: './merchants.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MerchantsComponent implements OnInit {
  private readonly merchantApi: MerchantApiService = inject(MerchantApiService);
  private readonly transactionApi: TransactionApiService = inject(TransactionApiService);
  private readonly authService: AuthService = inject(AuthService);
  private readonly toast: ToastService = inject(ToastService);
  private readonly confirmationService: ConfirmationService = inject(ConfirmationService);
  private readonly router: Router = inject(Router);
  private readonly route: ActivatedRoute = inject(ActivatedRoute);
  private readonly rulesGuard: SettingsGuard = inject(SettingsGuard);
  private readonly destroyRef: DestroyRef = inject(DestroyRef);
  private readonly injector: Injector = inject(Injector);

  readonly pageSize: number = PAGE_SIZE;
  readonly tabPanelId: string = MERCHANT_TAB_PANEL_ID;
  readonly tabId = merchantTabId;

  readonly view: WritableSignal<MerchantView> = signal(
    viewFromParam(this.route.snapshot.queryParams['view']),
  );

  readonly merchants: WritableSignal<Merchant[]> = signal([]);
  readonly totalRecords: WritableSignal<number> = signal(0);
  readonly page: WritableSignal<number> = signal(0);
  readonly searchTerm: WritableSignal<string> = signal('');
  readonly dataSearch: WritableSignal<string> = signal('');
  readonly listFilter: WritableSignal<MerchantListFilter | null> =
    signal<MerchantListFilter | null>(null);
  readonly dataFilter: WritableSignal<MerchantListFilter | null> =
    signal<MerchantListFilter | null>(null);
  readonly filters: readonly MerchantFilterOption[] = MERCHANT_FILTERS;
  readonly loading: WritableSignal<boolean> = signal(false);
  readonly loadError: WritableSignal<boolean> = signal(false);
  readonly addPrefill: WritableSignal<string> = signal('');
  readonly linksState: WritableSignal<LinksState> = signal<LinksState>('loading');
  readonly loadedOnce: WritableSignal<boolean> = signal(false);
  readonly saving: WritableSignal<boolean> = signal(false);

  readonly unlinkedCount: WritableSignal<number | null> = signal(null);
  readonly hasTransactions: WritableSignal<boolean> = signal(false);
  readonly statsFailed: WritableSignal<boolean> = signal(false);
  readonly merchantTotal: WritableSignal<number | null> = signal(null);

  readonly mode: WritableSignal<MerchantPanelMode> = signal('overview');
  readonly selected: WritableSignal<Merchant | null> = signal(null);
  readonly links: WritableSignal<MerchantDescriptionLink[]> = signal([]);

  readonly pickerTarget: WritableSignal<Merchant | null> = signal(null);
  readonly pickerGroups: WritableSignal<DescriptionGroup[]> = signal([]);
  readonly pickerWarnings: WritableSignal<LookAlikeWarning[]> = signal([]);
  readonly pickerCheckFailed: WritableSignal<boolean> = signal(false);
  readonly pickerTotal: WritableSignal<number> = signal(0);
  readonly pickerPage: WritableSignal<number> = signal(0);
  readonly pickerSearch: WritableSignal<string> = signal('');
  readonly pickerUnlinkedOnly: WritableSignal<boolean> = signal(true);
  readonly pickerLoading: WritableSignal<boolean> = signal(false);
  readonly pickerLoadFailed: WritableSignal<boolean> = signal(false);
  readonly pickerFailed: WritableSignal<string[]> = signal([]);
  readonly linking: WritableSignal<boolean> = signal(false);
  readonly lastLink: WritableSignal<{ merchantId: number; link: LastLink } | null> = signal(null);
  readonly linkUndoing: WritableSignal<boolean> = signal(false);
  readonly linkUndone: WritableSignal<UndoOutcome | null> = signal(null);
  readonly shownLastLink: Signal<LastLink | null> = computed((): LastLink | null => {
    const last = this.lastLink();
    if (!last) return null;
    const mode: MerchantPanelMode = this.mode();
    if (mode === 'merchant' && this.selected()?.id === last.merchantId) return last.link;
    if (mode === 'picker' && this.pickerTarget()?.id === last.merchantId) return last.link;
    return null;
  });
  readonly panelColumns: Signal<string> = computed((): string =>
    this.mode() === 'picker'
      ? 'lg:grid-cols-[minmax(0,1fr)_26rem] xl:grid-cols-[minmax(0,1fr)_32rem]'
      : 'lg:grid-cols-[minmax(0,1fr)_26rem]',
  );
  readonly pickerOffer: WritableSignal<RuleOffer | null> = signal<RuleOffer | null>(null);
  readonly shownOffer: Signal<RuleOffer | null> = computed((): RuleOffer | null => {
    const offer: RuleOffer | null = this.pickerOffer();
    return offer && this.mode() === 'merchant' && this.selected()?.id === offer.merchant.id
      ? offer
      : null;
  });
  private readonly dropHiddenOffer = effect((): void => {
    if (this.pickerOffer() && !this.shownOffer()) this.pickerOffer.set(null);
  });
  readonly targetOptions: WritableSignal<Merchant[]> = signal([]);

  readonly onlyAddMode: Signal<boolean> = computed(
    (): boolean => this.totalRecords() === 0 && !this.dataNarrowed() && this.mode() === 'add',
  );
  private readonly isEmpty: Signal<boolean> = computed(
    (): boolean =>
      this.loadedOnce() &&
      this.totalRecords() === 0 &&
      !this.dataNarrowed() &&
      !this.loading() &&
      !this.loadError(),
  );
  readonly dataSearching: Signal<boolean> = computed((): boolean => this.dataSearch() !== '');
  readonly dataNarrowed: Signal<boolean> = computed(
    (): boolean => this.dataSearching() || this.dataFilter() !== null,
  );
  readonly pageStatusText: Signal<string> = computed((): string => {
    if (this.view() !== 'merchants') return '';
    if (this.loadError()) return this.loadedOnce() ? "Couldn't load merchants." : '';
    if (this.loading() && !this.loadedOnce()) return 'Loading merchants';
    return '';
  });

  readonly listCountText: Signal<string> = computed((): string => {
    const shown: number = this.totalRecords();
    const all: number | null = this.merchantTotal();
    if (!this.dataNarrowed()) return merchantCountLabel(shown);
    return all !== null ? narrowedCountLabel(shown, all) : `${merchantCountLabel(shown)} shown`;
  });

  readonly panelTitle: Signal<string> = computed((): string => {
    switch (this.mode()) {
      case 'add':
        return 'New merchant';
      case 'merchant':
        return this.selected()?.name ?? 'Merchant';
      case 'picker':
        return 'Link descriptions';
      default:
        return 'Overview';
    }
  });

  private readonly panel = viewChild(SidePanelComponent);
  private readonly editForm = viewChild<MerchantEditFormComponent>('editForm');
  private readonly rulesSection = viewChild(MerchantRulesSectionComponent);
  private readonly picker = viewChild(DescriptionPickerComponent);
  private readonly unlinkedGroups = viewChild(UnlinkedGroupsComponent);
  private readonly offerCard = viewChild(RuleOfferComponent);
  private leaving: Promise<boolean> | null = null;
  private asking = false;
  readonly canSavePanel: Signal<boolean> = computed(
    (): boolean => this.mode() !== 'merchant' || !!this.editForm()?.dirty(),
  );
  readonly pickerLoadedSearch: WritableSignal<string> = signal('');
  private askWatch: Subscription | null = null;
  private createFor: string | null = null;
  private readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('searchInput');
  private readonly tabPanel = viewChild<ElementRef<HTMLElement>>('tabPanel');

  private focusReturn: HTMLElement | null = null;
  private loadSubscription: Subscription | null = null;
  private loadRun = 0;
  private readonly focusAfterLoad: WritableSignal<boolean> = signal(false);
  private linksSubscription: Subscription | null = null;
  private statsSubscription: Subscription | null = null;
  private pickerSubscription: Subscription | null = null;
  private pickerRun = 0;
  private readonly searchInput$: Subject<string> = new Subject<string>();
  private readonly pickerSearch$: Subject<string> = new Subject<string>();
  private readonly targetFilter$: Subject<string> = new Subject<string>();

  constructor() {
    effect((): void => {
      if (this.isEmpty() && this.mode() !== 'add') {
        untracked((): void => this.mode.set('add'));
      }
    });
    this.searchInput$
      .pipe(debounceTime(DEBOUNCE_MS), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((): void => {
        this.page.set(0);
        this.loadMerchants();
      });
    this.pickerSearch$
      .pipe(debounceTime(DEBOUNCE_MS), takeUntilDestroyed(this.destroyRef))
      .subscribe((): void => this.loadPickerRows(true));
    this.targetFilter$
      .pipe(
        debounceTime(DEBOUNCE_MS),
        switchMap((term: string) =>
          this.merchantApi
            .getMerchants(term.trim() || null, { page: 0, size: PAGE_SIZE })
            .pipe(catchError(() => EMPTY)),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((res: PageResponse<Merchant>): void => this.targetOptions.set(res.content));
    this.route.queryParams
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params: Params): void => this.followUrl(params));
  }

  chooseView(next: MerchantView): void {
    if (next === this.view()) return;
    this.askBeforeLeavingView(next, (): void => {
      this.view.set(next);
      void this.router.navigate([], {
        queryParams: { view: next === 'merchants' ? null : next },
        queryParamsHandling: 'merge',
      });
    });
  }

  canLeave(): Promise<boolean> {
    if (this.leaving) return this.leaving;
    if (this.asking) return Promise.resolve(false);
    if (!this.rulesGuard.dirty() && !this.panelDirty()) return Promise.resolve(true);
    this.leaving = new Promise<boolean>((resolve: (leave: boolean) => void): void => {
      const settle = (leave: boolean): void => {
        this.leaving = null;
        resolve(leave);
      };
      this.ask({
        header: 'Discard changes?',
        message: 'You have unsaved changes. Discard them?',
        acceptLabel: 'Discard',
        rejectLabel: 'Keep editing',
        acceptButtonStyleClass: 'p-button-danger',
        accept: (): void => settle(true),
        reject: (): void => settle(false),
      });
    });
    return this.leaving;
  }

  onCreateForGroup(request: CreateForGroup): void {
    this.startAdd(request.name, request.key);
  }

  onGroupsLinked(): void {
    this.loadMerchants();
    this.loadStats();
  }

  private followUrl(params: Params): void {
    const next: MerchantView = viewFromParam(params['view']);
    if (next === this.view()) return;
    this.askBeforeLeavingView(
      next,
      (): void => this.view.set(next),
      (): void => {
        void this.router.navigate([], {
          queryParams: { view: this.view() === 'merchants' ? null : this.view() },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        });
      },
    );
  }

  private askBeforeLeavingView(next: MerchantView, proceed: () => void, keep?: () => void): void {
    if (this.view() === 'rules') {
      if (!this.rulesGuard.dirty()) {
        proceed();
        return;
      }
      this.ask({
        header: 'Discard changes?',
        message: 'You have unsaved changes. Discard them?',
        acceptLabel: 'Discard',
        rejectLabel: 'Keep editing',
        acceptButtonStyleClass: 'p-button-danger',
        accept: proceed,
        reject: keep,
      });
      return;
    }
    if (next === 'rules') {
      this.confirmDiscardIfDirty(proceed, keep);
      return;
    }
    proceed();
  }

  ngOnInit(): void {
    this.loadMerchants();
    this.loadStats();
  }

  loadMerchants(): void {
    this.loadSubscription?.unsubscribe();
    const run: number = ++this.loadRun;
    this.loading.set(true);
    this.loadError.set(false);
    const term: string = this.searchTerm().trim();
    const filter: MerchantListFilter | null = this.listFilter();
    this.loadSubscription = this.merchantApi
      .getMerchants(term || null, { page: this.page(), size: PAGE_SIZE }, filter)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => {
          if (run === this.loadRun) this.loading.set(false);
        }),
      )
      .subscribe({
        next: (res: PageResponse<Merchant>): void => {
          this.merchants.set(res.content);
          this.totalRecords.set(res.page.totalElements);
          this.dataSearch.set(term);
          this.dataFilter.set(filter);
          if (term === '' && filter === null) this.merchantTotal.set(res.page.totalElements);
          this.loadedOnce.set(true);
          this.refreshSelected();
          if (this.focusAfterLoad()) {
            this.focusAfterLoad.set(false);
            afterNextRender(
              (): void => {
                const active: Element | null = document.activeElement;
                if (active !== null && active !== document.body) return;
                (this.searchInput()?.nativeElement ?? this.tabPanel()?.nativeElement)?.focus();
              },
              { injector: this.injector },
            );
          }
        },
        error: (err: unknown): void => {
          console.error('Failed to load merchants:', err);
          this.merchants.set([]);
          this.totalRecords.set(0);
          this.dataSearch.set(term);
          this.dataFilter.set(filter);
          this.loadError.set(true);
          this.focusAfterLoad.set(false);
        },
      });
  }

  loadStats(): void {
    this.statsSubscription?.unsubscribe();
    this.statsFailed.set(false);
    this.statsSubscription = forkJoin({
      unlinked: this.transactionApi.getDescriptions({ page: 0, size: 1, unlinkedOnly: true }),
      any: this.transactionApi.getDescriptions({ page: 0, size: 1 }),
      merchants: this.merchantApi.getMerchants(null, { page: 0, size: 1 }),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ unlinked, any, merchants }): void => {
          this.unlinkedCount.set(unlinked.page.totalElements);
          this.hasTransactions.set(any.page.totalElements > 0);
          this.merchantTotal.set(merchants.page.totalElements);
        },
        error: (err: unknown): void => {
          console.error('Failed to load description totals:', err);
          this.statsFailed.set(true);
        },
      });
  }

  onSearchInput(term: string): void {
    this.searchTerm.set(term);
    this.searchInput$.next(term);
  }

  clearSearch(): void {
    this.searchTerm.set('');
    this.page.set(0);
    this.focusAfterLoad.set(true);
    this.loadMerchants();
    this.searchInput()?.nativeElement.focus();
  }

  retryFirstLoad(): void {
    this.focusAfterLoad.set(true);
    this.loadMerchants();
  }

  toggleFilter(filter: MerchantListFilter): void {
    this.listFilter.set(this.listFilter() === filter ? null : filter);
    this.page.set(0);
    this.loadMerchants();
  }

  clearFilter(): void {
    this.listFilter.set(null);
    this.page.set(0);
    this.loadMerchants();
  }

  setPage(page: number): void {
    this.page.set(page);
    this.loadMerchants();
  }

  openMerchant(merchant: Merchant): void {
    if (this.mode() === 'merchant' && this.selected()?.id === merchant.id) return;
    this.confirmDiscardIfDirty((): void => {
      if (this.lastLink()?.merchantId !== merchant.id) this.dismissLastLink();
      this.selected.set(merchant);
      this.links.set([]);
      this.linksState.set('loading');
      this.go('merchant');
      this.loadLinks(merchant.id);
    });
  }

  startAdd(prefill = '', forGroup: string | null = null): void {
    this.addPrefill.set(prefill);
    if (this.mode() === 'add') {
      this.createFor = forGroup;
      if (prefill !== '') this.editForm()?.form.controls.name.setValue(prefill);
      return;
    }
    this.confirmDiscardIfDirty((): void => {
      this.createFor = forGroup;
      this.selected.set(null);
      this.go('add');
    });
  }

  back(): void {
    const mode: MerchantPanelMode = this.mode();
    if (mode === 'overview') return;
    this.confirmDiscardIfDirty((): void => {
      const target: Merchant | null = this.pickerTarget();
      if (mode === 'picker' && target && this.selected()?.id === target.id) {
        this.go('merchant');
      } else {
        this.closePanel();
      }
    });
  }

  private merchantGone(target: Merchant): void {
    this.toast.error(`${target.name} no longer exists, so nothing more was linked to it.`);
    if (this.lastLink()?.merchantId === target.id) this.dismissLastLink();
    const open: boolean =
      this.selected()?.id === target.id || this.pickerTarget()?.id === target.id;
    if (!open) return;
    this.focusReturn = null;
    this.closePanel();
  }

  closePanel(): void {
    this.createFor = null;
    this.selected.set(null);
    this.pickerTarget.set(null);
    this.go('overview');
  }

  onPanelClose(): void {
    if (this.mode() === 'overview' || this.onlyAddMode()) return;
    this.confirmDiscardIfDirty((): void => this.closePanel());
  }

  onPanelSave(): void {
    this.editForm()?.submit();
  }

  saveMerchant(value: MerchantFormValue): void {
    if (this.saving()) return;
    const userId: number = this.authService.user()?.id ?? 0;
    this.saving.set(true);
    if (value.id !== undefined) {
      const id: number = value.id;
      this.merchantApi
        .updateMerchant({ ...value, id, userId })
        .pipe(
          takeUntilDestroyed(this.destroyRef),
          finalize((): void => this.saving.set(false)),
        )
        .subscribe({
          next: (): void => {
            this.toast.success('Merchant updated');
            if (this.mode() === 'merchant' && this.selected()?.id === id) {
              this.editForm()?.form.markAsPristine();
              this.selected.update(
                (current: Merchant | null): Merchant | null =>
                  current && { ...current, ...this.asMerchantFields(value) },
              );
            }
            this.loadMerchants();
          },
          error: (error: HttpErrorResponse): void => this.failed(error, 'Failed to save merchant'),
        });
      return;
    }
    this.merchantApi
      .createMerchant({ ...value, userId })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => this.saving.set(false)),
      )
      .subscribe({
        next: (newId: number): void => {
          this.toast.success('Merchant added');
          if (this.mode() === 'add') {
            this.editForm()?.form.markAsPristine();
            const created: Merchant = {
              id: newId,
              userId,
              linkCount: 0,
              ...this.asMerchantFields(value),
            };
            const forGroup: string | null = this.createFor;
            this.createFor = null;
            if (forGroup !== null && this.view() === 'unlinked') {
              this.closePanel();
              this.unlinkedGroups()?.merchantCreated(forGroup, created);
            } else {
              this.selected.set(created);
              this.links.set([]);
              this.showPicker(created, true);
            }
          }
          this.loadMerchants();
          this.loadStats();
        },
        error: (error: HttpErrorResponse): void => this.failed(error, 'Failed to save merchant'),
      });
  }

  deleteMerchant(): void {
    const merchant: Merchant | null = this.selected();
    if (!merchant || this.saving() || this.loading()) return;
    this.ask({
      header: 'Delete merchant?',
      message: `Delete the ${merchant.name} merchant? Transactions keep their history but lose this merchant, and its linked descriptions are removed.`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-danger',
      accept: (): void => {
        if (this.saving()) return;
        this.saving.set(true);
        this.merchantApi
          .deleteMerchant(merchant.id)
          .pipe(
            takeUntilDestroyed(this.destroyRef),
            finalize((): void => this.saving.set(false)),
          )
          .subscribe({
            next: (): void => {
              this.toast.success('Merchant deleted');
              this.focusReturn = null;
              this.closePanel();
              if (this.merchants().length === 1 && this.page() > 0) this.page.update((p) => p - 1);
              this.loadMerchants();
              this.loadStats();
            },
            error: (error: HttpErrorResponse): void =>
              this.failed(error, 'Failed to delete merchant'),
          });
      },
    });
  }

  removeLink(link: MerchantDescriptionLink): void {
    const merchant: Merchant | null = this.selected();
    if (!merchant || this.saving()) return;
    this.saving.set(true);
    this.merchantApi
      .deleteDescriptionLink(merchant.id, link.id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => this.saving.set(false)),
      )
      .subscribe({
        next: (): void => {
          this.toast.success('Link removed');
          if (this.selected()?.id === merchant.id) this.loadLinks(merchant.id);
          this.loadMerchants();
          this.loadStats();
        },
        error: (error: HttpErrorResponse): void => this.failed(error, 'Failed to remove link'),
      });
  }

  viewTransactions(): void {
    const merchant: Merchant | null = this.selected();
    if (!merchant) return;
    this.confirmDiscardIfDirty((): void => {
      void this.router.navigate(['/transactions'], {
        queryParams: { merchant: merchant.name, period: 'all' },
      });
    });
  }

  openPicker(target: Merchant | null = null, unlinkedOnly = true): void {
    this.confirmDiscardIfDirty((): void => this.showPicker(target, unlinkedOnly));
  }

  chooseTarget(merchant: Merchant): void {
    this.pickerTarget.set(merchant);
    this.loadPickerRows(true);
    afterNextRender((): void => this.panel()?.focus(), { injector: this.injector });
  }

  onTargetFilter(term: string): void {
    this.targetFilter$.next(term);
  }

  onPickerSearch(term: string): void {
    this.pickerSearch.set(term);
    this.pickerSearch$.next(term);
  }

  onPickerToggle(unlinkedOnly: boolean): void {
    this.pickerUnlinkedOnly.set(unlinkedOnly);
    this.loadPickerRows(true);
  }

  retryPicker(): void {
    this.loadPickerRows(this.pickerGroups().length === 0);
  }

  onPickerShowMore(): void {
    if (this.pickerLoading() || this.pickerGroups().length >= this.pickerTotal()) return;
    this.loadPickerRows(false);
  }

  onLink(descriptions: string[]): void {
    const target: Merchant | null = this.pickerTarget();
    if (!target || this.linking() || this.linkUndoing() || descriptions.length === 0) return;
    this.linking.set(true);
    this.pickerFailed.set([]);
    this.clearPickerGuard();
    this.merchantApi
      .checkDescriptionLinks(target.id, descriptions)
      .pipe(
        catchError((): Observable<DescriptionLinkCheck | null> => of(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((check: DescriptionLinkCheck | null): void => {
        const stillHere: boolean =
          this.mode() === 'picker' && this.pickerTarget()?.id === target.id;
        if (!stillHere) {
          this.linking.set(false);
          return;
        }
        if (!check || check.warnings.length > 0) {
          this.linking.set(false);
          this.pickerCheckFailed.set(!check);
          this.pickerWarnings.set(check?.warnings ?? []);
          return;
        }
        this.linkTo(target, descriptions);
      });
  }

  onLinkChecked(descriptions: string[]): void {
    const target: Merchant | null = this.pickerTarget();
    this.clearPickerGuard();
    if (!target || this.linking() || this.linkUndoing() || descriptions.length === 0) return;
    this.linking.set(true);
    this.pickerFailed.set([]);
    this.linkTo(target, descriptions);
  }

  closePickerOffer(created: boolean): void {
    if (!this.pickerOffer()) return;
    this.pickerOffer.set(null);
    if (created) {
      this.loadStats();
      this.rulesSection()?.reload();
    }
    afterNextRender((): void => this.panel()?.focus(), { injector: this.injector });
  }

  closeOfferForRuleForm(): void {
    this.pickerOffer.set(null);
  }

  readonly confirmOfferDiscard = (proceed: () => void): void => {
    if (!this.offerCard()?.dirty()) {
      proceed();
      return;
    }
    this.ask({
      header: 'Discard the rule offer?',
      message:
        'You have unsaved changes to the offered rule. Discard them and open this rule form?',
      acceptLabel: 'Discard',
      rejectLabel: 'Keep editing',
      acceptButtonStyleClass: 'p-button-danger',
      accept: proceed,
      reject: (): void => this.offerCard()?.focus(),
    });
  };

  openMerchantFromRules(merchant: Merchant): void {
    this.askBeforeLeavingView('merchants', (): void => {
      this.view.set('merchants');
      void this.router.navigate([], {
        queryParams: { view: null },
        queryParamsHandling: 'merge',
      });
      this.openMerchant(merchant);
    });
  }

  clearPickerGuard(): void {
    this.pickerWarnings.set([]);
    this.pickerCheckFailed.set(false);
  }

  undoLastLink(): void {
    const last = this.lastLink();
    const previous: UndoOutcome | null = this.linkUndone();
    if (!last || this.linkUndoing() || (previous && !previous.failed)) return;
    this.pickerOffer.set(null);
    this.linkUndoing.set(true);
    undoLink(this.merchantApi, last.link, previous)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => this.linkUndoing.set(false)),
      )
      .subscribe((outcome: UndoOutcome): void => {
        if (this.lastLink() === last) this.linkUndone.set(outcome);
        this.loadMerchants();
        this.loadStats();
        if (this.selected()?.id === last.merchantId) this.loadLinks(last.merchantId);
        if (this.mode() === 'picker') this.loadPickerRows(true);
      });
  }

  dismissLastLink(): void {
    this.lastLink.set(null);
    this.linkUndone.set(null);
  }

  private linkTo(target: Merchant, descriptions: string[]): void {
    this.pickerOffer.set(null);
    const group: DescriptionGroup | null = this.onlyGroupOf(descriptions);
    const focusAtStart: Element | null = document.activeElement;
    linkInBatches(this.merchantApi, target.id, descriptions)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => this.linking.set(false)),
      )
      .subscribe((results: LinkOutcome[]): void => {
        const failed: LinkOutcome[] = results.filter((r: LinkOutcome): boolean => !r.ok);
        const failedDescriptions: string[] = failed.flatMap((r: LinkOutcome): string[] => r.items);
        const linked: number = descriptions.length - failedDescriptions.length;
        const done: LastLink | null = lastLinkOf(target.name, results);
        if (done) {
          this.lastLink.set({ merchantId: target.id, link: done });
          this.linkUndone.set(null);
        }
        this.loadMerchants();
        this.loadStats();
        const stillHere: boolean =
          this.mode() === 'picker' && this.pickerTarget()?.id === target.id;
        if (failed.length === 0) {
          if (stillHere) {
            this.selected.set(target);
            this.go('merchant');
            this.loadLinks(target.id);
            if (group) this.offerRule(group, target, descriptions, focusAtStart);
          } else if (this.selected()?.id === target.id) {
            this.loadLinks(target.id);
          }
          return;
        }
        if (failed.some((r: LinkOutcome): boolean => r.status === 404)) {
          this.merchantGone(target);
          return;
        }
        this.toast.error(
          `Linked ${linked}, ${failedDescriptions.length} failed: ${failed[0].message}`,
        );
        if (stillHere) {
          this.pickerFailed.set(failedDescriptions);
          this.loadPickerRows(true);
        }
        if (this.selected()?.id === target.id) this.loadLinks(target.id);
      });
  }

  private onlyGroupOf(descriptions: string[]): DescriptionGroup | null {
    const wanted = new Set<string>(descriptions);
    const touched: DescriptionGroup[] = this.pickerGroups().filter((g: DescriptionGroup): boolean =>
      g.variants.some((v: TransactionDescription): boolean => wanted.has(v.description)),
    );
    return touched.length === 1 ? touched[0] : null;
  }

  private offerRule(
    group: DescriptionGroup,
    merchant: Merchant,
    descriptions: string[],
    focusAtStart: Element | null,
  ): void {
    this.pickerOffer.set({
      key: group.key,
      merchant,
      descriptions,
      anchorKey: null,
      nextKey: null,
    });
    const now: Element | null = document.activeElement;
    if (now !== focusAtStart && now !== null && now !== document.body) return;
    afterNextRender((): void => this.offerCard()?.focus(), { injector: this.injector });
  }

  private showPicker(target: Merchant | null, unlinkedOnly: boolean): void {
    this.pickerTarget.set(target);
    this.pickerUnlinkedOnly.set(unlinkedOnly);
    this.pickerSearch.set('');
    this.pickerLoadedSearch.set('');
    this.pickerFailed.set([]);
    this.pickerGroups.set([]);
    this.clearPickerGuard();
    this.pickerLoadFailed.set(false);
    this.pickerTotal.set(0);
    this.pickerPage.set(0);
    this.targetOptions.set(this.merchants());
    this.go('picker');
    if (target) this.loadPickerRows(true);
  }

  private loadPickerRows(reset: boolean): void {
    this.pickerSubscription?.unsubscribe();
    const run: number = ++this.pickerRun;
    const page: number = reset ? 0 : this.pickerPage() + 1;
    const search: string = this.pickerSearch();
    this.pickerLoading.set(true);
    this.pickerLoadFailed.set(false);
    this.pickerSubscription = this.transactionApi
      .getDescriptionGroups({
        search,
        unlinkedOnly: this.pickerUnlinkedOnly(),
        page,
        size: PICKER_PAGE_SIZE,
      })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => {
          if (run === this.pickerRun) this.pickerLoading.set(false);
        }),
      )
      .subscribe({
        next: (res: DescriptionGroupPage): void => {
          this.pickerGroups.set(reset ? res.content : [...this.pickerGroups(), ...res.content]);
          this.pickerLoadedSearch.set(search);
          this.pickerTotal.set(res.page.totalElements);
          this.pickerPage.set(page);
        },
        error: (err: unknown): void => {
          console.error('Failed to load descriptions:', err);
          if (run !== this.pickerRun) return;
          this.pickerLoadFailed.set(true);
          this.pickerLoadedSearch.set(search);
        },
      });
  }

  retryLinks(): void {
    const merchant: Merchant | null = this.selected();
    if (!merchant) return;
    this.linksState.set('loading');
    this.loadLinks(merchant.id);
  }

  retryList(): void {
    this.loadMerchants();
    this.searchInput()?.nativeElement.focus();
  }

  private loadLinks(merchantId: number): void {
    this.linksSubscription?.unsubscribe();
    this.linksSubscription = this.merchantApi
      .getDescriptionLinks(merchantId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (links: MerchantDescriptionLink[]): void => {
          this.links.set(links);
          this.linksState.set('loaded');
        },
        error: (error: HttpErrorResponse): void => {
          if (error.status === 404 && this.selected()?.id === merchantId) {
            this.closePanel();
            this.toast.error('That merchant no longer exists.');
            this.loadMerchants();
            return;
          }
          this.linksState.set('failed');
        },
      });
  }

  private refreshSelected(): void {
    const current: Merchant | null = this.selected();
    if (!current) return;
    const fresh: Merchant | undefined = this.merchants().find(
      (m: Merchant): boolean => m.id === current.id,
    );
    if (fresh) this.selected.set(fresh);
  }

  private asMerchantFields(
    value: MerchantFormValue,
  ): Pick<Merchant, 'name' | 'city' | 'state' | 'postalCode' | 'country'> {
    return {
      name: value.name,
      city: value.city ?? null,
      state: value.state ?? null,
      postalCode: value.postalCode ?? null,
      country: value.country ?? null,
    };
  }

  private failed(error: HttpErrorResponse, fallback: string): void {
    console.error(fallback, error);
    this.toast.error(error.error?.detail || fallback);
  }

  private go(mode: MerchantPanelMode): void {
    if (mode === 'overview' && this.mode() === 'overview') return;
    if (this.mode() === 'overview' && mode !== 'overview') {
      this.focusReturn = document.activeElement as HTMLElement | null;
    }
    this.mode.set(mode);
    afterNextRender(
      (): void => {
        const target: HTMLElement | null = this.focusReturn;
        if (mode === 'overview' && target?.isConnected) {
          target.focus();
        } else {
          this.panel()?.focus();
        }
        if (mode === 'overview') this.focusReturn = null;
      },
      { injector: this.injector },
    );
  }

  private ask(confirmation: Confirmation): void {
    this.askWatch?.unsubscribe();
    const settle =
      (then?: () => void): (() => void) =>
      (): void => {
        this.askWatch?.unsubscribe();
        this.askWatch = null;
        this.asking = false;
        then?.();
      };
    const reject: () => void = settle(confirmation.reject as (() => void) | undefined);
    const asked: Confirmation = {
      ...confirmation,
      accept: settle(confirmation.accept as (() => void) | undefined),
      reject,
    };
    this.asking = true;
    this.askWatch = this.confirmationService.requireConfirmation$
      .pipe(
        filter((next: Confirmation | null): boolean => next !== asked),
        take(1),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(reject);
    this.confirmationService.confirm(asked);
  }

  private tickedCount(): number {
    return this.mode() === 'picker' ? (this.picker()?.tickedCount() ?? 0) : 0;
  }

  private panelDirty(): boolean {
    const mode: MerchantPanelMode = this.mode();
    return (
      ((mode === 'merchant' || mode === 'add') && !!this.editForm()?.form.dirty) ||
      (mode === 'merchant' && !!this.rulesSection()?.dirty()) ||
      this.tickedCount() > 0
    );
  }

  private confirmDiscardIfDirty(proceed: () => void, keep?: () => void): void {
    const tickedCount: number = this.tickedCount();
    if (!this.panelDirty()) {
      proceed();
      return;
    }
    const ticks: boolean = tickedCount > 0;
    this.ask({
      header: ticks ? 'Discard selection?' : 'Discard changes?',
      message: ticks
        ? `You have ${tickedCount} ${tickedCount === 1 ? 'description' : 'descriptions'} ticked that are not linked yet. Discard the selection?`
        : 'You have unsaved changes. Discard them?',
      acceptLabel: 'Discard',
      rejectLabel: 'Keep editing',
      acceptButtonStyleClass: 'p-button-danger',
      accept: proceed,
      reject: keep,
    });
  }
}
