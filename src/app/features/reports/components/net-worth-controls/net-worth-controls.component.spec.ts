import { vi } from 'vitest';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Account, AccountType } from '@models/account.model';
import { defaultNetWorthState, NetWorthState } from '../../utils/net-worth-state';
import { NetWorthControlsComponent } from './net-worth-controls.component';

const accounts = [
  { id: 3, name: 'Ally High Yield' },
  { id: 4, name: 'Everyday checking' },
  { id: 5, name: 'Visa' },
] as Account[];
const types = [
  { code: 'SAVINGS', label: 'Savings' },
  { code: 'CHECKING', label: 'Checking' },
] as AccountType[];

describe('NetWorthControlsComponent (PF-887)', () => {
  let fixture: ComponentFixture<NetWorthControlsComponent>;
  let component: NetWorthControlsComponent;
  let emitted: Partial<NetWorthState>[];

  function render(over: Partial<NetWorthState> = {}): void {
    fixture.componentRef.setInput('state', {
      ...defaultNetWorthState(new Date(2026, 9, 25)),
      ...over,
    });
    fixture.componentRef.setInput('accounts', accounts);
    fixture.componentRef.setInput('types', types);
    fixture.detectChanges();
  }
  const all = <T extends HTMLElement>(s: string): T[] =>
    Array.from(fixture.nativeElement.querySelectorAll(s));
  const text = (): string => (fixture.nativeElement.textContent ?? '').replace(/\s+/g, ' ');
  const button = (name: string): HTMLButtonElement | undefined =>
    all<HTMLButtonElement>('button').find(
      (b) => (b.textContent ?? '').trim() === name || b.getAttribute('aria-label') === name,
    );

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 9, 25, 12));
    TestBed.configureTestingModule({ imports: [NetWorthControlsComponent, NoopAnimationsModule] });
    fixture = TestBed.createComponent(NetWorthControlsComponent);
    component = fixture.componentInstance;
    emitted = [];
    component.stateChange.subscribe((c: Partial<NetWorthState>) => emitted.push(c));
  });

  afterEach(() => vi.useRealTimers());

  it('should list the three measures with the current one pressed', () => {
    render({ measure: 'ASSETS' });

    expect(all('[aria-label="Chart shows"] button').map((b) => b.textContent?.trim())).toEqual([
      'Net worth',
      'Assets',
      'Debts',
    ]);
    expect(button('Assets')?.getAttribute('aria-pressed')).toBe('true');
    expect(button('Net worth')?.getAttribute('aria-pressed')).toBe('false');
  });

  it('should emit only the measure when one is chosen', () => {
    render();

    button('Debts')?.click();

    expect(emitted).toEqual([{ measure: 'DEBTS' }]);
  });

  it('should offer the range presets, a custom range and the comparisons', () => {
    render();

    expect(component['rangeOptions'].map((o) => o.label)).toEqual([
      'This month',
      'Last month',
      'This quarter',
      'This year',
      'Last 12 months',
      'All time',
      'Custom range',
    ]);
    expect(component['compareOptions'].map((o) => o.label)).toEqual([
      'No comparison',
      'A year ago',
      'Previous period',
    ]);
  });

  it('should emit the dates, the label and a cleared month when a range preset is chosen', () => {
    render({ month: '2026-03' });

    component['onRange']('this-year');

    expect(emitted).toEqual([
      { startDate: '2026-01-01', endDate: '2026-12-31', rangeLabel: 'This year', month: null },
    ]);
  });

  it('should emit only the comparison when it changes', () => {
    render();

    component['onCompare']('YEAR_AGO');

    expect(emitted).toEqual([{ compare: 'YEAR_AGO' }]);
  });

  it('should explain that Category, Merchant and Tag do not apply, with no dead chips', () => {
    render();

    for (const name of ['Category', 'Merchant', 'Tag']) expect(button(name)).toBeUndefined();
    expect(fixture.nativeElement.querySelector('#net-worth-filter-reason').textContent).toContain(
      "don't apply to balances",
    );
  });

  it('should refuse a custom range that ends before it starts, and say why', () => {
    render({ startDate: '2026-01-01', endDate: '2026-06-30' });
    component['onRange']('custom');
    component['draftStart'].set('2026-08-01');
    component['draftEnd'].set('2026-07-01');
    fixture.detectChanges();

    component['applyCustom']();
    fixture.detectChanges();

    expect(emitted).toEqual([]);
    expect(fixture.nativeElement.querySelector('[data-testid="date-error"]').textContent).toContain(
      'end date must be on or after',
    );
  });

  it('should add an account filter chip and remove it again', () => {
    render({ accountIds: [3] });

    component['onAddAccount'](4);
    button('Remove Ally High Yield')?.click();

    expect(text()).toContain('Ally High Yield');
    expect(emitted).toEqual([{ accountIds: [3, 4] }, { accountIds: [], accountId: null }]);
  });

  it('should clear the drilled account when its filter chip is removed', () => {
    render({ accountIds: [3, 4], accountId: 3 });

    button('Remove Ally High Yield')?.click();

    expect(emitted).toEqual([{ accountIds: [4], accountId: null }]);
  });

  it('should show the drilled account type as a removable chip', () => {
    render({ typeCode: 'SAVINGS', accountId: 3 });

    expect(text()).toContain('Account type: Savings');
    button('Remove Account type: Savings')?.click();

    expect(emitted).toEqual([{ typeCode: null, accountId: null }]);
  });

  it('should tie Apply to the date error while the range is invalid', () => {
    render({ startDate: '2026-01-01', endDate: '2026-03-31', rangeLabel: 'Custom' });
    const end = fixture.nativeElement.querySelector('#net-worth-to') as HTMLInputElement;
    end.value = '2025-12-31';
    end.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const apply: HTMLButtonElement = button('Apply')!;
    expect(apply.getAttribute('aria-describedby')).toBe('net-worth-date-error');
    expect(apply.getAttribute('aria-disabled')).toBe('true');
  });

  it('should leave Apply undescribed when the range is valid', () => {
    render({ startDate: '2026-01-01', endDate: '2026-03-31', rangeLabel: 'Custom' });

    expect(button('Apply')!.getAttribute('aria-describedby')).toBeNull();
  });

  it('should keep a removable chip no taller than its text on a phone', () => {
    render({ accountIds: [3] });

    const remove: HTMLButtonElement = button('Remove Ally High Yield')!;
    expect(remove.classList).toContain('max-md:size-11');
    expect(remove.classList).toContain('max-md:-my-2');
  });
});
