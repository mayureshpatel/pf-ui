import { vi, Mocked } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, of, Subject, throwError } from 'rxjs';
import { DashboardComponent } from './dashboard.component';
import { DashboardApiService } from './services/dashboard-api.service';
import { CategoryApiService } from '@features/categories/services/category-api.service';
import { ToastService } from '@core/services/toast.service';
import { TransactionApiService } from '@features/transactions/services/transaction-api.service';
import { ActionType, DashboardPulse } from '@models/dashboard.model';
import { PageResponse, Transaction } from '@models/transaction.model';
import { PulseCardComponent } from './components/pulse-card/pulse-card.component';
import { YtdSummaryComponent } from './components/ytd-summary/ytd-summary.component';
import { KeptCardComponent } from './components/kept-card/kept-card.component';
import { ReviewBannerComponent } from './components/review-banner/review-banner.component';

describe('DashboardComponent', () => {
  let fixture: ComponentFixture<DashboardComponent>;
  let component: DashboardComponent;
  let mockDashboardApi: Mocked<
    Pick<
      DashboardApiService,
      | 'getPulse'
      | 'getCashFlowTrend'
      | 'getYtdSummary'
      | 'getActionItems'
      | 'getCategoryBreakdown'
      | 'getMerchantBreakdown'
    >
  >;
  let mockToast: Mocked<Pick<ToastService, 'success' | 'error' | 'info'>>;
  let mockTransactionApi: Mocked<Pick<TransactionApiService, 'getTransactions'>>;

  function latestPage(date: string | null): Observable<PageResponse<Transaction>> {
    return of({
      content: date ? [{ date }] : [],
      totalElements: date ? 1 : 0,
      totalPages: date ? 1 : 0,
      number: 0,
      size: 1,
    } as unknown as PageResponse<Transaction>);
  }

  const mockPulse: DashboardPulse = {
    currentIncome: 1000,
    previousIncome: 900,
    currentExpense: 500,
    previousExpense: 450,
    currentSavingsRate: 50,
    previousSavingsRate: 50,
  };
  const mockMerchants = [1, 2, 3, 4, 5, 6, 7].map((id) => ({
    representativeMerchantId: id,
    displayName: `Merchant ${id}`,
    total: id * 10,
    transactionCount: id,
  }));

  function setUp(now: Date): void {
    vi.useFakeTimers();
    vi.setSystemTime(now);

    mockDashboardApi = {
      getPulse: vi.fn().mockReturnValue(of(mockPulse)),
      getCashFlowTrend: vi.fn().mockReturnValue(of([])),
      getYtdSummary: vi.fn().mockReturnValue(of({})),
      getActionItems: vi.fn().mockReturnValue(of([])),
      getCategoryBreakdown: vi.fn().mockReturnValue(of([])),
      getMerchantBreakdown: vi.fn().mockReturnValue(of(mockMerchants)),
    };
    mockToast = { success: vi.fn(), error: vi.fn(), info: vi.fn() };
    mockTransactionApi = { getTransactions: vi.fn().mockReturnValue(latestPage('2026-08-31')) };

    TestBed.configureTestingModule({
      imports: [DashboardComponent],
      providers: [
        { provide: DashboardApiService, useValue: mockDashboardApi },
        { provide: CategoryApiService, useValue: {} },
        { provide: ToastService, useValue: mockToast },
        { provide: TransactionApiService, useValue: mockTransactionApi },
        provideRouter([]),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(DashboardComponent);
    component = fixture.componentInstance;
  }

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('default period selection', () => {
    it('should default to the previous month for a non-January current month', () => {
      setUp(new Date(2026, 2, 15));

      fixture.detectChanges();

      expect(component.selectedPreset()).toBe('LAST_MONTH');
      expect(component.selectedMonth()).toBe(2);
      expect(component.selectedYear()).toBe(2026);
    });

    it('should wrap to December of the prior year when the current month is January', () => {
      setUp(new Date(2026, 0, 15));

      fixture.detectChanges();

      expect(component.selectedMonth()).toBe(12);
      expect(component.selectedYear()).toBe(2025);
    });

    it('should label the presets as Transactions does (PF-953)', () => {
      setUp(new Date(2026, 2, 15));

      expect(component.presetOptions.map((option) => option.label)).toEqual([
        'This month',
        'Last month',
        'This year',
        'Last year',
        'Custom range',
      ]);
    });
  });

  describe('periodRange', () => {
    beforeEach(() => {
      setUp(new Date(2026, 5, 15));
      fixture.detectChanges();
    });

    it('should compute THIS_MONTH as the 1st of the current month through today', () => {
      component.selectedPreset.set('THIS_MONTH');

      expect(component.periodRange()).toEqual({ start: '2026-06-01', end: '2026-06-15' });
    });

    it('should compute LAST_MONTH as the full previous calendar month', () => {
      component.selectedPreset.set('LAST_MONTH');

      expect(component.periodRange()).toEqual({ start: '2026-05-01', end: '2026-05-31' });
    });

    it('should compute THIS_YEAR as Jan 1 through today', () => {
      component.selectedPreset.set('THIS_YEAR');

      expect(component.periodRange()).toEqual({ start: '2026-01-01', end: '2026-06-15' });
    });

    it('should compute LAST_YEAR as the full previous calendar year', () => {
      component.selectedPreset.set('LAST_YEAR');

      expect(component.periodRange()).toEqual({ start: '2025-01-01', end: '2025-12-31' });
    });

    it('should return null for CUSTOM, signaling month/year filtering instead of a range', () => {
      component.selectedPreset.set('CUSTOM');

      expect(component.periodRange()).toBeNull();
    });
  });

  describe('periodRange local calendar days (PF-861)', () => {
    it('should end THIS_MONTH on the local date in the evening, not the next UTC day', () => {
      setUp(new Date(2026, 9, 16, 21, 0));
      fixture.detectChanges();

      component.selectedPreset.set('THIS_MONTH');

      expect(component.periodRange()).toEqual({ start: '2026-10-01', end: '2026-10-16' });
    });

    it('should cover the whole previous month for LAST_MONTH just after local midnight', () => {
      setUp(new Date(2026, 9, 15, 0, 30));
      fixture.detectChanges();

      component.selectedPreset.set('LAST_MONTH');

      expect(component.periodRange()).toEqual({ start: '2026-09-01', end: '2026-09-30' });
    });

    it('should start THIS_YEAR on Jan 1 and LAST_YEAR on its own Jan 1 just after local midnight', () => {
      setUp(new Date(2026, 9, 15, 0, 30));
      fixture.detectChanges();

      component.selectedPreset.set('THIS_YEAR');
      expect(component.periodRange()).toEqual({ start: '2026-01-01', end: '2026-10-15' });

      component.selectedPreset.set('LAST_YEAR');
      expect(component.periodRange()).toEqual({ start: '2025-01-01', end: '2025-12-31' });
    });
  });

  describe('loadAllData', () => {
    beforeEach(() => {
      setUp(new Date(2026, 5, 15));
    });

    it('should call getPulse with a date range for a non-custom preset', () => {
      fixture.detectChanges();
      component.selectedPreset.set('LAST_MONTH');
      fixture.detectChanges();

      expect(mockDashboardApi.getPulse).toHaveBeenCalledWith(
        undefined,
        undefined,
        '2026-05-01',
        '2026-05-31',
      );
    });

    it('should call getPulse with month/year (no range) for CUSTOM', () => {
      fixture.detectChanges();
      component.selectedPreset.set('CUSTOM');
      component.selectedMonth.set(3);
      component.selectedYear.set(2025);
      fixture.detectChanges();

      expect(mockDashboardApi.getPulse).toHaveBeenLastCalledWith(3, 2025);
    });

    it('should pass income and expenses to two pulse cards and everything else to the kept card', () => {
      fixture.detectChanges();

      const cards = fixture.debugElement.queryAll(By.directive(PulseCardComponent));
      expect(cards.length).toBe(2);
      const income = cards[0].componentInstance as PulseCardComponent;
      expect(income.value()).toBe(1000);
      expect(income.previousValue()).toBe(900);

      const expense = cards[1].componentInstance as PulseCardComponent;
      expect(expense.value()).toBe(500);
      expect(expense.previousValue()).toBe(450);

      const kept = fixture.debugElement.query(By.directive(KeptCardComponent))
        .componentInstance as KeptCardComponent;
      expect(kept.income()).toBe(1000);
      expect(kept.expense()).toBe(500);
      expect(kept.previousIncome()).toBe(900);
      expect(kept.previousExpense()).toBe(450);
      expect(kept.savingsRate()).toBe(50);
    });

    it('PF-915: should colour the income card in the emerald pair that reads on white', () => {
      fixture.detectChanges();

      const income = fixture.debugElement.queryAll(By.directive(PulseCardComponent))[0]
        .componentInstance as PulseCardComponent;
      expect(income.color()).toBe('text-emerald-700 dark:text-emerald-400');
    });

    it('should pass loaded ytd data down to the ytd summary widget', () => {
      mockDashboardApi.getYtdSummary.mockReturnValue(
        of({
          year: 2026,
          totalIncome: 12000,
          totalExpense: 8000,
          netSavings: 4000,
          avgSavingsRate: 33.3,
        }),
      );

      fixture.detectChanges();

      const ytdSummary = fixture.debugElement.query(By.directive(YtdSummaryComponent))
        .componentInstance as YtdSummaryComponent;
      expect(ytdSummary.totalIncome()).toBe(12000);
      expect(ytdSummary.totalExpense()).toBe(8000);
      expect(ytdSummary.avgSavingsRate()).toBe(33.3);
    });

    it('should populate all signals from the loaded data', () => {
      fixture.detectChanges();

      expect(component.pulse()).toEqual(mockPulse);
      expect(component.topMerchants().length).toBe(5);
    });

    it('should keep the 5 highest-spending merchants, largest first, whatever order the API returns', () => {
      fixture.detectChanges();

      expect(component.topMerchants().map((m) => m.total)).toEqual([70, 60, 50, 40, 30]);
    });

    it('should cap topMerchants to the top 5', () => {
      fixture.detectChanges();

      expect(component.topMerchants().length).toBe(5);
    });

    it('should toggle loading around the request', () => {
      fixture.detectChanges();

      expect(component.loading()).toBe(false);
    });

    it('should leave the page error as the only alert when the first load fails', () => {
      mockDashboardApi.getPulse.mockReturnValue(throwError(() => new Error('network error')));

      fixture.detectChanges();

      expect(mockToast.error).not.toHaveBeenCalled();
      expect(component.loading()).toBe(false);
      expect(fixture.nativeElement.querySelectorAll('[role="alert"]').length).toBe(1);
    });

    it('should toast when a refresh fails with data already on screen', () => {
      fixture.detectChanges();
      mockDashboardApi.getPulse.mockReturnValue(throwError(() => new Error('network error')));

      component.loadAllData();
      fixture.detectChanges();

      expect(mockToast.error).toHaveBeenCalledWith('Failed to update dashboard data.');
      expect(component.loading()).toBe(false);
    });
  });

  describe('month picked out in the chart', () => {
    beforeEach(() => {
      setUp(new Date(2026, 5, 15));
      fixture.detectChanges();
    });

    it('should pick out last month for the Last Month preset', () => {
      component.selectedPreset.set('LAST_MONTH');

      expect(component.focusMonth()).toEqual({ month: 5, year: 2026 });
    });

    it('should pick out the chosen month for a custom period', () => {
      component.selectedPreset.set('CUSTOM');
      component.selectedMonth.set(3);
      component.selectedYear.set(2025);

      expect(component.focusMonth()).toEqual({ month: 3, year: 2025 });
    });

    it('should pick out no month for a whole year', () => {
      component.selectedPreset.set('THIS_YEAR');

      expect(component.focusMonth()).toBeNull();
    });
  });

  describe('layout (real browser; skipped where the test runner has none)', () => {
    function hasLayout(): boolean {
      const probe: HTMLDivElement = document.createElement('div');
      probe.style.cssText = 'position:absolute;width:100px;height:10px';
      document.body.appendChild(probe);
      const laidOut: boolean = probe.offsetWidth === 100;
      probe.remove();
      return laidOut;
    }

    async function render(viewport: number, contentWidth: number): Promise<void> {
      setUp(new Date(2026, 5, 15));
      const { page } = await import('vitest/browser');
      await page.viewport(viewport, 900);
      fixture.nativeElement.style.display = 'block';
      fixture.nativeElement.style.width = `${contentWidth}px`;
      fixture.detectChanges();
      fixture.detectChanges();
    }

    it.each([
      [1024, 755],
      [1280, 960],
      [1440, 1088],
    ])(
      'should keep the Income figure at its larger size at a %ipx viewport',
      async (viewport: number, contentWidth: number) => {
        if (!hasLayout()) {
          return;
        }

        await render(viewport, contentWidth);

        const figure: HTMLElement = fixture.nativeElement.querySelector(
          '[data-testid="pulse-amount"]',
        );
        expect(getComputedStyle(figure).fontSize).toBe('30px');
      },
    );
  });

  describe('period with nothing in it', () => {
    const emptyPulse = {
      currentIncome: 0,
      previousIncome: 3157.92,
      currentExpense: 0,
      previousExpense: 7.08,
      currentSavingsRate: 0,
      previousSavingsRate: 0,
    };

    function emptyState(): HTMLElement | null {
      return fixture.nativeElement.querySelector('app-empty-period');
    }

    function arrangeEmpty(latestDate: string | null): void {
      setUp(new Date(2026, 10, 11));
      mockDashboardApi.getPulse.mockReturnValue(of(emptyPulse));
      mockTransactionApi.getTransactions.mockReturnValue(latestPage(latestDate));
      fixture.detectChanges();
      fixture.detectChanges();
    }

    it('should replace the three cards with one calm state instead of a 100% change', () => {
      arrangeEmpty('2026-08-31');

      expect(emptyState()).not.toBeNull();
      expect(fixture.debugElement.queryAll(By.directive(PulseCardComponent)).length).toBe(0);
      expect(fixture.debugElement.query(By.directive(KeptCardComponent))).toBeNull();
      expect(emptyState()?.textContent).toContain('No income or spending in October 2026');
      expect(fixture.nativeElement.textContent).not.toContain('100%');
    });

    it('should name the period alone in the subtitle, with nothing to compare (PF-953)', () => {
      arrangeEmpty('2026-08-31');

      expect(component.periodSubtitle()).toBe('October 2026');
    });

    it('should offer a jump to the latest month that has data', () => {
      arrangeEmpty('2026-08-31');

      const anchor: HTMLAnchorElement = emptyState()!.querySelector('a') as HTMLAnchorElement;
      expect(anchor.textContent?.trim()).toBe('Jump to August 2026');
      expect(anchor.getAttribute('href')).toBe('/dashboard?period=CUSTOM&month=8&year=2026');
      expect(mockTransactionApi.getTransactions).toHaveBeenCalledWith(
        {},
        { page: 0, size: 1, sort: 'date,desc' },
      );
    });

    it('should offer no jump when the account has no transactions at all', () => {
      arrangeEmpty(null);

      expect(emptyState()).not.toBeNull();
      expect(emptyState()?.querySelector('a')).toBeNull();
    });

    it('should offer no jump when the latest data is already inside the shown period', () => {
      arrangeEmpty('2026-10-05');

      expect(emptyState()?.querySelector('a')).toBeNull();
    });

    it('should offer no jump to a month the period picker cannot reach', () => {
      arrangeEmpty('2019-03-05');

      expect(emptyState()?.querySelector('a')).toBeNull();
    });

    it('should keep the three cards, and skip the lookup, when the period has data', () => {
      setUp(new Date(2026, 10, 11));

      fixture.detectChanges();

      expect(emptyState()).toBeNull();
      expect(fixture.debugElement.queryAll(By.directive(PulseCardComponent)).length).toBe(2);
      expect(mockTransactionApi.getTransactions).not.toHaveBeenCalled();
    });

    it('should still show deltas when only one side of the period is empty', () => {
      setUp(new Date(2026, 10, 11));
      mockDashboardApi.getPulse.mockReturnValue(
        of({ ...emptyPulse, currentIncome: 500, previousIncome: 400 }),
      );

      fixture.detectChanges();

      expect(emptyState()).toBeNull();
      expect(fixture.debugElement.queryAll(By.directive(PulseCardComponent)).length).toBe(2);
    });
  });

  describe('period in the URL', () => {
    let harness: RouterTestingHarness;
    let router: Router;

    async function setUpRouted(url: string, now: Date): Promise<void> {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(now);

      mockDashboardApi = {
        getPulse: vi.fn().mockReturnValue(of(mockPulse)),
        getCashFlowTrend: vi.fn().mockReturnValue(of([])),
        getYtdSummary: vi.fn().mockReturnValue(of({})),
        getActionItems: vi.fn().mockReturnValue(of([])),
        getCategoryBreakdown: vi.fn().mockReturnValue(of([])),
        getMerchantBreakdown: vi.fn().mockReturnValue(of(mockMerchants)),
      };
      mockToast = { success: vi.fn(), error: vi.fn(), info: vi.fn() };
      mockTransactionApi = { getTransactions: vi.fn().mockReturnValue(latestPage('2026-08-31')) };

      TestBed.configureTestingModule({
        providers: [
          { provide: DashboardApiService, useValue: mockDashboardApi },
          { provide: CategoryApiService, useValue: {} },
          { provide: ToastService, useValue: mockToast },
          { provide: TransactionApiService, useValue: mockTransactionApi },
          provideRouter([{ path: 'dashboard', component: DashboardComponent }]),
        ],
      });
      router = TestBed.inject(Router);
      harness = await RouterTestingHarness.create();
      component = await harness.navigateByUrl(url, DashboardComponent);
      harness.detectChanges();
    }

    it('should open on the preset named in the URL', async () => {
      await setUpRouted('/dashboard?period=THIS_YEAR', new Date(2026, 5, 15));

      expect(component.selectedPreset()).toBe('THIS_YEAR');
      expect(mockDashboardApi.getPulse).toHaveBeenLastCalledWith(
        undefined,
        undefined,
        '2026-01-01',
        '2026-06-15',
      );
    });

    it('should open on a custom month and year from the URL', async () => {
      await setUpRouted('/dashboard?period=CUSTOM&month=3&year=2022', new Date(2026, 5, 15));

      expect(component.selectedPreset()).toBe('CUSTOM');
      expect(component.selectedMonth()).toBe(3);
      expect(component.selectedYear()).toBe(2022);
      expect(mockDashboardApi.getPulse).toHaveBeenLastCalledWith(3, 2022);
    });

    it('should fall back to Last Month for an unusable URL and tidy it', async () => {
      await setUpRouted('/dashboard?period=NOPE', new Date(2026, 5, 15));

      expect(component.selectedPreset()).toBe('LAST_MONTH');
      await vi.waitFor(() => expect(router.url).toBe('/dashboard'));
    });

    it('should write a picked preset to the URL', async () => {
      await setUpRouted('/dashboard', new Date(2026, 5, 15));

      component.selectedPreset.set('THIS_YEAR');
      harness.detectChanges();

      await vi.waitFor(() => expect(router.url).toBe('/dashboard?period=THIS_YEAR'));
    });

    it('should write the month and year for a custom period', async () => {
      await setUpRouted('/dashboard', new Date(2026, 5, 15));

      component.selectedPreset.set('CUSTOM');
      component.selectedMonth.set(3);
      component.selectedYear.set(2022);
      harness.detectChanges();

      await vi.waitFor(() => expect(router.url).toBe('/dashboard?period=CUSTOM&month=3&year=2022'));
    });

    it('should clear the parameter when the default Last Month is picked again', async () => {
      await setUpRouted('/dashboard?period=THIS_YEAR', new Date(2026, 5, 15));

      component.selectedPreset.set('LAST_MONTH');
      harness.detectChanges();

      await vi.waitFor(() => expect(router.url).toBe('/dashboard'));
    });

    it('should follow the URL when it changes, such as the Dashboard nav link', async () => {
      await setUpRouted('/dashboard?period=THIS_YEAR', new Date(2026, 5, 15));
      expect(component.selectedPreset()).toBe('THIS_YEAR');

      await harness.navigateByUrl('/dashboard');
      harness.detectChanges();

      expect(component.selectedPreset()).toBe('LAST_MONTH');
    });
  });

  describe('drill-down links', () => {
    function cards(): PulseCardComponent[] {
      return fixture.debugElement
        .queryAll(By.directive(PulseCardComponent))
        .map((c) => c.componentInstance as PulseCardComponent);
    }

    it('should link Income and Expenses to their transactions for a preset period', () => {
      setUp(new Date(2026, 5, 15));
      fixture.detectChanges();

      component.selectedPreset.set('LAST_MONTH');
      fixture.detectChanges();

      expect(cards()[0].link()).toEqual({
        type: 'INCOME',
        startDate: '2026-05-01',
        endDate: '2026-05-31',
      });
      expect(cards()[1].link()).toEqual({
        type: 'EXPENSE',
        startDate: '2026-05-01',
        endDate: '2026-05-31',
      });
    });

    it('should use the whole picked month for a custom period', () => {
      setUp(new Date(2026, 5, 15));
      fixture.detectChanges();

      component.selectedPreset.set('CUSTOM');
      component.selectedMonth.set(3);
      component.selectedYear.set(2022);
      fixture.detectChanges();

      expect(cards()[1].link()).toEqual({
        type: 'EXPENSE',
        startDate: '2022-03-01',
        endDate: '2022-03-31',
      });
    });

    it("should link each merchant row to that merchant's expenses for the period", () => {
      setUp(new Date(2026, 5, 15));
      fixture.detectChanges();
      component.selectedPreset.set('LAST_MONTH');
      fixture.detectChanges();

      const anchor: HTMLAnchorElement = fixture.nativeElement.querySelector(
        '[data-testid="merchant-row"] a',
      );

      expect(anchor.getAttribute('href')).toBe(
        '/transactions?type=EXPENSE&startDate=2026-05-01&endDate=2026-05-31&merchant=Merchant%207',
      );
      expect(anchor.getAttribute('aria-label')).toBeNull();
      expect(anchor.textContent).toContain('Merchant 7');
      expect(anchor.textContent).toContain(', view transactions');
    });
  });

  describe('ytd year follows the period', () => {
    function lastYtdYear(): number {
      const calls = mockDashboardApi.getYtdSummary.mock.calls;
      return calls[calls.length - 1][0] as number;
    }

    it('should ask for last year when the LAST_YEAR preset is selected', () => {
      setUp(new Date(2026, 5, 15));
      fixture.detectChanges();

      component.selectedPreset.set('LAST_YEAR');
      fixture.detectChanges();

      expect(lastYtdYear()).toBe(2025);
    });

    it('should label the ytd card with last year even when the api returns no data', () => {
      setUp(new Date(2026, 5, 15));
      fixture.detectChanges();

      component.selectedPreset.set('LAST_YEAR');
      fixture.detectChanges();

      const ytdSummary = fixture.debugElement.query(By.directive(YtdSummaryComponent))
        .componentInstance as YtdSummaryComponent;
      expect(ytdSummary.year()).toBe(2025);
    });

    it('should ask for the current year for THIS_YEAR, THIS_MONTH and LAST_MONTH mid-year', () => {
      setUp(new Date(2026, 5, 15));
      fixture.detectChanges();

      for (const preset of ['THIS_YEAR', 'THIS_MONTH', 'LAST_MONTH'] as const) {
        component.selectedPreset.set(preset);
        fixture.detectChanges();

        expect(lastYtdYear()).toBe(2026);
      }
    });

    it('should ask for the previous year when LAST_MONTH is December of that year', () => {
      setUp(new Date(2026, 0, 10));
      fixture.detectChanges();

      component.selectedPreset.set('LAST_MONTH');
      fixture.detectChanges();

      expect(lastYtdYear()).toBe(2025);
    });

    it('should use the picked year for a custom month', () => {
      setUp(new Date(2026, 5, 15));
      fixture.detectChanges();

      component.selectedPreset.set('CUSTOM');
      component.selectedMonth.set(3);
      component.selectedYear.set(2024);
      fixture.detectChanges();

      expect(lastYtdYear()).toBe(2024);
    });
  });

  describe('concurrent loads', () => {
    it('should keep the latest period results when an older request finishes last', () => {
      setUp(new Date(2026, 5, 15));
      const slowPulse = new Subject<DashboardPulse>();
      mockDashboardApi.getPulse.mockReturnValueOnce(slowPulse);
      fixture.detectChanges();

      mockDashboardApi.getPulse.mockReturnValue(of({ ...mockPulse, currentIncome: 777 }));
      component.selectedPreset.set('THIS_YEAR');
      fixture.detectChanges();
      slowPulse.next({ ...mockPulse, currentIncome: 111 });
      slowPulse.complete();
      fixture.detectChanges();

      expect(component.pulse()?.currentIncome).toBe(777);
    });

    it('should clear the loading flag once the latest load completes', () => {
      setUp(new Date(2026, 5, 15));
      const slowPulse = new Subject<DashboardPulse>();
      mockDashboardApi.getPulse.mockReturnValueOnce(slowPulse);
      fixture.detectChanges();

      mockDashboardApi.getPulse.mockReturnValue(of(mockPulse));
      component.selectedPreset.set('THIS_YEAR');
      fixture.detectChanges();

      expect(component.loading()).toBe(false);
    });
  });

  describe('periodSubtitle per preset (PF-864)', () => {
    beforeEach(() => {
      setUp(new Date(2026, 9, 17, 12, 0));
      fixture.detectChanges();
    });

    const subtitleOnPage = (): string | undefined =>
      fixture.nativeElement.querySelector('[data-testid="period-subtitle"]')?.textContent?.trim();

    it('should read THIS_MONTH against the same days of the month before it', () => {
      component.selectedPreset.set('THIS_MONTH');
      fixture.detectChanges();

      const expected = 'Oct 1 to Oct 17, 2026 compared with Sep 1 to Sep 17, 2026';
      expect(component.periodSubtitle()).toBe(expected);
      expect(subtitleOnPage()).toBe(expected);
    });

    it('should read LAST_MONTH as the month name against the whole month before it', () => {
      component.selectedPreset.set('LAST_MONTH');
      fixture.detectChanges();

      const expected = 'September 2026 compared with August 2026';
      expect(component.periodSubtitle()).toBe(expected);
      expect(subtitleOnPage()).toBe(expected);
    });

    it('should read THIS_YEAR against the same dates last year', () => {
      component.selectedPreset.set('THIS_YEAR');
      fixture.detectChanges();

      const expected = 'Jan 1 to Oct 17, 2026 compared with Jan 1 to Oct 17, 2025';
      expect(component.periodSubtitle()).toBe(expected);
      expect(subtitleOnPage()).toBe(expected);
    });

    it('should read LAST_YEAR against the whole year before it', () => {
      component.selectedPreset.set('LAST_YEAR');
      fixture.detectChanges();

      const expected = 'Jan 1 to Dec 31, 2025 compared with Jan 1 to Dec 31, 2024';
      expect(component.periodSubtitle()).toBe(expected);
      expect(subtitleOnPage()).toBe(expected);
    });
  });

  describe('periodSubtitle', () => {
    it('should compare a custom month with the previous calendar month', () => {
      setUp(new Date(2026, 9, 13));
      fixture.detectChanges();

      component.selectedPreset.set('CUSTOM');
      component.selectedMonth.set(3);
      component.selectedYear.set(2026);

      expect(component.periodSubtitle()).toBe('March 2026 compared with February 2026');
    });

    it('should wrap a custom January back to the prior December', () => {
      setUp(new Date(2026, 9, 13));
      fixture.detectChanges();

      component.selectedPreset.set('CUSTOM');
      component.selectedMonth.set(1);
      component.selectedYear.set(2026);

      expect(component.periodSubtitle()).toBe('January 2026 compared with December 2025');
    });

    it('should say what a preset range is compared with', () => {
      setUp(new Date(2026, 9, 13));

      fixture.detectChanges();

      expect(component.periodSubtitle()).toContain(' compared with ');
      expect(
        fixture.nativeElement.querySelector('[data-testid="period-subtitle"]').textContent,
      ).toContain(' compared with ');
    });
  });

  describe('review banner', () => {
    it('should not render when there is nothing to review', () => {
      setUp(new Date(2026, 9, 13));

      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('app-review-banner section')).toBeNull();
    });

    it('should pass action items to the banner and render an entry for each', () => {
      setUp(new Date(2026, 9, 13));
      mockDashboardApi.getActionItems.mockReturnValue(
        of([{ type: ActionType.UNCATEGORIZED, count: 7, message: 'x', route: '/transactions' }]),
      );

      fixture.detectChanges();

      const banner = fixture.debugElement.query(By.directive(ReviewBannerComponent))
        .componentInstance as ReviewBannerComponent;
      expect(banner.items().length).toBe(1);
      expect(
        fixture.nativeElement.querySelector('app-review-banner button').textContent.trim(),
      ).toBe('7 uncategorized expenses');
    });
  });

  describe('top merchants', () => {
    it('should show the transaction count with correct singular and plural wording', () => {
      setUp(new Date(2026, 9, 13));
      mockDashboardApi.getMerchantBreakdown.mockReturnValue(
        of([
          {
            representativeMerchantId: 1,
            displayName: 'Solo Cafe',
            total: 4.5,
            transactionCount: 1,
          },
          { representativeMerchantId: 2, displayName: 'Busy Mart', total: 90, transactionCount: 6 },
        ]),
      );

      fixture.detectChanges();

      const rows: HTMLElement[] = Array.from(
        fixture.nativeElement.querySelectorAll('[data-testid="merchant-row"]'),
      );
      expect(rows[0].textContent).toContain('Busy Mart');
      expect(rows[0].textContent).toContain('6 transactions');
      expect(rows[1].textContent).toContain('Solo Cafe');
      expect(rows[1].textContent).toContain('1 transaction');
      expect(rows[1].textContent).not.toContain('1 transactions');
    });
  });

  describe('empty period', () => {
    it('should show empty states and no banner when the period has no data', () => {
      setUp(new Date(2026, 9, 13));
      mockDashboardApi.getPulse.mockReturnValue(
        of({
          currentIncome: 0,
          previousIncome: 0,
          currentExpense: 0,
          previousExpense: 0,
          currentSavingsRate: 0,
          previousSavingsRate: 0,
        }),
      );
      mockDashboardApi.getMerchantBreakdown.mockReturnValue(of([]));

      fixture.detectChanges();

      expect(
        fixture.nativeElement.querySelector('[data-testid="merchants-empty"]').textContent,
      ).toContain('No spending recorded for this period.');
      expect(fixture.nativeElement.querySelector('app-review-banner section')).toBeNull();
      expect(fixture.nativeElement.textContent).not.toContain('NaN');
    });
  });

  describe('loading state', () => {
    it('should show skeleton placeholders, not a spinner, while loading', () => {
      setUp(new Date(2026, 9, 13));
      fixture.detectChanges();

      component.loading.set(true);
      fixture.detectChanges();

      expect(
        fixture.nativeElement.querySelector('[data-testid="dashboard-skeleton"]'),
      ).not.toBeNull();
      expect(fixture.nativeElement.querySelector('p-progressspinner')).toBeNull();
      const skeleton = fixture.nativeElement.querySelector('[data-testid="dashboard-skeleton"]');
      expect(skeleton.getAttribute('role')).toBe('status');
      expect(skeleton.textContent).toContain('Loading dashboard');
    });
  });
  describe('card headings', () => {
    it('should title the merchants card with a heading', () => {
      setUp(new Date(2026, 5, 15));

      fixture.detectChanges();

      const headings: string[] = Array.from<HTMLElement>(
        fixture.nativeElement.querySelectorAll('h2'),
      ).map((h: HTMLElement): string => h.textContent?.trim() ?? '');
      expect(headings).toContain('Top merchants');
    });
  });
});
