import { vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BudgetStatus } from '@models/budget.model';
import { Category } from '@models/category.model';
import { budgetRows, groupBudgetRows } from '../../utils/budget-helpers';
import { BudgetListComponent } from './budget-list.component';

const status = (id: number, name: string, budgeted: number, spent: number): BudgetStatus => ({
  category: { id, name, parent: null, icon: 'pi-tag', color: '#10b981' } as unknown as Category,
  budgetedAmount: budgeted,
  spentAmount: spent,
  remainingAmount: budgeted - spent,
  percentageUsed: budgeted ? (spent / budgeted) * 100 : 0,
});

describe('BudgetListComponent', () => {
  let fixture: ComponentFixture<BudgetListComponent>;
  let component: BudgetListComponent;
  const statuses = [
    status(1, 'Groceries', 450, 512),
    status(2, 'Dining out', 200, 184),
    status(3, 'Transport', 250, 96),
  ];

  function render(
    over: { selected?: number | null; loading?: boolean; list?: BudgetStatus[] } = {},
  ): void {
    fixture.componentRef.setInput('groups', groupBudgetRows(budgetRows(over.list ?? statuses, [])));
    fixture.componentRef.setInput('selectedCategoryId', over.selected ?? null);
    fixture.componentRef.setInput('loading', over.loading ?? false);
    fixture.detectChanges();
  }
  const all = <T extends HTMLElement>(s: string): T[] =>
    Array.from(fixture.nativeElement.querySelectorAll(s));

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [BudgetListComponent] }).compileComponents();
    fixture = TestBed.createComponent(BudgetListComponent);
    component = fixture.componentInstance;
  });

  it('should show the three group headings with what is left in each, over as words', () => {
    render();

    const headings = all('[data-testid="group-heading"]').map((h) =>
      h.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(headings[0]).toContain('Over the limit');
    expect(headings[0]).toContain('$62.00 over');
    expect(headings[1]).toContain('Close to the limit');
    expect(headings[1]).toContain('$16.00 left');
    expect(headings[2]).toContain('On track');
    expect(headings[2]).toContain('$154.00 left');
  });

  it('should show each category with its spent of limit and what is left or over', () => {
    render();

    const rows = all('[data-testid="open-budget"]');
    expect(rows[0].textContent).toContain('Groceries');
    expect(rows[0].textContent).toContain('$512.00 of $450.00');
    expect(rows[0].textContent).toContain('$62.00 over');
    expect(rows[1].textContent).toContain('$16.00 left');
    expect(rows[0].getAttribute('aria-label')).toBeNull();
  });

  it.each([
    ['light', 'rgb(4, 120, 87)', 'rgb(245, 245, 244)'],
    ['dark', 'rgb(52, 211, 153)', 'rgb(41, 37, 36)'],
  ])('should give only the selected budget a stripe, in %s mode', (mode, stripe, line) => {
    document.documentElement.classList.toggle('my-app-dark', mode === 'dark');
    try {
      render({ selected: 2 });
      const rows = all('li');
      const edges = (row: HTMLElement): CSSStyleDeclaration => getComputedStyle(row);

      expect(rows.map((row) => edges(row).borderLeftColor)).toEqual(
        rows.map((_, i) => (i === 1 ? stripe : 'rgba(0, 0, 0, 0)')),
      );
      for (const row of rows.filter((item) => item.previousElementSibling)) {
        expect(edges(row).borderTopWidth).toBe('1px');
        expect(edges(row).borderTopColor).toBe(line);
      }
    } finally {
      document.documentElement.classList.remove('my-app-dark');
    }
  });

  it('should colour the bar by group and cap its width at 100%', () => {
    render();

    const bars = all('[data-testid="budget-bar"]');
    expect(bars[0].className).toContain('bg-rose-700');
    expect(bars[0].style.width).toBe('100%');
    expect(bars[1].className).toContain('bg-amber-700');
    expect(bars[2].className).toContain('bg-emerald-700');
    expect(bars[2].style.width).toBe('38.4%');
  });

  it('should emit the row when a category is opened', () => {
    render();
    const opened = vi.fn();
    component.openCategory.subscribe(opened);

    all<HTMLButtonElement>('[data-testid="open-budget"]')[1].click();

    expect(opened).toHaveBeenCalledTimes(1);
    expect(opened.mock.calls[0][0].status.category.name).toBe('Dining out');
  });

  it('should highlight the selected category with a dark-mode variant', () => {
    render({ selected: 3 });

    const rows = all('li');
    expect(rows[0].className).not.toContain('bg-primary-50');
    expect(rows[2].className).toContain('bg-primary-50');
    expect(rows[2].className).toContain('dark:bg-primary-900/30');
  });

  it('should dim the list and mark it busy while reloading', () => {
    render({ loading: true });

    const wrapper = fixture.nativeElement.firstElementChild as HTMLElement;
    expect(wrapper.getAttribute('aria-busy')).toBe('true');
    expect(wrapper.className).toContain('opacity-60');
  });

  it('should show spending with no limit under No limit set, without a bar or an over label', () => {
    fixture.componentRef.setInput(
      'groups',
      groupBudgetRows(budgetRows([status(1, 'Gifts', 0, 120), status(2, 'Fuel', 0, 80)], [])),
    );
    fixture.componentRef.setInput('selectedCategoryId', null);
    fixture.componentRef.setInput('loading', false);

    fixture.detectChanges();

    const heading = all('[data-testid="group-heading"]')[0].textContent?.replace(/\s+/g, ' ');
    expect(heading).toContain('No limit set');
    expect(heading).toContain('$200.00 spent');
    expect(heading).not.toContain('over');
    const first = all('[data-testid="open-budget"]')[0];
    expect(first.getAttribute('aria-label')).toBeNull();
    expect(first.textContent).toContain('Gifts');
    expect(first.textContent).toContain('$120.00 spent');
    expect(first.textContent).toContain('No limit');
    expect(all('[data-testid="budget-bar"]').length).toBe(0);
  });

  it('should show a $0 budget with spending as over and one with none as on track', () => {
    const rows = budgetRows(
      [status(1, 'Zero spent', 0, 0), status(2, 'Zero over', 0, 5)],
      [
        { id: 1, userId: 1, category: statuses[0].category, amount: 0, month: 10, year: 2026 },
        {
          id: 2,
          userId: 1,
          category: { ...statuses[0].category, id: 2 },
          amount: 0,
          month: 10,
          year: 2026,
        },
      ],
    );
    fixture.componentRef.setInput('groups', groupBudgetRows(rows));
    fixture.componentRef.setInput('selectedCategoryId', null);
    fixture.componentRef.setInput('loading', false);

    fixture.detectChanges();

    const texts = all('[data-testid="open-budget"]').map((r) =>
      r.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(texts).toContain('Zero over $5.00 of $0.00 $5.00 over');
    expect(texts).toContain('Zero spent $0.00 of $0.00 $0.00 left');
  });
});
