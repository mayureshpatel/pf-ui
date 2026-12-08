import { vi } from 'vitest';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { By } from '@angular/platform-browser';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ExploreRow, GroupBy, Measure, SortDir, SortKey } from '../../models/reports.model';
import { ResultsTableComponent } from './results-table.component';

const row = (
  key: string | null,
  label: string,
  value: number | null,
  comparisonValue: number | null = null,
  count = 3,
): ExploreRow => ({ key, label, value, comparisonValue, count });
const rows = (n: number): ExploreRow[] =>
  Array.from({ length: n }, (_, i) => row(String(i + 1), `Row ${i + 1}`, 100 - i, 80 - i, 2));

describe('ResultsTableComponent', () => {
  let fixture: ComponentFixture<ResultsTableComponent>;
  let drilled: ExploreRow[];
  let filtered: ExploreRow[];
  let opened: ExploreRow[];

  function render(
    data: ExploreRow[],
    over: Partial<{
      measure: Measure;
      sort: SortKey;
      sortDir: SortDir;
      startDate: string;
      endDate: string;
      search: string;
      expandedOther: boolean;
      loading: boolean;
      groupBy: GroupBy;
      total: number | null;
      comparisonTotal: number | null;
    }> = {},
  ): void {
    const groupBy = over.groupBy ?? 'CATEGORY';
    fixture.componentRef.setInput('rows', data);
    fixture.componentRef.setInput('measure', over.measure ?? 'SPENDING');
    fixture.componentRef.setInput('sort', over.sort ?? 'value');
    fixture.componentRef.setInput(
      'sortDir',
      over.sortDir ?? ((over.sort ?? 'value') === 'name' ? 'asc' : 'desc'),
    );
    fixture.componentRef.setInput('startDate', over.startDate ?? '2026-01-01');
    fixture.componentRef.setInput('endDate', over.endDate ?? '2026-12-31');
    fixture.componentRef.setInput('search', over.search ?? '');
    fixture.componentRef.setInput('expandedOther', over.expandedOther ?? false);
    fixture.componentRef.setInput('loading', over.loading ?? false);
    fixture.componentRef.setInput('groupBy', groupBy);
    fixture.componentRef.setInput('total', over.total ?? null);
    fixture.componentRef.setInput('comparisonTotal', over.comparisonTotal ?? null);
    fixture.componentRef.setInput('groupLabel', groupBy === 'TAG' ? 'Tag' : 'Category');
    fixture.detectChanges();
  }

  const names = (): string[] =>
    (
      Array.from(fixture.nativeElement.querySelectorAll('[data-row] [data-name]')) as HTMLElement[]
    ).map((e) => e.textContent!.trim());

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [ResultsTableComponent, NoopAnimationsModule] });
    fixture = TestBed.createComponent(ResultsTableComponent);
    drilled = [];
    filtered = [];
    opened = [];
    fixture.componentInstance.drill.subscribe((r: ExploreRow) => drilled.push(r));
    fixture.componentInstance.filterOnly.subscribe((r: ExploreRow) => filtered.push(r));
    fixture.componentInstance.openTransactions.subscribe((r: ExploreRow) => opened.push(r));
  });

  it('should show share bars with a comparison tick', () => {
    render([row('1', 'Food', 100, 50), row('2', 'Rent', 50, null)]);

    const bars: HTMLElement[] = Array.from(fixture.nativeElement.querySelectorAll('[data-bar]'));
    const ticks: HTMLElement[] = Array.from(fixture.nativeElement.querySelectorAll('[data-tick]'));
    expect(bars.map((b) => b.style.width)).toEqual(['100%', '50%']);
    expect(ticks).toHaveLength(1);
    expect(ticks[0].style.left).toBe('50%');
  });

  it('should show change text with the right tone per measure', () => {
    render([row('1', 'Food', 118.7, 100)], { measure: 'SPENDING' });
    const spending = fixture.nativeElement.querySelector('[data-change]');
    const spendingTone = spending.getAttribute('data-tone');
    const spendingText = spending.textContent.trim();
    render([row('1', 'Salary', 118.7, 100)], { measure: 'INCOME' });
    const income = fixture.nativeElement.querySelector('[data-change]');

    expect(spendingText).toBe('▲ up 18.7%');
    expect(spendingTone).toBe('bad');
    expect(income.getAttribute('data-tone')).toBe('good');
  });

  it('should leave the change column out when nothing is compared', () => {
    render([row('1', 'Food', 100, null)]);

    expect(fixture.nativeElement.querySelector('[data-change]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-tick]')).toBeNull();
  });

  it('should keep Uncategorized, No merchant and No tag rows visible', () => {
    render([...rows(12), row(null, 'Uncategorized', 1)]);

    expect(names()).toContain('Uncategorized');
    expect(names()).toHaveLength(11);
    expect(fixture.nativeElement.textContent).toContain('Other (2 more)');
  });

  it('should collapse beyond ten rows into Other and expand it', () => {
    let toggled = 0;
    fixture.componentInstance.toggleOther.subscribe(() => toggled++);
    render(rows(13));

    const collapsed = names().length;
    (fixture.nativeElement.querySelector('[data-other] button') as HTMLButtonElement).click();
    render(rows(13), { expandedOther: true });

    expect(collapsed).toBe(10);
    expect(toggled).toBe(1);
    expect(names()).toHaveLength(13);
    expect(fixture.nativeElement.querySelector('[data-other]')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Show fewer');
  });

  it('should filter by the search text', () => {
    render([row('1', 'Food', 10), row('2', 'Fuel', 20), row('3', 'Rent', 30)], { search: 'fu' });

    expect(names()).toEqual(['Fuel']);
  });

  it('should sort by total, change, name and count', () => {
    const data = [
      row('1', 'Banana', 10, 9, 5),
      row('2', 'Apple', 30, 29, 1),
      row('3', 'Cherry', 20, 5, 3),
    ];

    render(data, { sort: 'value' });
    const byValue = names();
    render(data, { sort: 'change' });
    const byChange = names();
    render(data, { sort: 'name' });
    const byName = names();
    render(data, { sort: 'count' });
    const byCount = names();

    expect(byValue).toEqual(['Apple', 'Cherry', 'Banana']);
    expect(byChange).toEqual(['Cherry', 'Banana', 'Apple']);
    expect(byName).toEqual(['Apple', 'Banana', 'Cherry']);
    expect(byCount).toEqual(['Banana', 'Cherry', 'Apple']);
  });

  it('should order time groupings by date when sorted by name', () => {
    render([row('2026-03-01', 'Mar 2026', 5), row('2026-01-01', 'Jan 2026', 9)], {
      groupBy: 'MONTH',
      sort: 'name',
      startDate: '2026-01-01',
      endDate: '2026-03-31',
    });

    expect(names()).toEqual(['Jan 2026', 'Feb 2026', 'Mar 2026']);
  });

  it('should emit sort and search changes', () => {
    const sorts: SortKey[] = [];
    const searches: string[] = [];
    fixture.componentInstance.sortChange.subscribe((s: SortKey) => sorts.push(s));
    fixture.componentInstance.searchChange.subscribe((s: string) => searches.push(s));
    render(rows(3));

    fixture.debugElement
      .query(By.css('#results-sort'))
      .triggerEventHandler('onChange', { value: 'name' });
    const input: HTMLInputElement = fixture.nativeElement.querySelector('#results-search');
    input.value = 'row';
    input.dispatchEvent(new Event('input'));

    expect(sorts).toEqual(['name']);
    expect(searches).toEqual(['row']);
  });

  it('should emit drill on a row click and the menu actions', () => {
    const data = [row('5', 'Food', 100)];
    render(data);

    (fixture.nativeElement.querySelector('[data-row] [data-name]') as HTMLButtonElement).click();
    const menuButton = (): HTMLButtonElement =>
      fixture.nativeElement.querySelector('[data-row] [data-menu]');
    const item = (text: string): HTMLButtonElement =>
      (
        Array.from(
          fixture.nativeElement.querySelectorAll('[role="menuitem"]'),
        ) as HTMLButtonElement[]
      ).find((b) => b.textContent?.includes(text))!;
    menuButton().click();
    fixture.detectChanges();
    const labels = (
      Array.from(fixture.nativeElement.querySelectorAll('[role="menuitem"]')) as HTMLElement[]
    ).map((e) => e.textContent!.replace(/\s+/g, ' ').replace(' ,', ',').trim());
    item('Drill into').click();
    fixture.detectChanges();
    menuButton().click();
    fixture.detectChanges();
    item('Filter to').click();
    fixture.detectChanges();
    menuButton().click();
    fixture.detectChanges();
    item('Open transactions').click();
    fixture.detectChanges();

    expect(labels).toEqual([
      'Drill into Food',
      'Filter to Food, keep grouping by Category',
      'Open transactions',
    ]);
    expect(drilled).toEqual([data[0], data[0]]);
    expect(filtered).toEqual([data[0]]);
    expect(opened).toEqual([data[0]]);
    expect(fixture.nativeElement.querySelector('[role="menu"]')).toBeNull();
  });

  it('should close the menu on Escape', () => {
    render([row('5', 'Food', 100)]);
    (fixture.nativeElement.querySelector('[data-menu]') as HTMLButtonElement).click();
    fixture.detectChanges();

    (fixture.nativeElement.querySelector('[role="menu"]') as HTMLElement).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="menu"]')).toBeNull();
  });

  it('should not offer to drill a day of the week, which cannot be filtered on', () => {
    render([row('3', 'Wednesday', 100)], { groupBy: 'DAY_OF_WEEK' });

    expect(fixture.nativeElement.querySelector('[data-row] button[data-name]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-menu]')).toBeNull();
    expect(names()).toEqual(['Wednesday']);
  });

  it('should mark busy and say it is updating while loading', () => {
    render(rows(2), { loading: true });

    const busy: HTMLElement = fixture.nativeElement.querySelector('[aria-busy="true"]');
    expect(busy).not.toBeNull();
    expect(busy.className).not.toContain('opacity-60');
    expect(fixture.nativeElement.textContent).toContain('Updating');
  });

  it('should show the tag note only for a tag grouping', () => {
    render(rows(2), { groupBy: 'TAG' });
    const withNote = fixture.nativeElement.textContent;
    render(rows(2), { groupBy: 'CATEGORY' });

    expect(withNote).toContain('appears under each of its tags');
    expect(fixture.nativeElement.textContent).not.toContain('appears under each of its tags');
  });

  it('should show a dash for a measure without a value', () => {
    render([row('1', 'Jan', null)], { measure: 'SAVINGS_RATE', groupBy: 'MONTH' });

    expect(fixture.nativeElement.querySelector('[data-value]').textContent.trim()).toBe('—');
  });

  describe('row menu', () => {
    const menuButton = (): HTMLButtonElement =>
      fixture.nativeElement.querySelector('[data-row] [data-menu]');
    const items = (): HTMLElement[] =>
      Array.from(fixture.nativeElement.querySelectorAll('[role="menuitem"]'));
    const menu = (): HTMLElement => fixture.nativeElement.querySelector('[role="menu"]');
    const key = (target: HTMLElement, name: string): void => {
      target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));
      fixture.detectChanges();
    };
    const open = async (): Promise<void> => {
      menuButton().click();
      fixture.detectChanges();
      await fixture.whenStable();
    };

    it('should move focus to the first item when it opens', async () => {
      render([row('5', 'Food', 100)]);

      await open();

      expect(document.activeElement).toBe(items()[0]);
    });

    it('should move through the items with the arrow keys, wrapping, and with Home and End', async () => {
      render([row('5', 'Food', 100)]);
      await open();

      key(items()[0], 'ArrowDown');
      expect(document.activeElement).toBe(items()[1]);
      key(items()[1], 'End');
      expect(document.activeElement).toBe(items()[2]);
      key(items()[2], 'ArrowDown');
      expect(document.activeElement).toBe(items()[0]);
      key(items()[0], 'ArrowUp');
      expect(document.activeElement).toBe(items()[2]);
      key(items()[2], 'Home');
      expect(document.activeElement).toBe(items()[0]);
    });

    it('should give focus back to the menu button when Escape closes it', async () => {
      render([row('5', 'Food', 100)]);
      await open();

      key(menu(), 'Escape');
      await fixture.whenStable();

      expect(menu()).toBeNull();
      expect(document.activeElement).toBe(menuButton());
    });

    it('should open on right-click without the browser menu', async () => {
      render([row('5', 'Food', 100)]);
      const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });

      (fixture.nativeElement.querySelector('[data-row]') as HTMLElement).dispatchEvent(event);
      fixture.detectChanges();
      await fixture.whenStable();

      expect(event.defaultPrevented).toBe(true);
      expect(menu()).toBeTruthy();
    });

    describe('long press', () => {
      const touch = (type: string, target: Element): void => {
        const event = Object.assign(new Event(type, { bubbles: true }), { pointerType: 'touch' });
        target.dispatchEvent(event);
      };
      afterEach(() => vi.useRealTimers());

      it('should open after a touch is held, and not also drill when the finger lifts', () => {
        vi.useFakeTimers();
        render([row('5', 'Food', 100)]);
        const name = fixture.nativeElement.querySelector('[data-row] button') as Element;

        touch('pointerdown', name);
        vi.advanceTimersByTime(600);
        fixture.detectChanges();
        touch('pointerup', name);
        (name as HTMLElement).click();
        fixture.detectChanges();

        expect(menu()).toBeTruthy();
        expect(drilled).toEqual([]);
      });

      it('should not open when the touch is released early (a tap)', () => {
        vi.useFakeTimers();
        render([row('5', 'Food', 100)]);
        const name = fixture.nativeElement.querySelector('[data-row] button') as Element;

        touch('pointerdown', name);
        vi.advanceTimersByTime(100);
        touch('pointerup', name);
        vi.advanceTimersByTime(600);
        (name as HTMLElement).click();
        fixture.detectChanges();

        expect(menu()).toBeNull();
        expect(drilled).toHaveLength(1);
      });

      it('should not open when the finger moves away (a scroll)', () => {
        vi.useFakeTimers();
        render([row('5', 'Food', 100)]);
        const name = fixture.nativeElement.querySelector('[data-row] button') as Element;

        touch('pointerdown', name);
        vi.advanceTimersByTime(100);
        touch('pointercancel', name);
        vi.advanceTimersByTime(600);
        fixture.detectChanges();

        expect(menu()).toBeNull();
      });
    });
  });

  it('should show the change text on the row for a phone', () => {
    render([row('1', 'Food', 120, 100)]);

    const phone = fixture.nativeElement.querySelector('[data-change-phone]') as HTMLElement;
    const wide = fixture.nativeElement.querySelector('[data-change]') as HTMLElement;
    expect(phone).toBeTruthy();
    expect(phone.textContent?.trim()).toBe(wide.textContent?.trim());
    expect(phone.closest('[data-phone-line]')?.className).toContain('sm:hidden');
  });

  it('should not add a phone change line to rows with no comparison', () => {
    render([row('1', 'Food', 120, null)]);

    expect(fixture.nativeElement.querySelector('[data-change-phone]')).toBeNull();
  });

  it('should draw the bar as a share of the total, with the percentage as text', () => {
    render([row('1', 'Food', 300, 200), row('2', 'Rent', 100, 200)], {
      total: 400,
      comparisonTotal: 400,
    });

    const bars = Array.from(fixture.nativeElement.querySelectorAll('[data-bar]')) as HTMLElement[];
    expect(bars[0].style.width).toBe('75%');
    expect(fixture.nativeElement.querySelector('[data-share]').textContent.trim()).toBe('75%');
    expect(
      fixture.nativeElement.querySelector('[data-testid="share-header"]').textContent,
    ).toContain('Share of total');
    expect(fixture.nativeElement.querySelector('[data-share-text]').textContent).toContain(
      '75% of the total, comparison 50%',
    );
  });

  it('should mark a negative bar differently and say so in the legend', () => {
    render([row('1', 'Mar', -50), row('2', 'Apr', 100)], { measure: 'NET' });

    const bars = Array.from(fixture.nativeElement.querySelectorAll('[data-bar]')) as HTMLElement[];
    expect(bars[0].hasAttribute('data-negative')).toBe(false);
    expect(bars[1].hasAttribute('data-negative')).toBe(true);
    expect(
      fixture.nativeElement.querySelector('[data-testid="table-legend"]').textContent,
    ).toContain('Amber bars are negative');
  });

  it('should say when a search matches nothing and clear it', () => {
    const searches: string[] = [];
    fixture.componentInstance.searchChange.subscribe((v: string) => searches.push(v));
    render([row('1', 'Food', 10)], { search: 'zzz' });

    const clear = fixture.nativeElement.querySelector('[data-clear-search]') as HTMLButtonElement;
    clear.click();

    expect(fixture.nativeElement.querySelector('[data-no-match]').textContent).toContain(
      'No rows match',
    );
    expect(searches).toEqual(['']);
  });

  it('should show the count on a phone and give the table row and cell roles', () => {
    render([row('1', 'Food', 120, 100, 4)]);

    expect(fixture.nativeElement.querySelector('[data-count-phone]').textContent).toContain(
      '4 transactions',
    );
    expect(fixture.nativeElement.querySelector('[role="table"]')).not.toBeNull();
    expect(
      fixture.nativeElement.querySelectorAll('[role="columnheader"]').length,
    ).toBeGreaterThanOrEqual(6);
    expect(
      fixture.nativeElement.querySelectorAll('[data-row] [role="cell"]').length,
    ).toBeGreaterThan(4);
  });

  it('should offer the Change sort only when there is a comparison', () => {
    render([row('1', 'Food', 120, null)]);
    const without = fixture.componentInstance['sortOptions']().map((o) => o.value);
    render([row('1', 'Food', 120, 100)]);
    const withComparison = fixture.componentInstance['sortOptions']().map((o) => o.value);

    expect(without).not.toContain('change');
    expect(withComparison).toContain('change');
  });

  it('should close the menu when focus leaves it', () => {
    render([row('1', 'Food', 120)]);
    (fixture.nativeElement.querySelector('[data-menu]') as HTMLButtonElement).click();
    fixture.detectChanges();
    const root = fixture.nativeElement.querySelector('[data-menu-root]') as HTMLElement;

    root.dispatchEvent(new FocusEvent('focusout', { relatedTarget: document.body, bubbles: true }));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="menu"]')).toBeNull();
  });

  it('should not draw a comparison tick when the comparison has no total', () => {
    render([row('1', 'Food', 300, 200)], { total: 400, comparisonTotal: 0 });

    expect(fixture.nativeElement.querySelector('[data-tick]')).toBeNull();
  });

  it('should open the menu of the last rows upwards', () => {
    render(rows(8));

    const buttons = Array.from(
      fixture.nativeElement.querySelectorAll('[data-menu]'),
    ) as HTMLElement[];
    buttons[7].click();
    fixture.detectChanges();

    const menu = fixture.nativeElement.querySelector('[role="menu"]') as HTMLElement;
    expect(menu.classList).toContain('bottom-full');
    expect(menu.classList).not.toContain('top-full');
  });

  describe('sort direction', () => {
    const data = [row('1', 'Food', 300), row('2', 'Rent', 900), row('3', 'Fun', 50)];

    it('should list the smallest first when the sort is ascending', () => {
      render(data, { sort: 'value', sortDir: 'asc' });

      expect(names()).toEqual(['Fun', 'Food', 'Rent']);
    });

    it('should list names from Z to A when the name sort is descending', () => {
      render(data, { sort: 'name', sortDir: 'desc' });

      expect(names()).toEqual(['Rent', 'Fun', 'Food']);
    });

    it('should reverse a count sort too', () => {
      render([row('1', 'A', 1, null, 9), row('2', 'B', 1, null, 2)], {
        sort: 'count',
        sortDir: 'asc',
      });

      expect(names()).toEqual(['B', 'A']);
    });

    it('should emit the opposite direction from the toggle and name the current order', () => {
      const emitted: SortDir[] = [];
      fixture.componentInstance.sortDirChange.subscribe((d: SortDir) => emitted.push(d));
      render(data, { sort: 'value', sortDir: 'desc' });
      const toggle: HTMLButtonElement = fixture.nativeElement.querySelector('[data-sort-dir]');

      toggle.click();

      expect(emitted).toEqual(['asc']);
      expect(toggle.textContent).toContain('High to low');
    });

    it('should word the toggle for names and dates', () => {
      render(data, { sort: 'name', sortDir: 'asc' });
      const text = (): string =>
        fixture.nativeElement.querySelector('[data-sort-dir]').textContent.trim();
      expect(text()).toBe('A to Z');

      render([row('2026-01-01', 'Jan 2026', 1)], {
        sort: 'name',
        sortDir: 'desc',
        groupBy: 'MONTH',
      });
      expect(text()).toBe('Newest first');
    });

    it('should label the change sort and column as a percentage', () => {
      render([row('1', 'Food', 120, 100)]);

      const options = fixture.componentInstance['sortOptions']();
      expect(options.find((o) => o.value === 'change')!.label).toBe('Change (%)');
      expect(fixture.nativeElement.textContent).toContain('Change (%)');
    });
  });

  describe('accessibility', () => {
    const attach = (width: number): void => {
      const host: HTMLElement = fixture.nativeElement;
      document.body.appendChild(host);
      host.style.display = 'block';
      host.style.width = `${width}px`;
    };
    const exposed = (el: Element): boolean =>
      (el as HTMLElement).offsetParent !== null && !el.closest('[aria-hidden="true"]');
    const headerCount = (): number =>
      (
        Array.from(fixture.nativeElement.querySelectorAll('[role="columnheader"]')) as Element[]
      ).filter(exposed).length;
    const cellCount = (): number =>
      (
        Array.from(
          fixture.nativeElement.querySelector('[data-row]').querySelectorAll('[role="cell"]'),
        ) as Element[]
      ).filter(exposed).length;

    afterEach(() => {
      fixture.nativeElement.remove();
    });

    it('should expose as many header cells as row cells on a phone', () => {
      attach(343);
      render([row('1', 'Food', 100, 80)]);

      expect(headerCount()).toBe(cellCount());
    });

    it('should expose as many header cells as row cells on a wide screen', () => {
      attach(1100);
      render([row('1', 'Food', 100, 80)]);

      expect(headerCount()).toBe(cellCount());
    });

    it('should drop the Change header and cell together when nothing is compared', () => {
      attach(1100);
      render([row('1', 'Food', 100, null)]);

      expect(headerCount()).toBe(cellCount());
      expect(fixture.nativeElement.textContent).not.toContain('Change (%)');
    });

    it('should announce that no rows match only once', () => {
      render(rows(3), { search: 'zzz' });

      const live = (
        Array.from(fixture.nativeElement.querySelectorAll('[role="status"]')) as HTMLElement[]
      ).filter((e) => e.textContent!.includes('No rows match'));
      expect(live).toHaveLength(1);
    });

    it('should name each row menu after its button', () => {
      render(rows(2));
      (fixture.nativeElement.querySelector('[data-menu]') as HTMLButtonElement).click();
      fixture.detectChanges();

      const menu: HTMLElement = fixture.nativeElement.querySelector('[role="menu"]');
      const label: HTMLElement | null = fixture.nativeElement.querySelector(
        `#${menu.getAttribute('aria-labelledby')}`,
      );
      expect(label).not.toBeNull();
      expect(label!.hasAttribute('data-menu')).toBe(true);
    });

    it('should give a negative spending group 0% and no bar, and share the rest in full', () => {
      render([row('1', 'Back', -30), row('2', 'Rent', 100), row('3', 'Food', 100)], {
        total: 170,
      });

      const shares: string[] = Array.from(
        fixture.nativeElement.querySelectorAll('[data-share]') as NodeListOf<HTMLElement>,
      ).map((e) => e.textContent!.trim());
      const widths: string[] = Array.from(
        fixture.nativeElement.querySelectorAll('[data-bar]') as NodeListOf<HTMLElement>,
      ).map((e) => e.style.width);
      expect(shares).toEqual(['50%', '50%', '0%']);
      expect(widths).toEqual(['50%', '50%', '0%']);
    });

    it('should show spent and refunded under a row that has refunds', () => {
      render([{ ...row('1', 'Food', 150), refunded: 50 }, row('2', 'Rent', 100)], { total: 250 });

      const lines: string[] = Array.from(
        fixture.nativeElement.querySelectorAll('[data-refund]') as NodeListOf<HTMLElement>,
      ).map((e) => e.textContent!.trim());
      expect(lines).toEqual(['$200.00 spent, $50.00 refunded']);
    });

    it('should read a negative share as negative', () => {
      render([row('1', 'Refund', -50), row('2', 'Rent', 150)], { total: 100 });

      const texts: string[] = (
        Array.from(fixture.nativeElement.querySelectorAll('[data-share-text]')) as HTMLElement[]
      ).map((e) => e.textContent!);
      expect(texts.some((t) => t.includes('negative'))).toBe(true);
    });

    it('should name the sort select for its purpose, not its value', () => {
      render(rows(2));

      const name: string | null = fixture.nativeElement
        .querySelector('#results-sort-input')
        .getAttribute('aria-label');
      expect(name).toBe('Sort by');
    });

    it('should shorten the filter action and still say it keeps the grouping', () => {
      render(rows(2));
      (fixture.nativeElement.querySelector('[data-menu]') as HTMLButtonElement).click();
      fixture.detectChanges();

      const item: HTMLElement = fixture.nativeElement.querySelectorAll('[role="menuitem"]')[1];
      expect(item.querySelector('[data-visible]')!.textContent!.trim()).toBe('Filter to Row 1');
      expect(item.textContent).toContain('keep grouping by Category');
    });

    it('should say that touch and hold opens the row actions', () => {
      render(rows(2));

      expect(
        fixture.nativeElement.querySelector('[data-testid="table-legend"]').textContent,
      ).toContain('Touch and hold');
    });
  });

  describe('menu placement', () => {
    afterEach(() => {
      fixture.nativeElement.remove();
    });

    it('should keep the menu inside a narrow container at the left edge', () => {
      const host: HTMLElement = fixture.nativeElement;
      document.body.appendChild(host);
      host.style.cssText = 'position:absolute;left:0;top:0;width:200px;display:block';
      render(rows(2));

      (host.querySelector('[data-menu]') as HTMLButtonElement).click();
      fixture.detectChanges();
      TestBed.tick();

      const rect: DOMRect = host.querySelector('[role="menu"]')!.getBoundingClientRect();
      expect(rect.left).toBeGreaterThanOrEqual(0);
    });

    it('should open upward when there is no room below', () => {
      const host: HTMLElement = fixture.nativeElement;
      document.body.appendChild(host);
      host.style.cssText = `position:absolute;left:0;top:${window.innerHeight - 120}px;width:600px;display:block`;
      render(rows(2));

      (host.querySelector('[data-menu]') as HTMLButtonElement).click();
      fixture.detectChanges();
      TestBed.tick();

      const rect: DOMRect = host.querySelector('[role="menu"]')!.getBoundingClientRect();
      expect(rect.bottom).toBeLessThanOrEqual(window.innerHeight);
    });
  });

  describe('months with no transactions', () => {
    const jan = row('2026-01-01', 'Jan 2026', 100);
    const mar = row('2026-03-01', 'Mar 2026', 50);

    it('should show every month in the range, with zeros for the empty ones', () => {
      render([jan, mar], {
        groupBy: 'MONTH',
        sort: 'name',
        startDate: '2026-01-01',
        endDate: '2026-04-30',
      });

      expect(names()).toEqual(['Jan 2026', 'Feb 2026', 'Mar 2026', 'Apr 2026']);
      const values: string[] = (
        Array.from(fixture.nativeElement.querySelectorAll('[data-value]')) as HTMLElement[]
      ).map((e) => e.textContent!.trim());
      expect(values).toEqual(['$100.00', '$0.00', '$50.00', '$0.00']);
    });

    it('should show a dash instead of zero for a rate that has no data', () => {
      render([jan], {
        groupBy: 'MONTH',
        measure: 'SAVINGS_RATE',
        sort: 'name',
        startDate: '2026-01-01',
        endDate: '2026-02-28',
      });

      const values: string[] = (
        Array.from(fixture.nativeElement.querySelectorAll('[data-value]')) as HTMLElement[]
      ).map((e) => e.textContent!.trim());
      expect(values[1]).toBe('—');
    });

    it('should not invent rows for other groupings', () => {
      render([row('1', 'Food', 10)], {
        groupBy: 'CATEGORY',
        startDate: '2026-01-01',
        endDate: '2026-04-30',
      });

      expect(names()).toEqual(['Food']);
    });

    it('should not list months that have not happened yet', () => {
      const now = new Date();
      const year = now.getFullYear();
      const first = `${year}-01-01`;
      render([row(first, 'Jan', 10)], {
        groupBy: 'MONTH',
        sort: 'name',
        startDate: first,
        endDate: `${year + 1}-12-31`,
        expandedOther: true,
      });

      expect(names()).toHaveLength(now.getMonth() + 1);
    });

    it('should not fill decades of empty months for an open-ended range', () => {
      const now = new Date();
      const key = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
      render([row(key, 'This month', 10)], {
        groupBy: 'MONTH',
        sort: 'name',
        startDate: '2000-01-01',
        endDate: `${now.getFullYear()}-12-31`,
        expandedOther: true,
      });

      expect(names().length).toBeLessThanOrEqual(61);
    });
  });
});
