import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  OnInit,
  Signal,
  signal,
  untracked,
  WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Params, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { finalize, forkJoin, Subscription } from 'rxjs';
import { CardModule } from 'primeng/card';
import { Select } from 'primeng/select';
import { SkeletonModule } from 'primeng/skeleton';
import { SelectButtonModule } from 'primeng/selectbutton';

import {
  ActionItem,
  CashFlowTrend,
  CategoryBreakdown,
  DashboardPulse,
  MerchantBreakdown,
  MonthOption,
  YearOption,
  YtdSummary,
} from '@models/dashboard.model';
import { DashboardApiService } from './services/dashboard-api.service';
import { CategoryApiService } from '@features/categories/services/category-api.service';
import { ToastService } from '@core/services/toast.service';
import { PulseCardComponent } from './components/pulse-card/pulse-card.component';
import {
  CashFlowTrendComponent,
  FocusMonth,
} from './components/cash-flow-trend/cash-flow-trend.component';
import { YtdSummaryComponent } from './components/ytd-summary/ytd-summary.component';
import { KeptCardComponent } from './components/kept-card/kept-card.component';
import { ReviewBannerComponent } from './components/review-banner/review-banner.component';
import {
  describePeriod,
  formatRange,
  monthRange,
  previousMonthRange,
  previousRange,
} from './utils/period-label';
import {
  buildPeriodParams,
  parsePeriodParams,
  PeriodPreset,
  PeriodSelection,
  YEARS_AHEAD,
  YEARS_BACK,
} from './utils/period-url';
import { CategoryChartComponent } from './components/category-chart/category-chart.component';
import { EmptyPeriodComponent, LatestData } from './components/empty-period/empty-period.component';
import { TransactionApiService } from '@features/transactions/services/transaction-api.service';
import { ScreenToolbarComponent } from '@shared/components/screen-toolbar/screen-toolbar';
import { FormatCurrencyPipe } from '@shared/pipes/format-currency.pipe';
import { toLocalDateString } from '@shared/utils/transaction.utils';
import { PageErrorStateComponent } from '@shared/components/page-error-state/page-error-state.component';

type RangePreset = PeriodPreset;

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    CardModule,
    Select,
    SelectButtonModule,
    SkeletonModule,
    ScreenToolbarComponent,
    PulseCardComponent,
    CashFlowTrendComponent,
    YtdSummaryComponent,
    KeptCardComponent,
    ReviewBannerComponent,
    CategoryChartComponent,
    EmptyPeriodComponent,
    FormatCurrencyPipe,
    PageErrorStateComponent,
  ],
  templateUrl: './dashboard.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardComponent implements OnInit {
  private readonly dashboardApi: DashboardApiService = inject(DashboardApiService);
  private readonly categoryApi: CategoryApiService = inject(CategoryApiService);
  private readonly toast: ToastService = inject(ToastService);
  private readonly destroyRef: DestroyRef = inject(DestroyRef);
  private readonly transactionApi: TransactionApiService = inject(TransactionApiService);
  private readonly route: ActivatedRoute = inject(ActivatedRoute);
  private readonly router: Router = inject(Router);

  private readonly currentDate: Date = new Date();

  readonly selectedPreset: WritableSignal<RangePreset> = signal('LAST_MONTH');

  readonly selectedMonth: WritableSignal<number> = signal(this.currentDate.getMonth());

  readonly selectedYear: WritableSignal<number> = signal(this.currentDate.getFullYear());

  readonly pulse: WritableSignal<DashboardPulse | null> = signal(null);

  readonly trends: WritableSignal<CashFlowTrend[]> = signal([]);

  readonly ytd: WritableSignal<YtdSummary | null> = signal(null);

  readonly actions: WritableSignal<ActionItem[]> = signal([]);

  readonly topCategories: WritableSignal<CategoryBreakdown[]> = signal([]);

  readonly topMerchants: WritableSignal<MerchantBreakdown[]> = signal([]);

  readonly loading: WritableSignal<boolean> = signal(false);

  readonly loadError: WritableSignal<boolean> = signal(false);

  readonly periodRange: Signal<{ start: string; end: string } | null> = computed(() => {
    const preset: RangePreset = this.selectedPreset();

    if (preset === 'CUSTOM') {
      return null;
    }

    let start: Date;
    let end: Date;

    switch (preset) {
      case 'THIS_MONTH':
        start = new Date(this.currentDate.getFullYear(), this.currentDate.getMonth(), 1);
        end = this.currentDate;
        break;
      case 'LAST_MONTH':
        start = new Date(this.currentDate.getFullYear(), this.currentDate.getMonth() - 1, 1);
        end = new Date(this.currentDate.getFullYear(), this.currentDate.getMonth(), 0);
        break;
      case 'THIS_YEAR':
        start = new Date(this.currentDate.getFullYear(), 0, 1);
        end = this.currentDate;
        break;
      case 'LAST_YEAR':
        start = new Date(this.currentDate.getFullYear() - 1, 0, 1);
        end = new Date(this.currentDate.getFullYear() - 1, 11, 31);
        break;
      default:
        return null;
    }

    return {
      start: toLocalDateString(start),
      end: toLocalDateString(end),
    };
  });

  readonly ytdYear: Signal<number> = computed((): number => {
    const range = this.periodRange();
    return range ? Number(range.end.slice(0, 4)) : this.selectedYear();
  });

  private loadSubscription: Subscription | null = null;

  private loadId = 0;

  private readonly transactionDates: Signal<{ startDate: string; endDate: string }> = computed(
    () => {
      const range = this.periodRange() ?? monthRange(this.selectedMonth(), this.selectedYear());
      return { startDate: range.start, endDate: range.end };
    },
  );

  readonly incomeLink: Signal<Params> = computed((): Params => ({
    type: 'INCOME',
    ...this.transactionDates(),
  }));

  readonly expenseLink: Signal<Params> = computed((): Params => ({
    type: 'EXPENSE',
    ...this.transactionDates(),
  }));

  merchantLink(merchantName: string): Params {
    return { ...this.expenseLink(), merchant: merchantName };
  }

  readonly focusMonth: Signal<FocusMonth | null> = computed((): FocusMonth | null => {
    const preset: RangePreset = this.selectedPreset();
    if (preset === 'THIS_YEAR' || preset === 'LAST_YEAR') {
      return null;
    }
    const start: string = (
      this.periodRange() ?? monthRange(this.selectedMonth(), this.selectedYear())
    ).start;
    return { year: Number(start.slice(0, 4)), month: Number(start.slice(5, 7)) };
  });

  readonly periodLabel: Signal<string> = computed((): string =>
    formatRange(this.periodRange() ?? monthRange(this.selectedMonth(), this.selectedYear())),
  );

  readonly isEmptyPeriod: Signal<boolean> = computed((): boolean => {
    const pulse: DashboardPulse | null = this.pulse();
    return pulse !== null && pulse.currentIncome === 0 && pulse.currentExpense === 0;
  });

  private readonly latestDataDate: WritableSignal<string | null> = signal(null);

  readonly latestJump: Signal<LatestData | null> = computed((): LatestData | null => {
    const date: string | null = this.latestDataDate();
    if (!date || !/^\d{4}-\d{2}/.test(date)) {
      return null;
    }
    const year = Number(date.slice(0, 4));
    const month = Number(date.slice(5, 7));
    const range = this.periodRange() ?? monthRange(this.selectedMonth(), this.selectedYear());
    if (date.slice(0, 10) >= range.start && date.slice(0, 10) <= range.end) {
      return null;
    }
    const link: Params = buildPeriodParams('CUSTOM', month, year);
    if (!parsePeriodParams(link, this.currentDate, this.defaultMonthYear())) {
      return null;
    }
    return { label: formatRange(monthRange(month, year)), link };
  });

  readonly periodSubtitle: Signal<string> = computed((): string => {
    const range = this.periodRange();
    const month: number = this.selectedMonth();
    const year: number = this.selectedYear();
    const current = range ?? monthRange(month, year);
    if (this.isEmptyPeriod()) {
      return formatRange(current);
    }
    return describePeriod(current, range ? previousRange(range) : previousMonthRange(month, year));
  });

  readonly presetOptions = [
    { label: 'This month', value: 'THIS_MONTH' },
    { label: 'Last month', value: 'LAST_MONTH' },
    { label: 'This year', value: 'THIS_YEAR' },
    { label: 'Last year', value: 'LAST_YEAR' },
    { label: 'Custom range', value: 'CUSTOM' },
  ];

  readonly monthOptions: MonthOption[] = [
    { label: 'January', value: 1 },
    { label: 'February', value: 2 },
    { label: 'March', value: 3 },
    { label: 'April', value: 4 },
    { label: 'May', value: 5 },
    { label: 'June', value: 6 },
    { label: 'July', value: 7 },
    { label: 'August', value: 8 },
    { label: 'September', value: 9 },
    { label: 'October', value: 10 },
    { label: 'November', value: 11 },
    { label: 'December', value: 12 },
  ];

  yearOptions: YearOption[] = [];

  constructor() {
    effect((): void => {
      this.periodRange();
      this.selectedMonth();
      this.selectedYear();

      this.loadAllData();
    });

    effect((): void => {
      const preset: RangePreset = this.selectedPreset();
      const month: number = this.selectedMonth();
      const year: number = this.selectedYear();
      untracked((): void => this.writePeriodToUrl(preset, month, year));
    });

    effect((): void => {
      if (this.isEmptyPeriod()) {
        untracked((): void => this.loadLatestDataDate());
      }
    });
  }

  ngOnInit(): void {
    this.initializeSelectedPeriod();
    this.initializeYearOptions();

    this.route.queryParams
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params: Params): void => this.applyPeriodFromUrl(params));
  }

  loadAllData(): void {
    this.loadSubscription?.unsubscribe();
    const loadId: number = ++this.loadId;
    this.loading.set(true);
    this.loadError.set(false);
    const range = this.periodRange();
    const month: number = this.selectedMonth();
    const year: number = this.selectedYear();

    this.loadSubscription = forkJoin({
      pulse: range
        ? this.dashboardApi.getPulse(undefined, undefined, range.start, range.end)
        : this.dashboardApi.getPulse(month, year),

      trends: this.dashboardApi.getCashFlowTrend(),
      ytd: this.dashboardApi.getYtdSummary(this.ytdYear()),
      actions: this.dashboardApi.getActionItems(),

      categories: range
        ? this.dashboardApi.getCategoryBreakdown(undefined, undefined, range.start, range.end)
        : this.dashboardApi.getCategoryBreakdown(month, year),

      merchants: range
        ? this.dashboardApi.getMerchantBreakdown(undefined, undefined, range.start, range.end)
        : this.dashboardApi.getMerchantBreakdown(month, year),
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => {
          if (loadId === this.loadId) {
            this.loading.set(false);
          }
        }),
      )
      .subscribe({
        next: (res): void => {
          this.pulse.set(res.pulse);
          this.trends.set(res.trends);
          this.ytd.set(res.ytd);
          this.actions.set(res.actions);
          this.topMerchants.set(
            [...res.merchants].sort((a, b): number => b.total - a.total).slice(0, 5),
          );
          this.topCategories.set(res.categories);
        },
        error: (err: unknown): void => {
          console.error('Dashboard data load failed:', err);
          if (this.pulse()) this.toast.error('Failed to update dashboard data.');
          this.loadError.set(true);
        },
      });
  }

  private loadLatestDataDate(): void {
    this.latestDataDate.set(null);
    this.transactionApi
      .getTransactions({}, { page: 0, size: 1, sort: 'date,desc' })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page): void => this.latestDataDate.set(page.content[0]?.date ?? null),
        error: (): void => this.latestDataDate.set(null),
      });
  }

  private defaultMonthYear(): { month: number; year: number } {
    return this.currentDate.getMonth() === 0
      ? { month: 12, year: this.currentDate.getFullYear() - 1 }
      : { month: this.currentDate.getMonth(), year: this.currentDate.getFullYear() };
  }

  private initializeSelectedPeriod(): void {
    const { month, year } = this.defaultMonthYear();
    this.selectedMonth.set(month);
    this.selectedYear.set(year);
  }

  private applyPeriodFromUrl(params: Params): void {
    const fallback = this.defaultMonthYear();
    const period: PeriodSelection = parsePeriodParams(params, this.currentDate, fallback) ?? {
      preset: 'LAST_MONTH',
      ...fallback,
    };
    this.selectedPreset.set(period.preset);
    this.selectedMonth.set(period.month);
    this.selectedYear.set(period.year);
  }

  private writePeriodToUrl(preset: RangePreset, month: number, year: number): void {
    const next: Params = buildPeriodParams(preset, month, year);
    const current: Params = this.route.snapshot.queryParams;
    const same: boolean = ['period', 'month', 'year'].every(
      (key: string): boolean => String(next[key] ?? '') === String(current[key] ?? ''),
    );
    if (same) {
      return;
    }
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: next,
      replaceUrl: true,
    });
  }

  private initializeYearOptions(): void {
    const currentYear = this.currentDate.getFullYear();
    const years: YearOption[] = [];
    for (let year = currentYear - YEARS_BACK; year <= currentYear + YEARS_AHEAD; year++) {
      years.push({ label: year.toString(), value: year });
    }
    this.yearOptions = years;
  }
}
