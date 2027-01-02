import { vi, Mocked } from 'vitest';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { Account, AccountType } from '@models/account.model';
import { AccountApiService } from '@features/accounts/services/account-api.service';
import { NetWorthBreakdown, NetWorthGroup } from '../../models/reports.model';
import { ReportApiService } from '../../services/report-api.service';
import { NetWorthState } from '../../utils/net-worth-state';
import { NetWorthViewComponent, NetWorthParamsChange } from './net-worth-view.component';
import { ToastService } from '@core/services/toast.service';

const group = (over: Partial<NetWorthGroup>): NetWorthGroup => ({
  key: 'SAVINGS',
  label: 'Savings',
  kind: 'ASSET',
  typeCode: 'SAVINGS',
  accountCount: 2,
  balance: 42900,
  previousBalance: 40000,
  comparisonBalance: null,
  series: [40000, 42900],
  story: null,
  ...over,
});
const typeGroups = [
  group({}),
  group({
    key: 'CHECKING',
    label: 'Checking',
    typeCode: 'CHECKING',
    balance: 22600,
    previousBalance: 23000,
  }),
  group({
    key: 'CREDIT_CARD',
    label: 'Credit cards',
    kind: 'DEBT',
    typeCode: 'CREDIT_CARD',
    balance: -43470,
    previousBalance: -47820,
  }),
];
const accountGroups = [
  group({
    key: '9',
    label: 'Ally High Yield',
    accountCount: 1,
    balance: 30000,
    previousBalance: 27990,
    story: {
      openingBalance: 27990,
      closingBalance: 30000,
      deposits: 9200,
      withdrawals: 7800,
      interestAndAdjustments: 610,
    },
  }),
  group({
    key: '10',
    label: 'Emergency fund',
    accountCount: 1,
    balance: 12900,
    previousBalance: 12000,
  }),
];
const breakdown = (groups: NetWorthGroup[]): NetWorthBreakdown => ({
  points: [
    { date: '2026-09-30', assets: 170000, debts: 45000, netWorth: 125000, partial: false },
    { date: '2026-10-31', assets: 171900, debts: 43470, netWorth: 128430, partial: true },
  ],
  opening: { date: '2025-09-30', assets: 159000, debts: 45000, netWorth: 114000, partial: false },
  asOf: '2026-10-31',
  summary: {
    netWorth: 128430,
    assets: 171900,
    debts: 43470,
    liquidCash: 22600,
    averageMonthlySpending: 5512,
    monthsCovered: 4.1,
  },
  moved: { change: 14430, saved: 9860, other: 4570 },
  comparison: null,
  groups,
});
const accounts = [
  { id: 9, name: 'Ally High Yield' },
  { id: 10, name: 'Emergency fund' },
] as Account[];
const types = [
  { code: 'SAVINGS', label: 'Savings' },
  { code: 'CHECKING', label: 'Checking' },
] as AccountType[];

describe('NetWorthViewComponent (PF-887)', () => {
  let fixture: ComponentFixture<NetWorthViewComponent>;
  let component: NetWorthViewComponent;
  let api: Mocked<Pick<ReportApiService, 'getNetWorthBreakdown'>>;
  let router: Mocked<Pick<Router, 'navigate'>>;
  let toast: Mocked<Pick<ToastService, 'error'>>;
  let emitted: NetWorthParamsChange[];

  const lastRequest = (): NetWorthState => api.getNetWorthBreakdown.mock.calls.at(-1)![0];
  const text = (): string => (fixture.nativeElement.textContent ?? '').replace(/\s+/g, ' ');

  async function create(params: Record<string, string> = {}): Promise<void> {
    fixture = TestBed.createComponent(NetWorthViewComponent);
    component = fixture.componentInstance;
    emitted = [];
    component.paramsChange.subscribe((c: NetWorthParamsChange) => emitted.push(c));
    fixture.componentRef.setInput('params', params);
    fixture.componentRef.setInput('accounts', accounts);
    fixture.detectChanges();
    await settle();
  }
  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 9, 25, 12));
    toast = { error: vi.fn() };
    api = {
      getNetWorthBreakdown: vi
        .fn()
        .mockImplementation((s: NetWorthState) =>
          of(breakdown(s.typeCode !== null || s.accountId !== null ? accountGroups : typeGroups)),
        ),
    };
    router = { navigate: vi.fn().mockResolvedValue(true) };
    await TestBed.configureTestingModule({
      imports: [NetWorthViewComponent, NoopAnimationsModule],
      providers: [
        { provide: ReportApiService, useValue: api },
        { provide: Router, useValue: router },
        { provide: ToastService, useValue: toast },
        {
          provide: AccountApiService,
          useValue: { getAccountTypes: vi.fn().mockReturnValue(of(types)) },
        },
      ],
    }).compileComponents();
  });

  afterEach(() => vi.useRealTimers());

  it('should load the breakdown for the default state', async () => {
    await create();

    expect(api.getNetWorthBreakdown).toHaveBeenCalledTimes(1);
    expect(lastRequest().measure).toBe('NET_WORTH');
    expect(lastRequest().compare).toBe('NONE');
    expect(text()).toContain('$128,430');
    expect(text()).toContain('Savings');
  });

  it('should hydrate from nw parameters and write every change back', async () => {
    await create({
      nwStart: '2026-01-01',
      nwEnd: '2026-06-30',
      nwRange: 'Custom',
      nwCompare: 'YEAR_AGO',
    });

    component['onState']({ measure: 'DEBTS' });
    await settle();

    expect(lastRequest()).toMatchObject({
      startDate: '2026-01-01',
      compare: 'YEAR_AGO',
      measure: 'DEBTS',
    });
    expect(emitted.at(-1)!.params).toMatchObject({
      nwMeasure: 'DEBTS',
      nwCompare: 'YEAR_AGO',
      nwStart: '2026-01-01',
    });
  });

  it('should fall back with a note for an invalid URL', async () => {
    await create({ nwMeasure: 'NOPE' });

    expect(component['state']().measure).toBe('NET_WORTH');
    expect(text()).toContain("couldn't be used");
  });

  it('should drill from a type to its accounts and step back', async () => {
    await create();

    component['onOpenGroup'](typeGroups[0]);
    await settle();

    expect(lastRequest().typeCode).toBe('SAVINGS');
    expect(text()).toContain('Ally High Yield');
    expect(emitted.at(-1)!.push).toBe(true);

    component['stepBack']();
    await settle();

    expect(lastRequest().typeCode).toBeNull();
    expect(text()).toContain('Credit cards');
  });

  it("should open an account's story", async () => {
    await create();
    component['onOpenGroup'](typeGroups[0]);
    await settle();

    component['onOpenGroup'](accountGroups[0]);
    await settle();

    expect(component['state']().accountId).toBe(9);
    expect(text()).toContain('Deposits +$9,200');
    expect(text()).toContain('Interest and adjustments +$610');
  });

  it('should drop a drilled account that the account filter excludes', async () => {
    await create({ nwAccounts: '9,10', nwAccount: '9' });
    expect(component['state']().accountId).toBe(9);

    component['onState']({ accountIds: [10], accountId: null });
    await settle();

    expect(component['state']().accountId).toBeNull();
    expect(lastRequest().accountIds).toEqual([10]);
  });

  it("should request a month's accounts when a month is picked", async () => {
    await create();

    component['onMonth']('2026-09');
    await settle();

    expect(lastRequest().month).toBe('2026-09');
    expect(emitted.at(-1)!.params['nwMonth']).toBe('2026-09');
  });

  it('should send the comparison and show its label', async () => {
    api.getNetWorthBreakdown.mockReturnValue(
      of({
        ...breakdown(typeGroups),
        comparison: {
          label: 'a year ago',
          start: '2025-10-01',
          end: '2025-10-31',
          netWorth: 114310,
          assets: 159000,
          debts: 47820,
        },
      }),
    );
    await create();

    component['onState']({ compare: 'YEAR_AGO' });
    await settle();

    expect(lastRequest().compare).toBe('YEAR_AGO');
    expect(text()).toContain('vs a year ago');
  });

  it('should drop a slower response from an earlier state', async () => {
    await create();
    const slow = new Subject<NetWorthBreakdown>();
    const fast = new Subject<NetWorthBreakdown>();
    api.getNetWorthBreakdown.mockReturnValueOnce(slow).mockReturnValueOnce(fast);

    component['onState']({ measure: 'ASSETS' });
    component['onState']({ measure: 'DEBTS' });
    fast.next({
      ...breakdown(typeGroups),
      summary: { ...breakdown(typeGroups).summary, netWorth: 1 },
    });
    slow.next({
      ...breakdown(typeGroups),
      summary: { ...breakdown(typeGroups).summary, netWorth: 2 },
    });
    await settle();

    expect(component['breakdown']()?.summary.netWorth).toBe(1);
  });

  it('should show the error page and clear stale data when loading fails', async () => {
    await create();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    api.getNetWorthBreakdown.mockReturnValue(throwError(() => new Error('down')));

    component['onState']({ compare: 'YEAR_AGO' });
    await settle();

    expect(fixture.nativeElement.querySelector('app-page-error-state')).toBeTruthy();
    expect(component['breakdown']()).toBeNull();
  });

  it('should show the empty state when there are no accounts', async () => {
    api.getNetWorthBreakdown.mockReturnValue(of({ ...breakdown([]), points: [] }));

    await create();

    expect(text()).toContain('No accounts yet');
  });

  it('should open the explorer filtered to an account, and Accounts at that account', async () => {
    await create();
    component['onOpenGroup'](typeGroups[0]);
    await settle();
    component['onOpenGroup'](accountGroups[0]);
    await settle();

    component['onExplorer']({ accountIds: '9', measure: 'SPENDING' });
    component['onAccounts'](9);

    expect(router.navigate).toHaveBeenNthCalledWith(1, ['/reports'], {
      queryParams: { accountIds: '9', measure: 'SPENDING' },
    });
    expect(router.navigate).toHaveBeenNthCalledWith(2, ['/accounts'], {
      queryParams: { accountId: 9 },
    });
  });

  it('should follow the URL when it changes underneath, and ignore what it wrote itself', async () => {
    await create();
    api.getNetWorthBreakdown.mockClear();

    fixture.componentRef.setInput('params', emitted.at(-1)?.params ?? {});
    await settle();
    fixture.componentRef.setInput('params', {
      nwMeasure: 'ASSETS',
      nwStart: '2026-01-01',
      nwEnd: '2026-06-30',
    });
    await settle();

    expect(api.getNetWorthBreakdown).toHaveBeenCalledTimes(1);
    expect(lastRequest().measure).toBe('ASSETS');
  });

  describe('PF-972 leftovers', () => {
    it('should replace the cards and moved panel with a scope note when an account is picked', async () => {
      await create({ nwType: 'SAVINGS', nwAccount: '9' });

      const el: HTMLElement = fixture.nativeElement;
      expect(el.querySelector('[data-testid="card-net-worth-value"]')).toBeNull();
      expect(el.querySelector('[data-testid="moved-row"]')).toBeNull();
      expect(el.querySelector('[data-testid="scope-note"]')?.textContent).toContain('Savings');
      expect(el.querySelector('[data-testid="scope-note"]')?.textContent).toContain(
        'Ally High Yield',
      );
    });

    it('should keep the cards when no account is picked', async () => {
      await create();

      expect(
        fixture.nativeElement.querySelector('[data-testid="card-net-worth-value"]'),
      ).not.toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="scope-note"]')).toBeNull();
    });

    it('should say an unknown account type was ignored and show all types', async () => {
      await create({ nwType: 'BOGUS' });

      expect(text()).toContain("isn't a known account type");
      expect(lastRequest().typeCode).toBeNull();
      expect(emitted.at(-1)!.params['nwType']).toBeUndefined();
    });

    it('should say an unknown account was ignored', async () => {
      await create({ nwAccount: '999' });

      expect(text()).toContain("isn't one of your accounts");
      expect(lastRequest().accountId).toBeNull();
      expect(emitted.at(-1)!.params['nwAccount']).toBeUndefined();
    });

    it('should announce the first load', async () => {
      await create();

      const live: HTMLElement = fixture.nativeElement.querySelector('[data-testid="announcement"]');
      expect(live.textContent).toContain('Net worth loaded');
    });

    it('should announce a drill that happens before the first load finishes', async () => {
      await create({ nwType: 'SAVINGS' });

      const live: HTMLElement = fixture.nativeElement.querySelector('[data-testid="announcement"]');
      expect(live.textContent).toContain('Showing Savings');
    });

    it('should show the heading when it takes focus', async () => {
      await create();
      const heading = fixture.nativeElement.querySelector('h2') as HTMLElement;

      heading.focus();

      expect(heading.getBoundingClientRect().width).toBeGreaterThan(10);
    });

    it('should hide liquid cash as n/a when no shown account is liquid', async () => {
      api.getNetWorthBreakdown.mockImplementation(() => of(breakdown([typeGroups[2]])));
      await create();

      expect(
        fixture.nativeElement.querySelector('[data-testid="card-liquid-value"]').textContent.trim(),
      ).toBe('n/a');
    });

    it('should drop an unknown account when the accounts arrive after the page loads', async () => {
      await create();
      fixture.componentRef.setInput('accounts', []);
      await settle();
      fixture.componentRef.setInput('params', { nwAccount: '999' });
      await settle();
      expect(component['state']().accountId).toBe(999);

      fixture.componentRef.setInput('accounts', accounts);
      await settle();

      expect(component['state']().accountId).toBeNull();
      expect(text()).toContain("isn't one of your accounts");
    });
  });

  it('should label the cards and the moved panel for the chosen month', async () => {
    await create({
      nwStart: '2026-01-01',
      nwEnd: '2026-10-31',
      nwRange: 'Custom',
      nwMonth: '2026-09',
    });

    expect(text()).toContain('As of Sep 2026');
    expect(text()).toContain('whole range, not just Sep 2026');
  });

  it('should show no as-of label while the latest month is shown', async () => {
    await create();

    expect(text()).not.toContain('As of');
  });

  it('should never ask the server for an account type it does not know, even when types arrive late', async () => {
    const lateTypes = new Subject<AccountType[]>();
    (TestBed.inject(AccountApiService).getAccountTypes as ReturnType<typeof vi.fn>).mockReturnValue(
      lateTypes,
    );
    await create({ nwType: 'BOGUS' });

    lateTypes.next(types);
    await settle();

    expect(api.getNetWorthBreakdown.mock.calls.every(([s]) => s.typeCode !== 'BOGUS')).toBe(true);
    expect(api.getNetWorthBreakdown).toHaveBeenCalled();
  });

  it('should keep the data and offer a retry when a refresh of the same view fails (PF-1068)', async () => {
    await create();
    api.getNetWorthBreakdown.mockClear();
    api.getNetWorthBreakdown.mockReturnValueOnce(throwError(() => new Error('down')));
    component['onState']({});
    await settle();

    expect(component['breakdown']()).not.toBeNull();
    expect(fixture.nativeElement.querySelector('app-page-error-state')).toBeNull();
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(
      "Couldn't refresh",
      'Showing what was loaded before.',
      expect.objectContaining({ label: 'Retry' }),
    );

    toast.error.mock.calls[0][2]!.run();
    await settle();

    expect(api.getNetWorthBreakdown).toHaveBeenCalledTimes(2);
  });
});
