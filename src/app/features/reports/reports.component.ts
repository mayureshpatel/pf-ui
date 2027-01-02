import { HttpErrorResponse } from '@angular/common/http';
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
  signal,
  Signal,
  untracked,
  viewChild,
  WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { catchError, finalize, forkJoin, Observable, of, Subscription } from 'rxjs';
import { SkeletonModule } from 'primeng/skeleton';
import { Account } from '@models/account.model';
import { Category } from '@models/category.model';
import { Merchant } from '@models/merchant.model';
import { Tag } from '@models/tag.model';
import { PageResponse } from '@models/transaction.model';
import { AccountApiService } from '@features/accounts/services/account-api.service';
import { CategoryApiService } from '@features/categories/services/category-api.service';
import { MerchantApiService } from '@features/merchants/services/merchant-api.service';
import { TagApiService } from '@features/tags/services/tag-api.service';
import { ToastService } from '@core/services/toast.service';
import { SKIP_TOAST_OPTIONS } from '@core/auth/error-toast';
import { LookupWarnings } from '@shared/utils/lookup-warnings';
import { ScreenToolbarComponent } from '@shared/components/screen-toolbar/screen-toolbar';
import { PageErrorStateComponent } from '@shared/components/page-error-state/page-error-state.component';
import { downloadCsv, toCsv } from '@shared/utils/csv.utils';
import { fromLocalDateString } from '@shared/utils/transaction.utils';
import { DrillBreadcrumbComponent } from './components/drill-breadcrumb/drill-breadcrumb.component';
import { ExplorerControlsComponent } from './components/explorer-controls/explorer-controls.component';
import { FilterBarComponent } from './components/filter-bar/filter-bar.component';
import {
  NetWorthParamsChange,
  NetWorthViewComponent,
} from './components/net-worth-view/net-worth-view.component';
import { ResultsTableComponent } from './components/results-table/results-table.component';
import { SummaryCardsComponent } from './components/summary-cards/summary-cards.component';
import { TransactionListComponent } from './components/transaction-list/transaction-list.component';
import { TrendChartComponent } from './components/trend-chart/trend-chart.component';
import {
  ExploreFilters,
  ExploreResult,
  ExploreRow,
  ExploreState,
  ExploreTransaction,
  ExploreTrend,
  SortDir,
  SortKey,
  TrendBucket,
} from './models/reports.model';
import { ReportApiService } from './services/report-api.service';
import {
  biggestRow,
  bucketLabel,
  COMPARE_LABELS,
  changeText,
  drill,
  filterOnly,
  GROUP_LABELS,
  Granularity,
  hydrateState,
  isAllowed,
  isTransactionsLinkable,
  MEASURE_LABELS,
  openTransactions,
  rangeText,
  reconcileDrill,
  rootCrumb,
  selectPeriod,
  stepBack,
  toTransactionsQuery,
  trendGranularity,
} from './utils/explore-helpers';
import {
  defaultSortDir,
  defaultState,
  effectiveDates,
  TIME_GROUPINGS,
  toQueryParams,
} from './utils/explore-state';
import { LoadedView } from '@shared/utils/loaded-view';

const LOOKUP_PAGE_SIZE = 20;

function refusalOf(error: unknown): string | null {
  if (!(error instanceof HttpErrorResponse) || error.status !== 400) return null;
  const detail: unknown = error.error?.detail;
  if (typeof detail !== 'string' || !detail.trim()) {
    return 'The server could not use this range. Try a different one.';
  }
  const readable: string = detail.replace(/\d{4}-\d{2}-\d{2}/g, (iso: string): string =>
    fromLocalDateString(iso).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }),
  );
  return `${readable.replace(/\.$/, '')}. Choose a different range.`;
}
const LEAF_PAGE_SIZE = 20;

type View = 'explorer' | 'networth';

const nwOnly = (params: Params): Params =>
  Object.fromEntries(Object.entries(params).filter(([key]) => key.startsWith('nw')));

const MERCHANTS_FAILED = 'Failed to load merchants';

@Component({
  selector: 'app-reports',
  standalone: true,
  imports: [
    SkeletonModule,
    ScreenToolbarComponent,
    PageErrorStateComponent,
    DrillBreadcrumbComponent,
    ExplorerControlsComponent,
    FilterBarComponent,
    NetWorthViewComponent,
    ResultsTableComponent,
    SummaryCardsComponent,
    TransactionListComponent,
    TrendChartComponent,
  ],
  templateUrl: './reports.component.html',
  host: { '(document:keydown.escape)': 'onEscape($event)' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReportsComponent {
  private readonly api: ReportApiService = inject(ReportApiService);
  private readonly route: ActivatedRoute = inject(ActivatedRoute);
  private readonly router: Router = inject(Router);
  private readonly toast: ToastService = inject(ToastService);
  private readonly accountApi: AccountApiService = inject(AccountApiService);
  private readonly categoryApi: CategoryApiService = inject(CategoryApiService);
  private readonly tagApi: TagApiService = inject(TagApiService);
  private readonly merchantApi: MerchantApiService = inject(MerchantApiService);
  private readonly destroyRef: DestroyRef = inject(DestroyRef);
  private readonly injector: Injector = inject(Injector);

  readonly state: WritableSignal<ExploreState> = signal(defaultState());
  readonly view: WritableSignal<View> = signal('explorer');
  readonly netWorthParams: WritableSignal<Params> = signal({});
  readonly result: WritableSignal<ExploreResult | null> = signal(null);
  readonly trend: WritableSignal<ExploreTrend | null> = signal(null);
  readonly leafPage: WritableSignal<PageResponse<ExploreTransaction> | null> = signal(null);
  readonly trendFailed: WritableSignal<boolean> = signal(false);
  readonly leafFailed: WritableSignal<boolean> = signal(false);
  readonly leafIndex: WritableSignal<number> = signal(0);
  readonly loading: WritableSignal<boolean> = signal(false);
  readonly loadError: WritableSignal<boolean> = signal(false);
  readonly refusal: WritableSignal<string | null> = signal(null);
  readonly loadedOnce: WritableSignal<boolean> = signal(false);
  readonly note: WritableSignal<string | null> = signal(null);
  readonly announcement: WritableSignal<string> = signal('');
  private spoken = '';
  private spokenTwice = false;
  private explicitAnnouncement = false;
  readonly search: WritableSignal<string> = signal('');
  readonly expandedOther: WritableSignal<boolean> = signal(false);
  readonly controlsOpen: WritableSignal<boolean> = signal(false);

  readonly accounts: WritableSignal<Account[]> = signal([]);
  readonly categories: WritableSignal<Category[]> = signal([]);
  readonly tags: WritableSignal<Tag[]> = signal([]);
  readonly merchants: WritableSignal<Merchant[]> = signal([]);
  private readonly similarMerchants: WritableSignal<Merchant[] | null> = signal(null);

  private readonly heading: Signal<ElementRef<HTMLElement> | undefined> =
    viewChild<ElementRef<HTMLElement>>('heading');
  private loadSubscription: Subscription | null = null;
  private merchantSubscription: Subscription | null = null;
  private similarSubscription: Subscription | null = null;
  private loadRun = 0;
  private urlKey = '';
  private pushNext = false;

  protected readonly groupLabel: Signal<string> = computed(
    (): string => GROUP_LABELS[this.state().groupBy],
  );
  protected readonly measureLabel: Signal<string> = computed(
    (): string => MEASURE_LABELS[this.state().measure],
  );
  protected readonly dates: Signal<{ startDate: string; endDate: string }> = computed(() =>
    effectiveDates(this.state()),
  );
  protected readonly rangeLine: Signal<string> = computed((): string => {
    const { startDate, endDate } = effectiveDates(this.state());
    return rangeText(startDate, endDate);
  });
  readonly crumbs: Signal<string[]> = computed((): string[] => [
    rootCrumb(this.state().measure, this.state().side),
    ...this.state().drill.map((s) => s.label),
  ]);
  protected readonly headingText: Signal<string> = computed((): string => {
    const s: ExploreState = this.state();
    const where: string = this.crumbs().at(-1) as string;
    return s.leaf
      ? `Transactions: ${where}`
      : `${this.measureLabel()} by ${this.groupLabel().toLowerCase()}${s.drill.length ? `: ${where}` : ''}`;
  });
  protected readonly settingsSummary: Signal<string> = computed((): string => {
    const s: ExploreState = this.state();
    const parts: string[] = [
      this.measureLabel(),
      `by ${this.groupLabel().toLowerCase()}`,
      s.rangeLabel,
    ];
    if (s.compare !== 'NONE') parts.push(`vs ${COMPARE_LABELS[s.compare].toLowerCase()}`);
    const count: number = this.filterCount();
    if (count > 0) parts.push(`${count} ${count === 1 ? 'filter' : 'filters'}`);
    return parts.join(' · ');
  });
  protected readonly filterCount: Signal<number> = computed((): number => {
    const f: ExploreFilters = this.state().filters;
    const facets: boolean[] = [
      f.accountIds.length > 0,
      f.categoryId !== undefined || !!f.uncategorized,
      f.merchantId !== undefined || !!f.noMerchant,
      f.tagId !== undefined || !!f.noTag,
      f.minAmount !== undefined || f.maxAmount !== undefined,
      this.state().period !== null,
    ];
    return facets.filter(Boolean).length;
  });
  protected readonly hasFilters: Signal<boolean> = computed((): boolean => {
    const f: ExploreFilters = this.state().filters;
    return (
      this.state().drill.length > 0 ||
      f.accountIds.length > 0 ||
      Object.entries(f).some(
        ([key, value]) => key !== 'accountIds' && value !== undefined && value !== false,
      )
    );
  });
  protected readonly emptyText: Signal<string> = computed((): string => {
    switch (this.state().measure) {
      case 'SPENDING':
        return 'No spending in this period';
      case 'INCOME':
        return 'No income in this period';
      default:
        return 'Nothing to show for this period';
    }
  });
  protected readonly biggest: Signal<ExploreRow | null> = computed((): ExploreRow | null =>
    biggestRow(this.result()?.rows ?? [], this.state().compare),
  );
  protected readonly linkable: Signal<{ ok: boolean; reason?: string }> = computed(() => {
    const base = isTransactionsLinkable(this.state().filters, this.state().measure);
    if (!base.ok) return base;
    const f: ExploreFilters = this.state().filters;
    const no = (reason: string): { ok: boolean; reason: string } => ({
      ok: false,
      reason: `The Transactions page can't ${reason}.`,
    });
    const contains = (names: string[], name: string | undefined): boolean =>
      !!name && names.some((other: string) => other.toLowerCase().includes(name.toLowerCase()));
    if (f.categoryId !== undefined) {
      const categories: Category[] = this.categories();
      if (categories.some((c: Category) => c.parent?.id === f.categoryId)) {
        return no('open a whole category group, only a single subcategory');
      }
      const others: string[] = categories
        .filter((c: Category) => c.id !== f.categoryId)
        .map((c) => c.name);
      if (contains(others, f.categoryName))
        return no('tell this category apart from others with similar names');
    }
    if (f.merchantId !== undefined) {
      const others: string[] = (this.similarMerchants() ?? this.merchants())
        .filter((m: Merchant) => m.id !== f.merchantId)
        .map((m: Merchant) => m.name);
      if (contains(others, f.merchantName))
        return no('tell this merchant apart from others with similar names');
    }
    return base;
  });
  protected readonly trimEmptyTrend: Signal<boolean> = computed(
    (): boolean => this.state().rangeLabel === 'All time',
  );

  readonly csvRows: Signal<string[][]> = computed((): string[][] => {
    const s: ExploreState = this.state();
    const result: ExploreResult | null = this.result();
    const number = (value: number | null): string =>
      value === null ? '' : s.measure === 'COUNT' ? String(value) : value.toFixed(2);
    return [
      [`${this.measureLabel()} by ${this.groupLabel().toLowerCase()}, ${this.rangeLine()}`],
      [`Filters: ${this.filtersSummary()}`],
      [
        this.groupLabel(),
        this.measureLabel(),
        'Comparison',
        'Change',
        'Count',
        ...(s.measure === 'SPENDING' ? ['Spent', 'Refunded'] : []),
      ],
      ...(result?.rows ?? []).map((r: ExploreRow): string[] => [
        r.label,
        number(r.value),
        number(r.comparisonValue),
        changeText(r.value, r.comparisonValue, s.measure).text.replace(/^[▲▼] /, ''),
        String(r.count),
        ...(s.measure === 'SPENDING'
          ? [number(r.value === null ? null : r.value + (r.refunded ?? 0)), number(r.refunded ?? 0)]
          : []),
      ]),
    ];
  });

  private readonly lookups = new LookupWarnings(
    this.toast,
    (): boolean => this.loadedOnce() && !this.loadError(),
  );

  constructor() {
    const { state, note } = hydrateState(this.route.snapshot.queryParams);
    this.state.set(state);
    this.view.set(this.route.snapshot.queryParams['view'] === 'networth' ? 'networth' : 'explorer');
    this.netWorthParams.set(nwOnly(this.route.snapshot.queryParams));
    this.leafIndex.set(this.pageFrom(this.route.snapshot.queryParams));
    this.note.set(note);
    this.urlKey = note ? '' : JSON.stringify(this.urlParams());

    effect((): void => {
      const params: Params = this.urlParams();
      untracked((): void => this.writeUrl(params));
    });

    effect((): void => {
      const name: string | undefined = this.state().filters.merchantName;
      untracked((): void => this.loadSimilarMerchants(name));
    });

    this.route.queryParams
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params: Params): void => this.followUrl(params));

    this.loadLookups();
    this.load();
  }

  onStateChange(change: Partial<ExploreState>): void {
    const previous: ExploreState = this.state();
    let next: ExploreState = { ...previous, ...change };
    const rangeChanged: boolean =
      next.startDate !== previous.startDate ||
      next.endDate !== previous.endDate ||
      next.rangeLabel !== previous.rangeLabel;
    if (rangeChanged) {
      next = { ...next, period: null, drill: next.drill.filter((s) => s.filterKey !== 'period') };
    }
    if (!isAllowed(next.measure, next.groupBy).ok) {
      next = { ...next, groupBy: 'MONTH' };
    }
    const wasTime: boolean = this.isTimeLike(previous.groupBy);
    const isTime: boolean = this.isTimeLike(next.groupBy);
    if (!wasTime && isTime && next.sort === 'value') {
      next = { ...next, sort: 'name', sortDir: defaultSortDir('name') };
    } else if (wasTime && !isTime && next.sort === 'name') {
      next = { ...next, sort: 'value', sortDir: defaultSortDir('value') };
    }
    this.commit(next);
  }

  onFiltersChange(filters: ExploreFilters): void {
    let next: ExploreState = reconcileDrill({ ...this.state(), filters });
    if (next.groupBy === 'SUBCATEGORY' && next.filters.categoryId === undefined) {
      next = { ...next, groupBy: 'CATEGORY' };
    }
    this.commit(next);
  }

  onDrill(row: ExploreRow): void {
    const next: ExploreState = drill(this.state(), row);
    if (next === this.state()) return;
    this.pushNext = true;
    this.say(
      next.leaf
        ? `Showing the transactions for ${row.label}`
        : `Showing ${row.label} by ${GROUP_LABELS[next.groupBy].toLowerCase()}`,
    );
    this.commit(next);
    this.focusHeading();
  }

  onFilterOnly(row: ExploreRow): void {
    const next: ExploreState = filterOnly(this.state(), row);
    if (next === this.state()) return;
    this.pushNext = true;
    this.say(`Filtered to ${row.label}`);
    this.commit(next);
  }

  onOpenTransactions(row: ExploreRow): void {
    const next: ExploreState = openTransactions(this.state(), row);
    if (next === this.state()) return;
    this.pushNext = true;
    this.say(`Showing the transactions for ${row.label}`);
    this.commit(next);
    this.focusHeading();
  }

  onStepBack(index: number): void {
    const next: ExploreState = stepBack(this.state(), index);
    if (next === this.state()) return;
    this.pushNext = true;
    this.say(
      `Showing ${this.measureLabel().toLowerCase()} by ${GROUP_LABELS[next.groupBy].toLowerCase()}`,
    );
    this.commit(next);
    this.focusHeading();
  }

  onSelectBucket(bucket: TrendBucket): void {
    const granularity: Granularity = trendGranularity(this.trend());
    const label: string = bucketLabel(bucket.start, granularity);
    this.pushNext = true;
    this.say(`Showing ${label}`);
    this.commit(selectPeriod(this.state(), bucket.start, granularity, label));
    this.focusHeading();
  }

  onEscape(event: Event): void {
    const target: HTMLElement | null = event.target instanceof HTMLElement ? event.target : null;
    if (this.view() !== 'explorer' || this.state().drill.length === 0) return;
    if (
      target?.closest(
        'input, textarea, select, [role="combobox"], [role="menu"], [aria-expanded="true"]',
      )
    )
      return;
    this.onStepBack(this.state().drill.length - 1);
  }

  clearFilters(): void {
    const s: ExploreState = this.state();
    this.commit({
      ...s,
      filters: { accountIds: [] },
      drill: [],
      period: null,
      leaf: false,
      groupBy: s.groupBy === 'SUBCATEGORY' ? 'CATEGORY' : s.groupBy,
    });
  }

  onPageChange(index: number): void {
    this.leafIndex.set(index);
    this.load();
  }

  onSortChange(sort: SortKey): void {
    this.state.update((s: ExploreState) => ({ ...s, sort, sortDir: defaultSortDir(sort) }));
  }

  onSortDirChange(sortDir: SortDir): void {
    this.state.update((s: ExploreState) => ({ ...s, sortDir }));
  }

  setView(view: View): void {
    if (view === this.view()) return;
    this.view.set(view);
    if (view === 'explorer') this.load();
  }

  onNetWorthParams(change: NetWorthParamsChange): void {
    if (change.push) this.pushNext = true;
    this.netWorthParams.set(change.params);
  }

  onMerchantSearch(term: string): void {
    this.loadMerchants(term.trim() || null);
  }

  retry(): void {
    this.lookups.retry();
    this.load();
  }

  exportCsv(): void {
    const { startDate, endDate } = effectiveDates(this.state());
    const slug = (value: string): string => value.toLowerCase().replace(/\s+/g, '-');
    const name = `reports_${slug(this.measureLabel())}-by-${slug(this.groupLabel())}_${startDate}_to_${endDate}.csv`;
    downloadCsv(name, toCsv(this.csvRows()));
  }

  async copyLink(): Promise<void> {
    const tree = this.router.createUrlTree([], { queryParams: this.urlParams() });
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}${this.router.serializeUrl(tree)}`,
      );
      this.toast.success('Link copied');
    } catch {
      this.toast.error('Could not copy the link');
    }
  }

  openInTransactions(): void {
    const queryParams: Params | null = this.linkable().ok
      ? toTransactionsQuery(this.state())
      : null;
    if (queryParams) {
      void this.router.navigate(['/transactions'], { queryParams });
    }
  }

  private isTimeLike(groupBy: ExploreState['groupBy']): boolean {
    return TIME_GROUPINGS.includes(groupBy) || groupBy === 'DAY_OF_WEEK';
  }

  private loadedSummary(): string {
    const count: number = this.filterCount();
    const filters: string = count > 0 ? `. ${count} ${count === 1 ? 'filter' : 'filters'}` : '';
    return `${this.headingText()}, ${this.rangeLine()}${filters}`;
  }

  private say(text: string): void {
    this.explicitAnnouncement = true;
    this.speak(text);
  }

  private speak(text: string): void {
    this.spokenTwice = text === this.spoken ? !this.spokenTwice : false;
    this.spoken = text;
    this.announcement.set(this.spokenTwice ? `${text}\u200b` : text);
  }

  private commit(next: ExploreState): void {
    this.state.set(next);
    this.leafIndex.set(0);
    this.search.set('');
    this.expandedOther.set(false);
    this.note.set(null);
    this.load();
  }

  private readonly loadedView = new LoadedView(this.toast);

  private load(): void {
    this.loadSubscription?.unsubscribe();
    if (this.view() !== 'explorer') {
      this.explicitAnnouncement = false;
      return;
    }
    const run: number = ++this.loadRun;
    const state: ExploreState = this.state();
    const view: string = JSON.stringify({
      ...state,
      sort: null,
      sortDir: null,
      page: this.leafIndex(),
    });
    const explicit: boolean = this.explicitAnnouncement;
    this.explicitAnnouncement = false;
    const announce: boolean = this.loadedOnce() && !explicit;
    if (announce) this.speak('Loading');
    this.loading.set(true);
    this.loadError.set(false);
    this.refusal.set(null);

    const softFail =
      <T>(label: string): ((error: unknown) => Observable<T | null>) =>
      (error: unknown): Observable<T | null> => {
        console.error(`Failed to load ${label}:`, error);
        return of(null);
      };
    this.loadSubscription = forkJoin({
      result: this.api.explore(state),
      trend: this.api.trend(state).pipe(catchError(softFail<ExploreTrend>('the trend'))),
      leaf: state.leaf
        ? this.api
            .transactions(state, this.leafIndex(), LEAF_PAGE_SIZE)
            .pipe(catchError(softFail<PageResponse<ExploreTransaction>>('the transactions')))
        : of(null),
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => {
          if (run === this.loadRun) this.loading.set(false);
        }),
      )
      .subscribe({
        next: ({ result, trend, leaf }): void => {
          this.result.set(result);
          this.trend.set(trend);
          this.leafPage.set(leaf);
          this.trendFailed.set(trend === null);
          this.leafFailed.set(state.leaf && leaf === null);
          this.loadedOnce.set(true);
          this.loadedView.loaded(view);
          this.lookups.flush();
          if (result.rows.length === 0 && !state.leaf) {
            this.speak(`No results for ${this.measureLabel().toLowerCase()}, ${this.rangeLine()}`);
          } else if (announce) {
            this.speak(this.loadedSummary());
          }
        },
        error: (error: unknown): void => {
          console.error('Failed to load the report:', error);
          const reason: string | null = refusalOf(error);
          if (reason === null && this.loadedView.keepAfterFailure(view, (): void => this.retry()))
            return;
          this.result.set(null);
          this.trend.set(null);
          this.leafPage.set(null);
          this.trendFailed.set(false);
          this.leafFailed.set(false);
          this.refusal.set(reason);
          this.loadError.set(reason === null);
          this.speak(reason ?? 'Failed to load this report.');
        },
      });
  }

  private focusHeading(): void {
    afterNextRender((): void => this.heading()?.nativeElement.focus(), { injector: this.injector });
  }

  private pageFrom(params: Params): number {
    const page = Number(params['page']);
    return Number.isInteger(page) && page > 0 ? page : 0;
  }

  private urlParams(): Params {
    if (this.view() === 'networth') return { view: 'networth', ...this.netWorthParams() };
    const params: Params = toQueryParams(this.state());
    if (this.state().leaf && this.leafIndex() > 0) params['page'] = String(this.leafIndex());
    return params;
  }

  private writeUrl(params: Params): void {
    const key: string = JSON.stringify(params);
    if (key === this.urlKey) return;
    this.urlKey = key;
    const replaceUrl = !this.pushNext;
    this.pushNext = false;
    void this.router.navigate([], { queryParams: params, replaceUrl });
  }

  private followUrl(params: Params): void {
    const view: View = params['view'] === 'networth' ? 'networth' : 'explorer';
    if (view === 'networth') {
      const nw: Params = nwOnly(params);
      if (JSON.stringify({ view, ...nw }) === JSON.stringify(this.urlParams())) return;
      this.urlKey = JSON.stringify({ view, ...nw });
      this.netWorthParams.set(nw);
      this.view.set(view);
      return;
    }
    const { state, note } = hydrateState(params);
    const index: number = this.pageFrom(params);
    const incoming: string = JSON.stringify({
      ...toQueryParams(state),
      ...(state.leaf && index > 0 ? { page: String(index) } : {}),
    });
    if (incoming === JSON.stringify(this.urlParams())) return;
    this.urlKey = incoming;
    this.state.set(state);
    this.view.set(view);
    this.leafIndex.set(index);
    this.note.set(note);
    this.load();
  }

  private loadLookups(): void {
    this.loadAccounts();
    this.loadCategories();
    this.loadTags();
    this.loadMerchants(null);
  }

  private loadAccounts(): void {
    this.accountApi
      .getAccounts(SKIP_TOAST_OPTIONS)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data: Account[]): void => this.accounts.set(data),
        error: (): void =>
          this.lookups.fail('Failed to load accounts', (): void => this.loadAccounts()),
      });
  }

  private loadCategories(): void {
    this.categoryApi
      .getCategories(SKIP_TOAST_OPTIONS)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data: Category[]): void => this.categories.set(data),
        error: (): void =>
          this.lookups.fail('Failed to load categories', (): void => this.loadCategories()),
      });
  }

  private loadTags(): void {
    this.tagApi
      .getTags(SKIP_TOAST_OPTIONS)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data: Tag[]): void => this.tags.set(data),
        error: (): void => this.lookups.fail('Failed to load tags', (): void => this.loadTags()),
      });
  }

  private loadSimilarMerchants(name: string | undefined): void {
    this.similarSubscription?.unsubscribe();
    this.similarMerchants.set(null);
    if (!name) return;
    this.similarSubscription = this.merchantApi
      .getMerchants(name, { page: 0, size: LOOKUP_PAGE_SIZE })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res: PageResponse<Merchant>): void => this.similarMerchants.set(res.content),
        error: (error: unknown): void =>
          console.error('Failed to look up similar merchants:', error),
      });
  }

  private loadMerchants(term: string | null): void {
    this.merchantSubscription?.unsubscribe();
    this.merchantSubscription = this.merchantApi
      .getMerchants(term, { page: 0, size: LOOKUP_PAGE_SIZE })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res: PageResponse<Merchant>): void => {
          this.merchants.set(res.content);
          this.lookups.loaded(MERCHANTS_FAILED);
        },
        error: (): void =>
          this.lookups.fail(MERCHANTS_FAILED, (): void => this.loadMerchants(term)),
      });
  }

  private filtersSummary(): string {
    const f: ExploreFilters = this.state().filters;
    const parts: string[] = [];
    if (f.accountIds.length) {
      parts.push(
        `accounts ${f.accountIds.map((id) => this.accounts().find((a) => a.id === id)?.name ?? id).join(', ')}`,
      );
    }
    if (f.categoryName) parts.push(`category ${f.categoryName}`);
    if (f.uncategorized) parts.push('uncategorized');
    if (f.merchantName) parts.push(`merchant ${f.merchantName}`);
    if (f.noMerchant) parts.push('no merchant');
    if (f.tagId !== undefined)
      parts.push(`tag ${this.tags().find((t) => t.id === f.tagId)?.name ?? f.tagId}`);
    if (f.noTag) parts.push('no tag');
    if (f.minAmount !== undefined) parts.push(`at least ${f.minAmount}`);
    if (f.maxAmount !== undefined) parts.push(`at most ${f.maxAmount}`);
    const period: string | undefined = this.state().period?.label;
    if (period) parts.push(`period ${period}`);
    return parts.length ? parts.join('; ') : 'none';
  }
}
