import { Mock, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Category, CategoryType } from '@models/category.model';
import { buildNodes, CategoryNode } from '../../utils/category-helpers';
import { CategoryTreeComponent } from './category-tree.component';

const cat = (id: number, name: string, parent: Category | null = null): Category =>
  ({
    id,
    userId: 1,
    name,
    type: CategoryType.EXPENSE,
    parent,
    icon: 'pi-tag',
    color: '#3B82F6',
  }) as Category;

const food = cat(1, 'Food');
const groceries = cat(2, 'Groceries', food);
const coffee = cat(3, 'Coffee', food);
const travel = cat(4, 'Travel');

describe('CategoryTreeComponent', () => {
  let fixture: ComponentFixture<CategoryTreeComponent>;
  let component: CategoryTreeComponent;
  const nodes = (): CategoryNode[] =>
    buildNodes([food, groceries, coffee, travel], [{ ...groceries, transactionCount: 301 }]);

  function render(
    over: Partial<{
      nodes: CategoryNode[];
      expanded: number[];
      selected: number | null;
      tickable: number[];
      ticked: number[];
      showChecks: boolean;
      loading: boolean;
      filtering: boolean;
      reasons: [number, string][];
    }> = {},
  ): void {
    fixture.componentRef.setInput('nodes', over.nodes ?? nodes());
    fixture.componentRef.setInput('expandedIds', new Set(over.expanded ?? []));
    fixture.componentRef.setInput('selectedCategoryId', over.selected ?? null);
    fixture.componentRef.setInput('tickable', new Set(over.tickable ?? []));
    fixture.componentRef.setInput('ticked', new Set(over.ticked ?? []));
    fixture.componentRef.setInput('showChecks', over.showChecks ?? false);
    fixture.componentRef.setInput('loading', over.loading ?? false);
    fixture.componentRef.setInput('filtering', over.filtering ?? false);
    fixture.componentRef.setInput('reasons', new Map(over.reasons ?? []));
    fixture.detectChanges();
  }
  const all = <T extends HTMLElement>(s: string): T[] =>
    Array.from(fixture.nativeElement.querySelectorAll(s));
  const text = (el: Element): string => (el.textContent ?? '').replace(/\s+/g, ' ').trim();
  const button = (name: string): HTMLButtonElement | undefined =>
    all<HTMLButtonElement>('button').find(
      (b) => text(b) === name || b.getAttribute('aria-label') === name,
    );

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [CategoryTreeComponent] }).compileComponents();
    fixture = TestBed.createComponent(CategoryTreeComponent);
    component = fixture.componentInstance;
  });

  it('should show children under an expanded parent and hide them when collapsed', () => {
    render({ expanded: [1] });

    expect(all('[data-testid="open-category"]').map(text)).toEqual([
      expect.stringContaining('Food'),
      expect.stringContaining('Coffee'),
      expect.stringContaining('Groceries'),
      expect.stringContaining('Travel'),
    ]);

    render({ expanded: [] });

    expect(all('[data-testid="open-category"]').length).toBe(2);
  });

  it('should show the subcategory count and the group total, and Unused instead of zero', () => {
    render({ expanded: [1] });

    const rows = all('[data-testid="open-category"]').map(text);
    expect(rows[0]).toContain('2 subcategories');
    expect(rows[0]).toContain('301');
    expect(rows[1]).toContain('Unused');
    expect(rows[2]).toContain('301');
    expect(rows[3]).toContain('Unused');
  });

  it('should emit openCategory, toggleExpand and toggleTick from their controls', () => {
    render({ expanded: [1], showChecks: true, tickable: [3] });
    const opened: Mock<(c: Category) => void> = vi.fn();
    const expanded: Mock<(id: number) => void> = vi.fn();
    const ticked: Mock<(id: number) => void> = vi.fn();
    component.openCategory.subscribe(opened);
    component.toggleExpand.subscribe(expanded);
    component.toggleTick.subscribe(ticked);

    all<HTMLButtonElement>('[data-testid="open-category"]')[1].click();
    button('Collapse Food')?.click();
    all<HTMLInputElement>('input[type="checkbox"]')
      .find((c) => !c.disabled)
      ?.click();

    expect(opened).toHaveBeenCalledWith(expect.objectContaining({ name: 'Coffee' }));
    expect(expanded).toHaveBeenCalledWith(1);
    expect(ticked).toHaveBeenCalledWith(3);
  });

  it('should expose the expanded state on the toggle', () => {
    render({ expanded: [1] });

    expect(button('Collapse Food')?.getAttribute('aria-expanded')).toBe('true');
    render({ expanded: [] });
    expect(button('Expand Food')?.getAttribute('aria-expanded')).toBe('false');
  });

  it('should show checkboxes only with showChecks and disable ones that are not tickable', () => {
    render({ expanded: [1], showChecks: false });

    expect(all('input[type="checkbox"]').length).toBe(0);

    render({ expanded: [1], showChecks: true, tickable: [3], ticked: [3] });

    const boxes = all<HTMLInputElement>('input[type="checkbox"]');
    expect(boxes.length).toBe(4);
    expect(boxes.filter((b) => !b.disabled).length).toBe(1);
    expect(boxes.find((b) => !b.disabled)?.checked).toBe(true);
    expect(boxes.find((b) => !b.disabled)?.getAttribute('aria-label')).toBe('Select Coffee');
  });

  it('should highlight the selected category with a dark-mode variant', () => {
    render({ expanded: [1], selected: 3 });

    const rows = all('[data-testid="tree-row"]');
    expect(rows[1].className).toContain('bg-primary-50');
    expect(rows[1].className).toContain('dark:bg-primary-900/30');
    expect(rows[0].className).not.toContain('bg-primary-50');
  });

  it('should dim the tree and mark it busy while loading', () => {
    render({ loading: true });

    const wrapper = fixture.nativeElement.querySelector('[data-testid="tree"]') as HTMLElement;
    expect(wrapper.getAttribute('aria-busy')).toBe('true');
    expect(wrapper.className).toContain('opacity-60');
  });

  it('should key rows by id so same-named categories both show', () => {
    render({ nodes: buildNodes([cat(10, 'Same'), cat(11, 'Same')], []) });

    expect(all('[data-testid="open-category"]').length).toBe(2);
  });

  it('should emit expandAll and collapseAll', () => {
    render();
    const expandAll = vi.fn();
    const collapseAll = vi.fn();
    component.expandAll.subscribe(expandAll);
    component.collapseAll.subscribe(collapseAll);

    button('Expand all')?.click();
    button('Collapse all')?.click();

    expect(expandAll).toHaveBeenCalledTimes(1);
    expect(collapseAll).toHaveBeenCalledTimes(1);
  });

  it('should not leave a checkbox looking ticked when the parent does not accept the tick', () => {
    render({ expanded: [1], showChecks: true, tickable: [3], ticked: [] });
    const box = all<HTMLInputElement>('input[type="checkbox"]').find((b) => !b.disabled)!;

    box.click();
    fixture.detectChanges();

    expect(box.checked).toBe(false);
  });

  describe('while filtering', () => {
    it('should disable Expand all, Collapse all and the row chevrons', () => {
      render({ filtering: true, expanded: [1] });

      expect(button('Expand all')?.disabled).toBe(true);
      expect(button('Collapse all')?.disabled).toBe(true);
      expect(button('Collapse Food')?.disabled).toBe(true);
    });

    it('should keep them working when nothing is filtered', () => {
      render({ filtering: false });

      expect(button('Expand all')?.disabled).toBe(false);
      expect(button('Collapse all')?.disabled).toBe(false);
      expect(button('Expand Food')?.disabled).toBe(false);
    });

    it('should label a parent with how many subcategories the group has, not how many match', () => {
      const [food] = nodes();
      const filtered = { ...food, children: [food.children[0]] };

      render({ nodes: [filtered], filtering: true, expanded: [1] });

      expect(text(all('[data-testid="tree-row"]')[0])).toContain('2 subcategories');
    });
  });

  describe('selection, counts and checkboxes (PF-961)', () => {
    it('should mark the selected row with aria-current, and only that row', () => {
      render({ selected: 1 });

      const current = all<HTMLButtonElement>('[data-testid="open-category"]').filter(
        (b) => b.getAttribute('aria-current') === 'true',
      );
      expect(current.length).toBe(1);
      expect(text(current[0])).toContain('Food');
    });

    it('should format counts with separators and name their unit for a screen reader', () => {
      const big = buildNodes([food, groceries], [{ ...groceries, transactionCount: 1721 }]);

      render({ nodes: big });

      expect(text(all('[data-testid="tree-row"]')[0])).toContain('1,721 transactions');
    });

    it('should say why a checkbox is disabled, in its name and title', () => {
      render({
        showChecks: true,
        expanded: [1],
        tickable: [3],
        reasons: [[1, 'a subcategory has transactions']],
      });

      const boxes = all<HTMLInputElement>('input[type="checkbox"]');
      expect(boxes[0].getAttribute('aria-label')).toBe(
        'Select Food (not available: a subcategory has transactions)',
      );
      expect(boxes[0].getAttribute('title')).toBe('a subcategory has transactions');
      expect(boxes[1].getAttribute('aria-label')).toBe('Select Coffee');
    });

    it('should show a parent with subcategories as its group total, never as Unused', () => {
      const empty = buildNodes([food, coffee], []);

      render({ nodes: empty });

      expect(text(all('[data-testid="tree-row"]')[0])).not.toContain('Unused');
      expect(text(all('[data-testid="tree-row"]')[0])).toContain('0 transactions');
    });

    it('should use the singular unit for a count of one', () => {
      const one = buildNodes([food, groceries], [{ ...groceries, transactionCount: 1 }]);

      render({ nodes: one, expanded: [1] });

      expect(text(all('[data-testid="tree-row"]')[0])).toContain('1 transaction');
      expect(text(all('[data-testid="tree-row"]')[0])).not.toContain('1 transactions');
    });

    it('should show the icon of each category', () => {
      render({ expanded: [1] });

      expect(all('[data-testid="tree-row"] i.pi-tag').length).toBeGreaterThan(0);
    });
  });

  describe('keyboard (PF-962)', () => {
    const rows = (): HTMLButtonElement[] => all<HTMLButtonElement>('[data-testid="open-category"]');
    const press = (el: HTMLElement, key: string): void => {
      el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      fixture.detectChanges();
    };

    it('should be one tab stop however many rows are shown', () => {
      render({ expanded: [1] });

      const stops = all<HTMLElement>(
        '[data-testid="tree"] ul button, [data-testid="tree"] ul input',
      ).filter((el) => el.tabIndex === 0);
      expect(stops.length).toBe(1);
      expect(stops[0]).toBe(rows()[0]);
    });

    it('should put the tab stop on the selected row', () => {
      render({ expanded: [1], selected: 2 });

      expect(rows().filter((r) => r.tabIndex === 0)).toEqual([rows()[2]]);
    });

    it('should move focus with the down and up arrows and move the tab stop with it', () => {
      render({ expanded: [1] });
      rows()[0].focus();

      press(rows()[0], 'ArrowDown');
      expect(document.activeElement).toBe(rows()[1]);
      expect(rows()[1].tabIndex).toBe(0);
      expect(rows()[0].tabIndex).toBe(-1);

      press(rows()[1], 'ArrowUp');
      expect(document.activeElement).toBe(rows()[0]);
    });

    it('should expand a collapsed parent on right and collapse an open one on left', () => {
      const expand = vi.fn();
      const collapse = vi.fn();
      component.toggleExpand.subscribe((id: number) => (id === 1 ? expand() : collapse()));
      render();
      rows()[0].focus();

      press(rows()[0], 'ArrowRight');
      expect(expand).toHaveBeenCalledTimes(1);

      render({ expanded: [1] });
      press(rows()[0], 'ArrowLeft');
      expect(expand).toHaveBeenCalledTimes(2);
    });

    it('should move into the first child on right and back to the parent on left', () => {
      render({ expanded: [1] });
      rows()[0].focus();

      press(rows()[0], 'ArrowRight');
      expect(document.activeElement).toBe(rows()[1]);

      press(rows()[1], 'ArrowLeft');
      expect(document.activeElement).toBe(rows()[0]);
    });

    it('should jump to the first and last row with Home and End', () => {
      render({ expanded: [1] });
      rows()[0].focus();

      press(rows()[0], 'End');
      expect(document.activeElement).toBe(rows()[rows().length - 1]);
      press(document.activeElement as HTMLElement, 'Home');
      expect(document.activeElement).toBe(rows()[0]);
    });

    it('should tick the focused row with Space only in selection mode', () => {
      const ticks: number[] = [];
      component.toggleTick.subscribe((id: number) => ticks.push(id));
      render({ tickable: [4], showChecks: false });
      const travelRow = rows()[rows().length - 1];

      press(travelRow, ' ');
      expect(ticks).toEqual([]);

      render({ tickable: [4], showChecks: true });
      press(rows()[rows().length - 1], ' ');
      expect(ticks).toEqual([4]);
    });

    it('should keep the checkboxes and chevrons out of the tab order', () => {
      render({ expanded: [1], showChecks: true, tickable: [4] });

      const others = all<HTMLElement>(
        '[data-testid="tree"] ul input, [data-testid="tree"] ul button[aria-expanded]',
      );
      expect(others.length).toBeGreaterThan(0);
      expect(others.every((el) => el.tabIndex === -1)).toBe(true);
    });
  });

  describe('reasons and icons (PF-962)', () => {
    it('should show why a row cannot be ticked, in the row, when the reason is not obvious', () => {
      render({
        showChecks: true,
        reasons: [
          [1, 'tick all its subcategories first'],
          [4, 'it has transactions'],
        ],
      });

      const lines = all('[data-testid="tick-reason"]').map((el) => text(el));
      expect(lines).toEqual(['Cannot select yet: tick all its subcategories first']);
    });

    it('should not show a reason for a row that can be ticked', () => {
      render({
        showChecks: true,
        tickable: [1],
        reasons: [[1, 'tick all its subcategories first']],
      });

      expect(all('[data-testid="tick-reason"]').length).toBe(0);
    });

    it('should show a colour dot, not the shared tag icon, when a row has no icon', () => {
      const bare = { ...travel, icon: null } as unknown as Category;
      render({ nodes: buildNodes([bare], []) });

      expect(all('.pi-tag').length).toBe(0);
      expect(all('[data-testid="no-icon-dot"]').length).toBe(1);
    });

    it('should show the chosen icon when a row has one', () => {
      render({ nodes: buildNodes([{ ...travel, icon: 'pi-car' } as Category], []) });

      expect(all('.pi-car').length).toBe(1);
      expect(all('[data-testid="no-icon-dot"]').length).toBe(0);
    });
  });

  it('should announce the ticked state on the row button in selection mode, and nowhere else', () => {
    render({ showChecks: true, tickable: [4], ticked: [4] });
    const travelRow = all<HTMLButtonElement>('[data-testid="open-category"]').pop()!;
    const foodRow = all<HTMLButtonElement>('[data-testid="open-category"]')[0];

    expect(travelRow.getAttribute('aria-pressed')).toBe('true');
    expect(foodRow.getAttribute('aria-pressed')).toBe('false');

    render({ showChecks: false, ticked: [4] });
    expect(
      all<HTMLButtonElement>('[data-testid="open-category"]')[0].hasAttribute('aria-pressed'),
    ).toBe(false);
  });
});
