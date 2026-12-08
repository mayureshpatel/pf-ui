import { Mock, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TransactionFilter, TransactionType } from '@models/transaction.model';
import { Popover } from 'primeng/popover';
import { presetRange } from '../../utils/transaction-period';
import { TransactionFilterBarComponent } from './transaction-filter-bar.component';

describe('TransactionFilterBarComponent', () => {
  let fixture: ComponentFixture<TransactionFilterBarComponent>;
  let emitted: Mock<(filter: TransactionFilter) => void>;

  function render(filter: TransactionFilter, resultCount: number | null = 47): void {
    fixture.componentRef.setInput('filter', filter);
    fixture.componentRef.setInput('accounts', [{ id: 3, name: 'Checking' }]);
    fixture.componentRef.setInput('tags', [{ id: 7, name: 'weekly' }]);
    fixture.componentRef.setInput('groupedCategories', []);
    fixture.componentRef.setInput('merchantNames', ['Shell']);
    fixture.componentRef.setInput('resultCount', resultCount);
    fixture.detectChanges();
  }

  const q = <T extends HTMLElement>(selector: string): T =>
    fixture.nativeElement.querySelector(selector) as T;

  beforeEach(async () => {
    vi.useFakeTimers();
    await TestBed.configureTestingModule({
      imports: [TransactionFilterBarComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(TransactionFilterBarComponent);
    emitted = vi.fn<(filter: TransactionFilter) => void>();
    fixture.componentInstance.filterChange.subscribe(emitted);
  });

  afterEach(() => vi.useRealTimers());

  it('should offer the hand-entered types as type filters, in sentence case', () => {
    const options = fixture.componentInstance.typeOptions;

    expect(options).toContainEqual({ label: 'Contribution', value: TransactionType.CONTRIBUTION });
    expect(options).toContainEqual({
      label: 'Employer contribution',
      value: TransactionType.EMPLOYER_CONTRIBUTION,
    });
    expect(options).toContainEqual({ label: 'Earnings', value: TransactionType.EARNINGS });
    expect(options).toContainEqual({ label: 'Income', value: TransactionType.INCOME });
  });

  it('should offer Refund as a type filter', () => {
    expect(fixture.componentInstance.typeOptions).toContainEqual({
      label: 'Refund',
      value: TransactionType.REFUND,
    });
  });

  it('should show the result count in plain words', () => {
    render({}, 47);

    expect(q('[data-testid="result-line"]').textContent?.trim()).toBe('47 transactions match');
  });

  it('should use the singular for one match and show nothing while the count is unknown', () => {
    render({}, 1);
    expect(q('[data-testid="result-line"]').textContent?.trim()).toBe('1 transaction matches');

    render({}, null);
    expect(q('[data-testid="result-line"]')).toBeNull();
  });

  it('should render one removable chip per applied filter and remove it on click', () => {
    render({ accountId: 3, categoryName: 'Groceries', description: 'shell' });
    const chips = fixture.nativeElement.querySelectorAll('[data-testid="filter-chip"]');

    expect(Array.from<HTMLElement>(chips).map((c) => c.textContent?.trim())).toEqual([
      'Checking',
      'Groceries',
    ]);

    (chips[0].querySelector('button') as HTMLButtonElement).click();

    expect(emitted).toHaveBeenCalledWith(
      expect.objectContaining({
        accountId: undefined,
        categoryName: 'Groceries',
        description: 'shell',
      }),
    );
  });

  it('should keep Clear all a 44px touch target on phone', () => {
    render({ accountId: 3 });

    expect(q<HTMLButtonElement>('[data-testid="clear-all"]').className).toContain(
      'max-lg:min-h-11',
    );
  });

  it('should clear every filter but keep the period when Clear all is used', () => {
    const start = new Date(2026, 9, 1);
    const end = new Date(2026, 9, 31);
    render({ accountId: 3, description: 'shell', startDate: start, endDate: end });

    q<HTMLButtonElement>('[data-testid="clear-all"]').click();

    expect(emitted).toHaveBeenCalledWith({ startDate: start, endDate: end });
  });

  it('should debounce search and send the text exactly as typed', () => {
    render({});
    const input = q<HTMLInputElement>('input[type="search"]');

    input.value = '50% off & co';
    input.dispatchEvent(new Event('input'));
    vi.advanceTimersByTime(299);

    expect(emitted).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);

    expect(emitted).toHaveBeenCalledWith({ description: '50% off & co' });
  });

  it('should clear the description when the search box is emptied', () => {
    render({ description: 'shell' });
    const input = q<HTMLInputElement>('input[type="search"]');

    input.value = '';
    input.dispatchEvent(new Event('input'));
    vi.advanceTimersByTime(300);

    expect(emitted).toHaveBeenCalledWith({ description: undefined });
  });

  it('should show the Filters button with the number of applied filters', () => {
    render({ accountId: 3, tagId: 7, minAmount: 20 });

    expect(q('[data-testid="filters-button"]').textContent).toContain('3');
  });

  it('should pick a preset from the period buttons, and show Custom range for an odd range', () => {
    render({ startDate: new Date(2026, 5, 1), endDate: new Date(2026, 5, 9) });

    expect(fixture.nativeElement.querySelectorAll('p-datepicker').length).toBe(2);
  });

  it('should clear both dates, keeping other filters, when All time is chosen', () => {
    render({ accountId: 3, startDate: new Date(2026, 9, 1), endDate: new Date(2026, 9, 31) });

    fixture.componentInstance.onPresetChange('ALL_TIME');

    expect(emitted).toHaveBeenCalledWith({
      accountId: 3,
      startDate: undefined,
      endDate: undefined,
    });
  });

  it('should format a large result count with thousands separators', () => {
    render({}, 3211);

    expect(q('[data-testid="result-line"]').textContent?.trim()).toBe('3,211 transactions match');
  });

  it('should show the custom date pickers after choosing Custom range from This month', () => {
    const range = presetRange('THIS_MONTH', new Date());
    render({ startDate: range.startDate, endDate: range.endDate });
    expect(fixture.nativeElement.querySelectorAll('p-datepicker').length).toBe(0);

    fixture.componentInstance.onPresetChange('CUSTOM');
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('p-datepicker').length).toBe(2);
  });

  it('should move focus to the search box when Clear all removes itself', () => {
    render({ accountId: 3 });
    const search = fixture.nativeElement.querySelector('input[type="search"]') as HTMLInputElement;
    fixture.nativeElement.append(search);
    document.body.append(fixture.nativeElement);

    (fixture.nativeElement.querySelector('[data-testid="clear-all"]') as HTMLButtonElement).click();

    expect(document.activeElement).toBe(search);
  });

  it('should show a removable Search chip and clear only the search text', () => {
    render({ description: 'shell', accountId: 3 });
    const chip = fixture.nativeElement.querySelector('[data-testid="search-chip"]') as HTMLElement;

    expect(chip.textContent).toContain('Search: shell');

    (chip.querySelector('button') as HTMLButtonElement).click();

    expect(emitted).toHaveBeenCalledWith(
      expect.objectContaining({ description: undefined, accountId: 3 }),
    );
  });

  it('should apply a popover change straight away without closing the popover', () => {
    render({});

    fixture.componentInstance.onDraftChange('accountId', 3);
    fixture.componentInstance.onDraftChange('merchant', null);

    const sent = emitted.mock.calls.at(-1)![0];
    expect(emitted.mock.calls.at(-2)![0].accountId).toBe(3);
    expect(sent.accountId).toBe(3);
    expect(sent.merchant).toBeUndefined();
  });

  it('should drop cleared (null) amounts instead of sending them as filters', () => {
    render({});
    const popover = { hide: vi.fn() } as unknown as Popover;

    fixture.componentInstance.onApplyPopover(popover, {
      accountId: 3,
      minAmount: null as unknown as undefined,
    });

    const sent = emitted.mock.calls.at(-1)![0];
    expect(sent.accountId).toBe(3);
    expect(sent.minAmount).toBeUndefined();
    expect(sent.minAmount).not.toBeNull();
  });
});
