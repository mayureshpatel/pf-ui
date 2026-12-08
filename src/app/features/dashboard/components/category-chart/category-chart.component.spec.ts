import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CategoryChartComponent } from './category-chart.component';
import { CategoryBreakdown } from '@models/dashboard.model';
import { Category, CategoryType } from '@models/category.model';
import { getCategoryColor } from '@shared/utils/category.utils';

describe('CategoryChartComponent', () => {
  let component: CategoryChartComponent;
  let fixture: ComponentFixture<CategoryChartComponent>;

  const category = (name: string, color: string): Category =>
    ({
      id: 1,
      userId: 1,
      name,
      type: CategoryType.EXPENSE,
      parent: null,
      icon: 'pi-tag',
      color,
    }) as Category;

  const mockBreakdown: CategoryBreakdown[] = [
    { category: category('Rent', '#3B82F6'), total: 900 },
    { category: category('Groceries', '#10B981'), total: 450.75 },
    { category: category('Dining Out', ''), total: 120 },
    { category: category('Gas', '#F97316'), total: 80 },
    { category: category('Subscriptions', ''), total: 35 },
    { category: category('Coffee', '#EC4899'), total: 10 },
  ];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CategoryChartComponent],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(CategoryChartComponent);
    component = fixture.componentInstance;
  });

  const setCategories = (data: CategoryBreakdown[]): void => {
    fixture.componentRef.setInput('categories', data);
    fixture.detectChanges();
  };

  it('should give a net-refunded category no share and no bar, and keep its minus', () => {
    setCategories([
      { category: category('Rent', '#3B82F6'), total: 150 },
      { category: category('Shopping', '#EC4899'), total: -30 },
    ]);

    expect(component.rows().map((row) => [row.amount, row.widthPct, row.shareLabel])).toEqual([
      [150, 100, '100%'],
      [-30, 0, '0%'],
    ]);
  });

  it('should create', () => {
    setCategories(mockBreakdown);

    expect(component).toBeTruthy();
  });

  describe('hasData', () => {
    it('should be true when categories are provided', () => {
      setCategories(mockBreakdown);

      expect(component.hasData()).toBe(true);
    });

    it('should be false when categories is empty', () => {
      setCategories([]);

      expect(component.hasData()).toBe(false);
    });
  });

  describe('rows', () => {
    it('should sort items by absolute total, descending', () => {
      setCategories(mockBreakdown);

      expect(component.rows().map((row) => row.name)).toEqual([
        'Rent',
        'Groceries',
        'Dining Out',
        'Gas',
        'Subscriptions',
      ]);
    });

    it('should limit displayed items to the default topX of 5', () => {
      setCategories(mockBreakdown);

      expect(component.rows()).toHaveLength(5);
      expect(component.rows().map((row) => row.name)).not.toContain('Coffee');
    });

    it('should re-slice reactively when topX changes', () => {
      setCategories(mockBreakdown);

      fixture.componentRef.setInput('topX', 2);
      fixture.detectChanges();

      expect(component.rows().map((row) => row.name)).toEqual(['Rent', 'Groceries']);
    });

    it('should map totals to their absolute value, not the raw signed amount', () => {
      setCategories(mockBreakdown);

      expect(component.rows().map((row) => row.amount)).toEqual([900, 450.75, 120, 80, 35]);
    });

    it("should label an item with no category as 'Uncategorized'", () => {
      setCategories([{ category: null as unknown as Category, total: 75 }, ...mockBreakdown]);

      expect(component.rows().map((row) => row.name)).toContain('Uncategorized');
    });

    it("should use the category's own color when set, else a name-derived color", () => {
      setCategories(mockBreakdown);

      expect(component.rows()[0].color).toBe('#3B82F6');
      expect(component.rows()[2].color).toBe(getCategoryColor('Dining Out'));
    });

    it("should size each bar as its share of all the period's spending, not of the largest row", () => {
      setCategories(mockBreakdown);

      expect(component.rows()[0].widthPct).toBeCloseTo((900 / 1595.75) * 100, 5);
      expect(component.rows()[1].widthPct).toBeCloseTo((450.75 / 1595.75) * 100, 5);
      expect(component.rows()[0].shareLabel).toBe('56%');
    });

    it('should count categories beyond the top rows in the total, and label a sliver "<1%"', () => {
      setCategories([
        { category: category('Rent', '#3B82F6'), total: 990 },
        { category: category('Gum', '#10B981'), total: 5 },
        { category: category('Mints', '#10B981'), total: 5 },
      ]);
      fixture.componentRef.setInput('topX', 2);
      fixture.detectChanges();

      expect(component.rows()[0].widthPct).toBeCloseTo(99, 5);
      expect(component.rows()[1].shareLabel).toBe('<1%');
    });

    it('should print the share beside each amount as text', () => {
      setCategories(mockBreakdown);
      const share = fixture.nativeElement.querySelector('[data-testid="category-share"]');

      expect(share.textContent.trim()).toBe('56%');
    });

    it('should give every bar a zero width, not NaN, when all amounts are zero', () => {
      setCategories([{ category: category('Rent', '#3B82F6'), total: 0 }]);

      expect(component.rows()[0].widthPct).toBe(0);
    });
  });

  describe('rendering (PF-863)', () => {
    const rowEls = (): HTMLElement[] =>
      Array.from(fixture.nativeElement.querySelectorAll('[data-testid="category-row"]'));

    it('should print each category name and its formatted amount as text', () => {
      setCategories(mockBreakdown);

      const rows: HTMLElement[] = rowEls();
      expect(rows).toHaveLength(5);
      expect(rows[0].textContent).toContain('Rent');
      expect(rows[0].textContent).toContain('$900.00');
      expect(rows[1].textContent).toContain('Groceries');
      expect(rows[1].textContent).toContain('$450.75');
    });

    it('should expose the rows as a list', () => {
      setCategories(mockBreakdown);

      expect(fixture.nativeElement.querySelector('ul[role="list"]')).not.toBeNull();
    });

    it('should draw bars with HTML, not a canvas chart', () => {
      setCategories(mockBreakdown);

      expect(fixture.nativeElement.querySelector('canvas')).toBeNull();
      expect(fixture.nativeElement.querySelector('p-chart')).toBeNull();
    });

    it('should keep the empty state text and show no rows when there is no data', () => {
      setCategories([]);

      const text: string = fixture.nativeElement.textContent;
      expect(text).toContain('No spending recorded for this period.');
      expect(text).toContain('Try a different time period.');
      expect(rowEls()).toHaveLength(0);
    });
  });

  describe('drill-down links', () => {
    const link = { type: 'EXPENSE', startDate: '2026-05-01', endDate: '2026-05-31' };

    it('should render plain rows when no link params are given', () => {
      setCategories(mockBreakdown);

      expect(fixture.nativeElement.querySelector('[data-testid="category-row"] a')).toBeNull();
    });

    it("should link each row to that category's transactions for the period", () => {
      fixture.componentRef.setInput('link', link);

      setCategories(mockBreakdown);

      const anchor: HTMLAnchorElement = fixture.nativeElement.querySelector(
        '[data-testid="category-row"] a',
      );
      expect(anchor.getAttribute('href')).toBe(
        '/transactions?type=EXPENSE&startDate=2026-05-01&endDate=2026-05-31&categoryName=Rent',
      );
      expect(anchor.getAttribute('aria-label')).toBeNull();
      expect(anchor.textContent).toContain('Rent');
      expect(anchor.textContent).toContain('$900.00');
      expect(anchor.textContent).toContain(', view transactions');
    });

    it('should send uncategorized spending to the Uncategorized filter', () => {
      fixture.componentRef.setInput('link', link);

      setCategories([{ category: null as unknown as Category, total: 50 }]);

      const anchor: HTMLAnchorElement = fixture.nativeElement.querySelector(
        '[data-testid="category-row"] a',
      );
      expect(anchor.getAttribute('href')).toContain('categoryName=null');
      expect(anchor.getAttribute('aria-label')).toBeNull();
      expect(anchor.textContent).toContain('Uncategorized');
    });
  });
  describe('transfers and uncategorized', () => {
    const transfer = (name: string): Category =>
      ({ ...category(name, '#94A3B8'), type: CategoryType.TRANSFER }) as Category;

    it('should keep transfer-type categories out of the ranked spending', () => {
      setCategories([
        { category: transfer('Bank Transfer'), total: 5000.55 },
        ...mockBreakdown.slice(0, 2),
      ]);

      expect(component.rows().map((r) => r.name)).toEqual(['Rent', 'Groceries']);
    });

    it('should total the transfers counted as spending, shown apart from the ranking', () => {
      setCategories([
        { category: transfer('Bank Transfer'), total: 5000 },
        { category: transfer('Card Payment'), total: 0.55 },
        mockBreakdown[0],
      ]);
      fixture.detectChanges();

      expect(component.transferTotal()).toBeCloseTo(5000.55);
      const note: string = fixture.nativeElement
        .querySelector('[data-testid="category-transfers"]')
        .textContent.replace(/\s+/g, ' ');
      expect(note).toContain('$5,000.55');
      expect(note).toContain('transfers');
    });

    it('should not show the transfer note when there are none', () => {
      setCategories(mockBreakdown);

      expect(fixture.nativeElement.querySelector('[data-testid="category-transfers"]')).toBeNull();
    });

    it('should still show the empty state when only transfers were recorded', () => {
      setCategories([{ category: transfer('Bank Transfer'), total: 100 }]);

      expect(component.hasData()).toBe(false);
    });

    it('should flag the uncategorized row as not yet categorized', () => {
      setCategories([{ category: null as unknown as Category, total: 50 }, mockBreakdown[0]]);
      fixture.detectChanges();

      const flagged = component.rows().find((r) => r.name === 'Uncategorized')!;
      expect(flagged.uncategorized).toBe(true);
      expect(component.rows().find((r) => r.name === 'Rent')!.uncategorized).toBe(false);
      expect(fixture.nativeElement.textContent).toContain('Not categorized yet');
    });
  });
  it('should title the card with a heading so it can be jumped to', () => {
    setCategories(mockBreakdown);

    expect(fixture.nativeElement.querySelector('h2')?.textContent).toContain(
      'Spending by Category',
    );
  });
});
