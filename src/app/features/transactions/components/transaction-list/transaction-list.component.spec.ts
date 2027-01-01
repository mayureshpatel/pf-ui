import { vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { RuleCoverage, Transaction, TransactionType } from '@models/transaction.model';
import { GridHighlights } from '../../utils/grid-highlights';
import { TransactionListComponent } from './transaction-list.component';

function txn(partial: Partial<Transaction> & { id: number }): Transaction {
  return {
    date: '2026-10-17T00:00:00Z',
    type: TransactionType.EXPENSE,
    amount: 10,
    description: 'DESC',
    account: { id: 1, name: 'Checking' },
    category: { id: 5, name: 'Groceries', color: '#22c55e' },
    merchant: { id: 2, name: 'Whole Foods' },
    tags: [],
    ...partial,
  } as unknown as Transaction;
}

describe('TransactionListComponent', () => {
  let fixture: ComponentFixture<TransactionListComponent>;
  let component: TransactionListComponent;

  function render(
    transactions: Transaction[],
    overrides: Partial<{
      sort: string;
      selectedIds: number[];
      loading: boolean;
      page: number;
      pageCount: number;
      compact: boolean;
      highlights: GridHighlights;
      coverage: Record<number, RuleCoverage>;
    }> = {},
  ): void {
    fixture.componentRef.setInput('transactions', transactions);
    fixture.componentRef.setInput('sort', overrides.sort ?? 'date,desc');
    fixture.componentRef.setInput('page', overrides.page ?? 0);
    fixture.componentRef.setInput('pageCount', overrides.pageCount ?? 1);
    fixture.componentRef.setInput('selectedIds', overrides.selectedIds ?? []);
    fixture.componentRef.setInput('loading', overrides.loading ?? false);
    fixture.componentRef.setInput('compact', overrides.compact ?? false);
    if (overrides.highlights) {
      fixture.componentRef.setInput('highlights', overrides.highlights);
    }
    if (overrides.coverage) {
      fixture.componentRef.setInput(
        'coverage',
        new Map(Object.entries(overrides.coverage).map(([id, c]) => [Number(id), c])),
      );
    }
    fixture.detectChanges();
  }

  const all = <T extends HTMLElement>(selector: string): T[] =>
    Array.from(fixture.nativeElement.querySelectorAll(selector));

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TransactionListComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(TransactionListComponent);
    component = fixture.componentInstance;
  });

  it('should group rows under day headings with a daily net total when sorted by date', () => {
    render([
      txn({ id: 1, date: '2026-10-17', amount: 20 }),
      txn({ id: 2, date: '2026-10-15', type: TransactionType.INCOME, amount: 3200 }),
    ]);

    const headings = all('[data-testid="day-heading"]').map((h) =>
      h.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(headings.length).toBe(2);
    expect(headings[0]).toContain('-$20.00');
    expect(headings[1]).toContain('+$3,200.00');
  });

  it.each(['light', 'dark'])(
    'should show a dot in the category colour, or a fallback colour, in %s mode (PF-1092)',
    (mode) => {
      document.documentElement.classList.toggle('my-app-dark', mode === 'dark');
      try {
        render([
          txn({ id: 1 }),
          txn({ id: 2, category: { id: 6, name: 'Repairs' } as Transaction['category'] }),
        ]);

        const dots = all('[data-testid="category-dot"]');
        const shown = dots.filter((dot) => dot.offsetWidth > 0);

        expect(dots.map((dot) => getComputedStyle(dot).backgroundColor)).toEqual([
          'rgb(34, 197, 94)',
          'rgb(236, 72, 153)',
          'rgb(34, 197, 94)',
          'rgb(236, 72, 153)',
        ]);
        expect(shown.map((dot) => [dot.offsetWidth, dot.offsetHeight])).toEqual([
          [8, 8],
          [8, 8],
        ]);
      } finally {
        document.documentElement.classList.remove('my-app-dark');
      }
    },
  );

  it('should show a flat list with a note, and a Date column, when sorted by anything else', () => {
    render([txn({ id: 1 }), txn({ id: 2 })], { sort: 'amount,desc' });

    expect(all('[data-testid="day-heading"]').length).toBe(0);
    expect(fixture.nativeElement.querySelector('[data-testid="flat-note"]').textContent).toContain(
      'days are not grouped',
    );
    expect(all('th').some((th) => th.textContent?.trim() === 'Date')).toBe(true);
  });

  it('should treat a refund as an inflow', () => {
    expect(fixture.componentInstance.isInflow(txn({ id: 1, type: TransactionType.REFUND }))).toBe(
      true,
    );
  });

  it('should show a contribution as a plus-signed inflow in the income colour', () => {
    render([txn({ id: 1, type: TransactionType.CONTRIBUTION, amount: 500 })]);

    const amount = all('span').find((el) => el.textContent?.trim() === '+$500.00');
    expect(amount).toBeTruthy();
    expect(amount?.className).toContain('text-emerald-700');
  });

  it('should mark a day heading partial at a page boundary', () => {
    render([txn({ id: 1, date: '2026-10-17' })], { page: 0, pageCount: 3 });

    expect(all('[data-testid="day-heading"]')[0].textContent).toContain('partial');
  });

  it('should show Choose category for an uncategorized row and Transfer for a transfer', () => {
    render([
      txn({ id: 1, category: null as never }),
      txn({ id: 2, type: TransactionType.TRANSFER }),
    ]);

    expect(all('[data-testid="choose-category"]').length).toBe(1);
    expect(all('[data-testid="transfer-pill"]').length).toBe(1);
  });

  it('should label a refund so it does not read as income, and keep its category (PF-1041)', () => {
    render([
      txn({ id: 1, type: TransactionType.REFUND, amount: 30 }),
      txn({ id: 2, type: TransactionType.INCOME, amount: 30 }),
    ]);

    const pills = all('[data-testid="refund-pill"]');
    expect(pills.length).toBe(1);
    expect(pills[0].textContent?.trim()).toBe('Refund');
    expect(pills[0].closest('tr')?.textContent).toContain('Groceries');
  });

  describe('highlights (PF-924)', () => {
    const noCategoryRow = (id: number): Transaction =>
      txn({ id, category: null as never, description: `NO CATEGORY ${id}` });
    const noMerchantRow = (id: number): Transaction =>
      txn({ id, merchant: null as never, description: `NO MERCHANT ${id}` });
    const marks = (kind: string, scope = 'table'): HTMLElement[] =>
      all(`${scope} [data-highlight="${kind}"]`);

    it('should mark nothing while every highlight is off', () => {
      render([noCategoryRow(1), noMerchantRow(2)]);

      expect(all('[data-highlight]').length).toBe(0);
      expect(all('[data-testid^="card-highlight"]').length).toBe(0);
    });

    it('should tint the empty Category cell of a row with no category, and say so in text and icon', () => {
      render([noCategoryRow(1), txn({ id: 2 })], {
        highlights: { noCategory: true, noMerchant: false, ruleCovers: false },
      });

      const cells = marks('no-category');
      expect(cells.length).toBe(1);
      expect(cells[0].tagName).toBe('TD');
      expect(cells[0].querySelector('.pi')).not.toBeNull();
      expect(cells[0].textContent).toContain('No category');
    });

    it('should not mark a transfer, which has no category by design', () => {
      render([txn({ id: 1, type: TransactionType.TRANSFER_OUT, category: null as never })], {
        highlights: { noCategory: true, noMerchant: false, ruleCovers: false },
      });

      expect(marks('no-category').length).toBe(0);
    });

    it('should tint the empty Merchant cell of a row with no merchant, and say so in text and icon', () => {
      render([noMerchantRow(1), txn({ id: 2 })], {
        highlights: { noCategory: false, noMerchant: true, ruleCovers: false },
      });

      const cells = marks('no-merchant');
      expect(cells.length).toBe(1);
      expect(cells[0].tagName).toBe('TD');
      expect(cells[0].querySelector('.pi')).not.toBeNull();
      expect(cells[0].textContent).toContain('No merchant');
    });

    it('should show both marks on a row missing both, when both highlights are on', () => {
      render([txn({ id: 1, category: null as never, merchant: null as never })], {
        highlights: { noCategory: true, noMerchant: true, ruleCovers: false },
      });

      expect(marks('no-category').length).toBe(1);
      expect(marks('no-merchant').length).toBe(1);
    });

    it('should keep marking in the compact list beside the panel', () => {
      render([txn({ id: 1, category: null as never, merchant: null as never })], {
        compact: true,
        highlights: { noCategory: true, noMerchant: true, ruleCovers: false },
      });

      expect(marks('no-category').length).toBe(1);
      expect(marks('no-merchant').length).toBe(1);
    });

    it('should mark the phone cards the same way', () => {
      render([txn({ id: 1, category: null as never, merchant: null as never })], {
        highlights: { noCategory: true, noMerchant: true, ruleCovers: false },
      });

      expect(all('[data-testid="card-highlight-no-category"]').length).toBe(1);
      expect(all('[data-testid="card-highlight-no-merchant"]').length).toBe(1);
    });
  });

  describe('rule coverage marks (PF-925)', () => {
    const ON = { noCategory: false, noMerchant: false, ruleCovers: true };
    const covers = (id: number, category: boolean, merchant: boolean): RuleCoverage => ({
      transactionId: id,
      categoryRuleCovers: category,
      merchantRuleCovers: merchant,
    });
    const marks = (scope = 'table'): HTMLElement[] =>
      all(`${scope} [data-testid="rule-covers-mark"]`);

    it('should mark nothing while the switch is off, even with coverage known', () => {
      render([txn({ id: 1 })], { coverage: { 1: covers(1, true, false) } });

      expect(marks().length).toBe(0);
    });

    it('should mark a covered row with an icon and text saying which kind of rule covers it', () => {
      render([txn({ id: 1 }), txn({ id: 2 }), txn({ id: 3 }), txn({ id: 4 })], {
        highlights: ON,
        coverage: {
          1: covers(1, true, false),
          2: covers(2, false, true),
          3: covers(3, true, true),
          4: covers(4, false, false),
        },
      });

      const texts = marks().map((m) => m.textContent?.replace(/\s+/g, ' ').trim());
      expect(texts).toEqual([
        'Covered by a category rule',
        'Covered by a merchant rule',
        'Covered by a category rule and a merchant rule',
      ]);
      expect(marks()[0].querySelector('.pi')).not.toBeNull();
    });

    it('should leave a row with no coverage entry unmarked', () => {
      render([txn({ id: 1 })], { highlights: ON, coverage: {} });

      expect(marks().length).toBe(0);
    });

    it('should mark in the compact list and on the phone cards too', () => {
      render([txn({ id: 1 })], {
        compact: true,
        highlights: ON,
        coverage: { 1: covers(1, true, false) },
      });

      expect(marks('table').length).toBe(1);
      expect(marks('[data-testid="card-list"]').length).toBe(1);
    });
  });

  it('should not put a Create rule button on rows or cards; the toolbar above the grid starts rules', () => {
    render([txn({ id: 1, description: 'NETFLIX.COM 866-579' })]);
    const ruleButtons = (): HTMLButtonElement[] =>
      all<HTMLButtonElement>('button').filter((b) =>
        (b.getAttribute('aria-label') ?? b.textContent ?? '').includes('Create rule'),
      );

    expect(ruleButtons().length).toBe(0);
    render([txn({ id: 1, description: 'NETFLIX.COM 866-579' })], { compact: true });
    expect(ruleButtons().length).toBe(0);
  });

  it('should emit the transaction when the merchant button is used, and when Choose category is clicked', () => {
    const rows = [txn({ id: 1, category: null as never })];
    render(rows);
    const opened = vi.fn();
    const picked = vi.fn();
    component.openTransaction.subscribe(opened);
    component.pickCategory.subscribe(picked);

    all<HTMLButtonElement>('[data-testid="open-transaction"]')[0].click();
    all<HTMLButtonElement>('[data-testid="choose-category"]')[0].click();

    expect(opened).toHaveBeenCalledTimes(1);
    expect(opened).toHaveBeenCalledWith(rows[0]);
    expect(picked).toHaveBeenCalledWith(rows[0]);
  });

  it('should emit the full new selection from a row checkbox and from the header checkbox', () => {
    render([txn({ id: 1 }), txn({ id: 2 }), txn({ id: 3 })], { selectedIds: [1] });
    const changed = vi.fn();
    component.selectionChange.subscribe(changed);

    all<HTMLInputElement>('[data-testid="row-checkbox"]')[1].click();

    expect(changed).toHaveBeenLastCalledWith([1, 2]);

    all<HTMLInputElement>('[data-testid="header-checkbox"]')[0].click();

    expect(changed).toHaveBeenLastCalledWith([1, 2, 3]);
  });

  it('should select a range with shift-click', () => {
    render([txn({ id: 1 }), txn({ id: 2 }), txn({ id: 3 }), txn({ id: 4 })]);
    const changed = vi.fn();
    component.selectionChange.subscribe(changed);
    const boxes = all<HTMLInputElement>('[data-testid="row-checkbox"]');

    boxes[0].click();
    boxes[2].dispatchEvent(new MouseEvent('click', { shiftKey: true, bubbles: true }));

    expect(changed).toHaveBeenLastCalledWith([1, 2, 3]);
  });

  describe('selection accessibility', () => {
    it('should show the header checkbox as indeterminate when only part of the page is selected', () => {
      render([txn({ id: 1 }), txn({ id: 2 }), txn({ id: 3 })], { selectedIds: [1] });

      const header = all<HTMLInputElement>('[data-testid="header-checkbox"]')[0];
      expect(header.indeterminate).toBe(true);
      expect(header.checked).toBe(false);
    });

    it('should show the header checkbox as plain checked when everything is selected, and plain unchecked when nothing is', () => {
      render([txn({ id: 1 }), txn({ id: 2 })], { selectedIds: [1, 2] });
      const header = all<HTMLInputElement>('[data-testid="header-checkbox"]')[0];

      expect(header.indeterminate).toBe(false);
      expect(header.checked).toBe(true);

      render([txn({ id: 1 }), txn({ id: 2 })], { selectedIds: [] });

      expect(header.indeterminate).toBe(false);
      expect(header.checked).toBe(false);
    });

    it('should label each row checkbox with the merchant, amount and date so rows can be told apart', () => {
      render([
        txn({
          id: 1,
          amount: 4.5,
          date: '2026-10-03T00:00:00Z',
          merchant: { id: 2, name: 'Starbucks' } as never,
        }),
        txn({
          id: 2,
          amount: 6.25,
          date: '2026-10-05T00:00:00Z',
          merchant: { id: 2, name: 'Starbucks' } as never,
        }),
      ]);

      const labels = all<HTMLInputElement>('[data-testid="row-checkbox"]').map((b) =>
        b.getAttribute('aria-label'),
      );
      expect(labels).toEqual([
        'Select Starbucks, $4.50, 2026-10-03',
        'Select Starbucks, $6.25, 2026-10-05',
      ]);
      expect(new Set(labels).size).toBe(2);
    });

    it('should forget the shift-click anchor when the page of rows changes', () => {
      render([txn({ id: 1 }), txn({ id: 2 }), txn({ id: 3 }), txn({ id: 4 })]);
      const changed = vi.fn();
      component.selectionChange.subscribe(changed);
      all<HTMLInputElement>('[data-testid="row-checkbox"]')[0].click();

      render([txn({ id: 11 }), txn({ id: 12 }), txn({ id: 13 }), txn({ id: 14 })]);
      all<HTMLInputElement>('[data-testid="row-checkbox"]')[2].dispatchEvent(
        new MouseEvent('click', { shiftKey: true, bubbles: true }),
      );

      expect(changed).toHaveBeenLastCalledWith([13]);
    });
  });

  it('should toggle sort direction on an active header and start descending on a new one', () => {
    render([txn({ id: 1 })], { sort: 'amount,desc' });
    const sorted = vi.fn();
    component.sortChange.subscribe(sorted);
    const header = (label: string): HTMLButtonElement =>
      all<HTMLButtonElement>('th button').find((b) => b.textContent?.trim() === label)!;

    header('Amount').click();
    expect(sorted).toHaveBeenLastCalledWith('amount,asc');

    header('Category').click();
    expect(sorted).toHaveBeenLastCalledWith('category.name,desc');
  });

  it('should sort Merchant A to Z first, then toggle, and mark it in the header', () => {
    render([txn({ id: 1 })], { sort: 'amount,desc' });
    const sorted = vi.fn();
    component.sortChange.subscribe(sorted);
    const header = (): HTMLButtonElement =>
      all<HTMLButtonElement>('th button').find((b) => b.textContent?.trim() === 'Merchant')!;

    header().click();
    expect(sorted).toHaveBeenLastCalledWith('merchant.name,asc');

    fixture.componentRef.setInput('sort', 'merchant.name,asc');
    fixture.detectChanges();
    header().click();
    expect(sorted).toHaveBeenLastCalledWith('merchant.name,desc');
    expect(header().closest('th')?.getAttribute('aria-sort')).toBe('ascending');
  });

  it('should put the Description column before the Merchant column', () => {
    render([txn({ id: 1 })]);

    const headers = all('th').map((th) => th.textContent?.trim());
    expect(headers.indexOf('Description')).toBeGreaterThan(-1);
    expect(headers.indexOf('Description')).toBeLessThan(headers.indexOf('Merchant'));
  });

  it('should leave the Merchant cell blank and show the description when a row has no merchant', () => {
    render([txn({ id: 1, merchant: null as never, description: 'ACME HARDWARE 0042' })]);

    const cells = all('tbody tr:not(:has(th)) td');
    expect(cells[1].textContent?.trim()).toBe('ACME HARDWARE 0042');
    expect(cells[2].textContent?.trim()).toBe('');
  });

  it('should show the description in the Description column for a row that has a merchant too', () => {
    render([txn({ id: 1, description: 'WHOLEFDS #123' })]);

    const cells = all('tbody tr:not(:has(th)) td');
    expect(cells[1].textContent?.trim()).toBe('WHOLEFDS #123');
    expect(cells[2].textContent).toContain('Whole Foods');
  });

  it('should still open a merchant-less row from its description by button', () => {
    render([txn({ id: 1, merchant: null as never, description: 'ACME HARDWARE 0042' })]);
    const opened = vi.fn();
    component.openTransaction.subscribe(opened);

    all<HTMLButtonElement>('[data-testid="open-transaction"]')[0].click();

    expect(opened).toHaveBeenCalledTimes(1);
  });

  it('should fall back to the description in compact mode, where the Description column is hidden', () => {
    render([txn({ id: 1, merchant: null as never, description: 'ACME HARDWARE 0042' })], {
      compact: true,
    });

    expect(all('[data-testid="open-transaction"]')[0].textContent?.trim()).toBe(
      'ACME HARDWARE 0042',
    );
  });

  it('should render skeleton rows while loading with no rows yet', () => {
    render([], { loading: true });

    expect(all('[data-testid="skeleton-row"]').length).toBeGreaterThan(0);
  });

  it('should be keyboard operable: every row has a native button to open it', () => {
    render([txn({ id: 1 }), txn({ id: 2 })]);

    expect(all('[data-testid="open-transaction"]').length).toBe(2);
  });

  it('should hide the Description and Tags columns in compact mode, keeping the amount', () => {
    render([txn({ id: 1, tags: [{ id: 1, name: 'weekly' } as never] })], { compact: true });

    const headers = all('th').map((th) => th.textContent?.trim());
    expect(headers).not.toContain('Description');
    expect(headers).not.toContain('Tags');
    expect(headers).toContain('Amount');
    expect(fixture.nativeElement.querySelector('table').textContent).not.toContain('weekly');
  });

  it('should show every column when not compact', () => {
    render([txn({ id: 1 })]);

    const headers = all('th').map((th) => th.textContent?.trim());
    expect(headers).toContain('Description');
    expect(headers).toContain('Tags');
  });

  it('should give a selected row a background that also works in dark mode', () => {
    render([txn({ id: 1 }), txn({ id: 2 })], { selectedIds: [1] });

    const rows = all('tbody tr');
    expect(rows[1].className).toContain('bg-primary-50');
    expect(rows[1].className).toContain('dark:bg-primary-900/30');
    expect(rows[2].className).not.toContain('bg-primary-50');
  });

  it('should keep Merchant, Category and Amount on a phone and hide Description, Account and Tags', () => {
    render([txn({ id: 1 })]);

    const header = (label: string): HTMLElement =>
      all('th').find((th) => th.textContent?.trim() === label)!;
    for (const hidden of ['Description', 'Account', 'Tags']) {
      expect(header(hidden).className).toContain('hidden');
      expect(header(hidden).className).toContain(
        hidden === 'Description' ? 'sm:table-cell' : 'lg:table-cell',
      );
    }
    for (const shown of ['Merchant', 'Category', 'Amount']) {
      expect(header(shown).className).not.toContain('hidden');
    }
    const row = all('tbody tr').find((tr) => tr.textContent?.includes('Whole Foods'))!;
    const cells = Array.from(row.querySelectorAll('td'));
    expect(cells.filter((c) => c.className.includes('hidden')).length).toBe(3);
  });

  it('should give every row and header checkbox a 44px target on phone and title truncated descriptions', () => {
    render([txn({ id: 1 })]);

    const box = fixture.nativeElement.querySelector('[data-testid="row-checkbox"]') as HTMLElement;
    expect(box.parentElement?.className).toContain('size-11');
    const header = fixture.nativeElement.querySelector(
      '[data-testid="header-checkbox"]',
    ) as HTMLElement;
    expect(header.parentElement?.className).toContain('size-11');
    const description = all('tbody td').find((td) => td.hasAttribute('title'));
    expect(description?.getAttribute('title')).toBeTruthy();
  });

  it('should dim the old rows and mark the table busy while new results load', () => {
    render([txn({ id: 1 })], { loading: true });

    const wrapper = fixture.nativeElement.firstElementChild as HTMLElement;
    expect(wrapper.getAttribute('aria-busy')).toBe('true');
    expect(wrapper.className).toContain('opacity-60');
    expect(wrapper.className).toContain('pointer-events-none');
  });

  it('should look normal once loading finishes', () => {
    render([txn({ id: 1 })]);

    const wrapper = fixture.nativeElement.firstElementChild as HTMLElement;
    expect(wrapper.getAttribute('aria-busy')).not.toBe('true');
    expect(wrapper.className).not.toContain('opacity-60');
  });

  describe('stacked cards below sm', () => {
    const cards = (): HTMLElement[] => all('[data-testid="card"]');
    const text = (el: Element): string => el.textContent?.replace(/\s+/g, ' ').trim() ?? '';

    it('should render one card per transaction with merchant, amount, date, category and account', () => {
      render([
        txn({
          id: 1,
          amount: 42.5,
          date: '2026-10-17T00:00:00Z',
          description: 'WHOLEFDS #123',
          account: { id: 1, name: 'Checking' } as never,
        }),
      ]);

      expect(cards().length).toBe(1);
      const card = text(cards()[0]);
      expect(card).toContain('Whole Foods');
      expect(card).toContain('-$42.50');
      expect(card).toContain('2026-10-17');
      expect(card).toContain('Groceries');
      expect(card).toContain('Checking');
    });

    it('should fall back to the description when there is no merchant', () => {
      render([txn({ id: 1, merchant: null as never, description: 'Balance Reconciliation' })]);

      expect(text(all('[data-testid="card-open-transaction"]')[0])).toBe('Balance Reconciliation');
    });

    it('should mark a transfer with the Transfer pill and a grey amount', () => {
      render([txn({ id: 1, type: TransactionType.TRANSFER, category: null as never })]);

      expect(all('[data-testid="card-transfer-pill"]').length).toBe(1);
      expect(all('[data-testid="card-choose-category"]').length).toBe(0);
      expect(cards()[0].querySelector('.text-surface-500')).not.toBeNull();
    });

    it('should mark a refund card with the Refund pill next to its category (PF-1041)', () => {
      render([txn({ id: 1, type: TransactionType.REFUND, amount: 30 })]);

      expect(all('[data-testid="card-refund-pill"]').length).toBe(1);
      expect(text(cards()[0])).toContain('Groceries');
    });

    it('should show tag chips only on cards that have tags, even in compact mode', () => {
      render(
        [
          txn({
            id: 1,
            tags: [
              { id: 1, name: 'weekly' },
              { id: 2, name: 'fun' },
            ] as never,
          }),
          txn({ id: 2 }),
        ],
        { compact: true },
      );

      expect(all('[data-testid="card-tags"]').length).toBe(1);
      expect(text(all('[data-testid="card-tags"]')[0])).toBe('weeklyfun');
    });

    it('should offer Choose category on an uncategorized card without opening it', () => {
      const rows = [txn({ id: 1, category: null as never })];
      render(rows);
      const opened = vi.fn();
      const picked = vi.fn();
      component.openTransaction.subscribe(opened);
      component.pickCategory.subscribe(picked);

      all<HTMLButtonElement>('[data-testid="card-choose-category"]')[0].click();

      expect(picked).toHaveBeenCalledWith(rows[0]);
      expect(opened).not.toHaveBeenCalled();
    });

    it('should open a transaction when its card is activated, but not from the checkbox', () => {
      const rows = [txn({ id: 1 }), txn({ id: 2 })];
      render(rows);
      const opened = vi.fn();
      component.openTransaction.subscribe(opened);

      cards()[1].click();
      all<HTMLInputElement>('[data-testid="card-row-checkbox"]')[0].click();
      all<HTMLButtonElement>('[data-testid="card-open-transaction"]')[0].click();

      expect(opened.mock.calls.map((c) => c[0])).toEqual([rows[1], rows[0]]);
    });
    it('should select with the card checkbox, name it like the row checkbox, and select a shift-click range', () => {
      render([txn({ id: 1 }), txn({ id: 2 }), txn({ id: 3 }), txn({ id: 4 })], {
        selectedIds: [4],
      });
      const changed = vi.fn();
      component.selectionChange.subscribe(changed);
      const boxes = all<HTMLInputElement>('[data-testid="card-row-checkbox"]');

      boxes[0].click();
      boxes[2].dispatchEvent(new MouseEvent('click', { shiftKey: true, bubbles: true }));

      expect(boxes[0].getAttribute('aria-label')).toBe('Select Whole Foods, $10.00, 2026-10-17');
      expect(changed).toHaveBeenNthCalledWith(1, [4, 1]);
      expect(changed).toHaveBeenLastCalledWith([4, 1, 2, 3]);
    });

    it('should give a selected card the selected background, and check its checkbox', () => {
      render([txn({ id: 1 }), txn({ id: 2 })], { selectedIds: [1] });

      expect(cards()[0].className).toContain('bg-primary-50');
      expect(cards()[0].className).toContain('dark:bg-primary-900/30');
      expect(cards()[1].className).not.toContain('bg-primary-50');
      const boxes = all<HTMLInputElement>('[data-testid="card-row-checkbox"]');
      expect([boxes[0].checked, boxes[1].checked]).toEqual([true, false]);
    });

    it('should keep the day headings and select the whole page from the card sort bar', () => {
      render([txn({ id: 1, date: '2026-10-17' }), txn({ id: 2, date: '2026-10-15' })]);
      const changed = vi.fn();
      component.selectionChange.subscribe(changed);

      all<HTMLInputElement>('[data-testid="card-header-checkbox"]')[0].click();

      expect(all('[data-testid="card-day-heading"]').length).toBe(2);
      expect(text(all('[data-testid="card-day-heading"]')[0])).toBe(
        text(all('[data-testid="day-heading"]')[0]),
      );
      expect(changed).toHaveBeenLastCalledWith([1, 2]);
    });

    it('should list cards flat, with no day headings, when sorted by something other than date', () => {
      render([txn({ id: 1 }), txn({ id: 2 })], { sort: 'amount,desc' });

      expect(all('[data-testid="card-day-heading"]').length).toBe(0);
      expect(cards().length).toBe(2);
    });

    describe('sort bar', () => {
      const field = (): HTMLSelectElement =>
        all<HTMLSelectElement>('[data-testid="card-sort-field"]')[0];
      const direction = (): HTMLButtonElement =>
        all<HTMLButtonElement>('[data-testid="card-sort-direction"]')[0];

      it('should offer the same sorts as the table headers, plus Date', () => {
        render([txn({ id: 1 })]);

        expect(Array.from(field().options).map((o) => o.textContent?.trim())).toEqual([
          'Date',
          'Description',
          'Merchant',
          'Category',
          'Account',
          'Amount',
        ]);
        expect(field().value).toBe('date');
      });

      it('should drop Description in compact mode, as the table does', () => {
        render([txn({ id: 1 })], { compact: true });

        expect(Array.from(field().options).map((o) => o.textContent?.trim())).not.toContain(
          'Description',
        );
      });

      it('should sort by a chosen field, starting descending, and back to Date', () => {
        render([txn({ id: 1 })], { sort: 'amount,asc' });
        const sorted = vi.fn();
        component.sortChange.subscribe(sorted);
        expect(field().value).toBe('amount');

        field().value = 'category.name';
        field().dispatchEvent(new Event('change'));

        expect(sorted).toHaveBeenLastCalledWith('category.name,desc');

        field().value = 'date';
        field().dispatchEvent(new Event('change'));

        expect(sorted).toHaveBeenLastCalledWith('date,desc');
      });

      it('should flip the direction and say which way it is sorted', () => {
        render([txn({ id: 1 })], { sort: 'amount,desc' });
        const sorted = vi.fn();
        component.sortChange.subscribe(sorted);

        expect(direction().getAttribute('aria-label')).toBe(
          'Sorted descending. Switch to ascending',
        );

        direction().click();

        expect(sorted).toHaveBeenLastCalledWith('amount,asc');

        render([txn({ id: 1 })], { sort: 'amount,asc' });

        expect(direction().getAttribute('aria-label')).toBe(
          'Sorted ascending. Switch to descending',
        );
      });
    });

    it('should be hidden on a wide screen while the table is shown, and the reverse on a phone', async () => {
      render([txn({ id: 1 })]);
      document.body.appendChild(fixture.nativeElement);
      const { page } = await import('vitest/browser');
      const before = { width: window.innerWidth, height: window.innerHeight };
      const shown = (selector: string): boolean =>
        fixture.nativeElement.querySelector(selector).checkVisibility();

      try {
        await page.viewport(640, 800);
        expect(shown('table')).toBe(true);
        expect(shown('[data-testid="card-list"]')).toBe(false);
        expect(shown('[data-testid="card-sort-bar"]')).toBe(false);

        await page.viewport(639, 800);
        expect(shown('table')).toBe(false);
        expect(shown('[data-testid="card-list"]')).toBe(true);
        expect(shown('[data-testid="card-sort-bar"]')).toBe(true);
      } finally {
        await page.viewport(before.width, before.height);
        fixture.nativeElement.remove();
      }
    });

    it('should show skeleton cards while loading with no rows, and nothing for an empty list', () => {
      render([], { loading: true });

      expect(all('[data-testid="card-skeleton-row"]').length).toBeGreaterThan(0);

      render([]);

      expect(all('[data-testid="card-skeleton-row"]').length).toBe(0);
      expect(cards().length).toBe(0);
    });

    it('should dim the cards with the table while new results load', () => {
      render([txn({ id: 1 })], { loading: true });

      const wrapper = fixture.nativeElement.firstElementChild as HTMLElement;
      expect(wrapper.contains(cards()[0])).toBe(true);
      expect(wrapper.className).toContain('opacity-60');
      expect(wrapper.className).toContain('pointer-events-none');
    });
  });
});
