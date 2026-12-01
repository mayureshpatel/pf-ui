import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { By } from '@angular/platform-browser';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Account } from '@models/account.model';
import { Category } from '@models/category.model';
import { Merchant } from '@models/merchant.model';
import { Tag } from '@models/tag.model';
import { DrillStep, ExploreFilters } from '../../models/reports.model';
import { FilterBarComponent } from './filter-bar.component';

const accounts = [
  { id: 1, name: 'Checking' },
  { id: 2, name: 'Savings' },
] as Account[];
const categories = [
  { id: 5, name: 'Food', parent: null },
  { id: 8, name: 'Groceries', parent: { id: 5, name: 'Food' } },
] as Category[];
const merchants = [{ id: 9, name: 'Whole Foods' }] as Merchant[];
const tags = [{ id: 3, name: 'Trip' }] as Tag[];
const FOOD: DrillStep = { groupBy: 'CATEGORY', filterKey: 'categoryId', label: 'Food', value: 5 };

describe('FilterBarComponent', () => {
  let fixture: ComponentFixture<FilterBarComponent>;
  let filterChanges: ExploreFilters[];
  let searches: string[];

  function render(
    filters: Partial<ExploreFilters> = {},
    drill: DrillStep[] = [],
    excluded = 0,
  ): void {
    fixture.componentRef.setInput('filters', { accountIds: [], ...filters });
    fixture.componentRef.setInput('drill', drill);
    fixture.componentRef.setInput('excluded', excluded);
    fixture.componentRef.setInput('accounts', accounts);
    fixture.componentRef.setInput('categories', categories);
    fixture.componentRef.setInput('merchants', merchants);
    fixture.componentRef.setInput('tags', tags);
    fixture.detectChanges();
  }

  const chips = (): string[] =>
    (Array.from(fixture.nativeElement.querySelectorAll('[data-chip]')) as HTMLElement[]).map((c) =>
      c.querySelector('.chip-label')!.textContent!.trim(),
    );

  const pick = (id: string, value: unknown): void => {
    fixture.debugElement.query(By.css(`#${id}`)).triggerEventHandler('onChange', { value });
    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [FilterBarComponent, NoopAnimationsModule] });
    fixture = TestBed.createComponent(FilterBarComponent);
    filterChanges = [];
    searches = [];
    fixture.componentInstance.filtersChange.subscribe((f: ExploreFilters) => filterChanges.push(f));
    fixture.componentInstance.merchantSearch.subscribe((q: string) => searches.push(q));
  });

  it('should list filter chips but leave the drill path to the breadcrumb', () => {
    render({ accountIds: [1], categoryId: 5, categoryName: 'Food', minAmount: 10, noTag: true }, [
      FOOD,
    ]);

    expect(chips()).toEqual(['Account: Checking', 'No tag', 'Amount: at least $10']);
  });

  it('should name several accounts, a merchant, a tag and an amount range', () => {
    render({
      accountIds: [1, 2],
      merchantId: 9,
      merchantName: 'Whole Foods',
      tagId: 3,
      minAmount: 5,
      maxAmount: 500,
      uncategorized: true,
      noMerchant: true,
    });
    fixture.componentInstance['expanded'].set(true);
    fixture.detectChanges();

    expect(chips()).toEqual([
      'Accounts: Checking, Savings',
      'Uncategorized',
      'Merchant: Whole Foods',
      'No merchant',
      'Tag: Trip',
      'Amount: $5 to $500',
    ]);
  });

  it('should remove a filter chip without touching the drill', () => {
    render({ accountIds: [1], categoryId: 5, categoryName: 'Food' }, [FOOD]);

    const remove = (label: string): void =>
      (
        fixture.nativeElement.querySelector(
          `button[aria-label="Remove ${label}"]`,
        ) as HTMLButtonElement
      ).click();
    remove('Account: Checking');

    expect(filterChanges).toEqual([{ accountIds: [], categoryId: 5, categoryName: 'Food' }]);
    expect(
      fixture.nativeElement.querySelector('button[aria-label="Remove Category: Food"]'),
    ).toBeNull();
  });

  it('should collapse beyond four chips and expand on request', () => {
    render({
      accountIds: [1],
      uncategorized: true,
      noMerchant: true,
      noTag: true,
      minAmount: 1,
      maxAmount: 2,
    });

    const more = (): HTMLButtonElement | undefined =>
      (Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[]).find(
        (b) => b.textContent?.includes('more'),
      );
    const collapsed = chips().length;
    expect(more()?.textContent?.trim()).toBe('+1 more');
    more()!.click();
    fixture.detectChanges();

    expect(collapsed).toBe(4);
    expect(chips()).toHaveLength(5);
    expect(more()).toBeUndefined();
  });

  it('should show the excluded note', () => {
    render({}, [], 38);

    expect(fixture.nativeElement.textContent).toContain('38 transfers left out of these totals');
  });

  it('should say transfers are excluded when none were left out', () => {
    render({}, [], 0);

    expect(fixture.nativeElement.textContent).toContain('Transfers are left out of these totals');
    expect(fixture.nativeElement.textContent).not.toMatch(/\d+ transfers? left out/);
  });

  const add = (kind: string, value: unknown): void => {
    if (!fixture.nativeElement.querySelector('#add-kind')) {
      (fixture.nativeElement.querySelector('#add-filter') as HTMLButtonElement).click();
      fixture.detectChanges();
    }
    pick('add-kind', kind);
    pick('add-value', value);
  };

  it('should emit filters from the add menu and close it', () => {
    render({ accountIds: [1] });

    add('tag', 3);
    const closed = fixture.nativeElement.querySelector('#add-kind') === null;
    add('category', 8);
    add('merchant', 'none');
    add('account', [1, 2]);

    expect(closed).toBe(true);
    expect(filterChanges[0]).toEqual({ accountIds: [1], tagId: 3 });
    expect(filterChanges[1]).toEqual({ accountIds: [1], categoryId: 8, categoryName: 'Groceries' });
    expect(filterChanges[2]).toEqual({ accountIds: [1], noMerchant: true });
    expect(filterChanges[3]).toEqual({ accountIds: [1, 2] });
  });

  it('should replace the "none" choice with a real one', () => {
    render({ accountIds: [], noMerchant: true, uncategorized: true });

    add('merchant', 9);
    add('category', 'none');

    expect(filterChanges[0]).toEqual({
      accountIds: [],
      uncategorized: true,
      merchantId: 9,
      merchantName: 'Whole Foods',
    });
    expect(filterChanges[1]).toEqual({ accountIds: [], noMerchant: true, uncategorized: true });
  });

  it('should emit an amount range from the add menu', () => {
    render();
    (fixture.nativeElement.querySelector('#add-filter') as HTMLButtonElement).click();
    fixture.detectChanges();
    pick('add-kind', 'amount');

    const min: HTMLInputElement = fixture.nativeElement.querySelector('#add-min');
    const max: HTMLInputElement = fixture.nativeElement.querySelector('#add-max');
    min.value = '10';
    min.dispatchEvent(new Event('input'));
    max.value = '250';
    max.dispatchEvent(new Event('input'));
    (fixture.nativeElement.querySelector('#add-apply') as HTMLButtonElement).click();

    expect(filterChanges).toEqual([{ accountIds: [], minAmount: 10, maxAmount: 250 }]);
  });

  it('should pass a merchant search up for the host to look up', () => {
    render();
    (fixture.nativeElement.querySelector('#add-filter') as HTMLButtonElement).click();
    fixture.detectChanges();
    pick('add-kind', 'merchant');

    fixture.debugElement
      .query(By.css('#add-value'))
      .triggerEventHandler('onFilter', { filter: 'whole' });

    expect(searches).toEqual(['whole']);
  });

  it('should say what is wrong when the minimum is above the maximum', () => {
    render();
    (fixture.nativeElement.querySelector('#add-filter') as HTMLButtonElement).click();
    fixture.detectChanges();
    pick('add-kind', 'amount');
    const min: HTMLInputElement = fixture.nativeElement.querySelector('#add-min');
    const max: HTMLInputElement = fixture.nativeElement.querySelector('#add-max');
    min.value = '300';
    min.dispatchEvent(new Event('input'));
    max.value = '20';
    max.dispatchEvent(new Event('input'));

    (fixture.nativeElement.querySelector('#add-apply') as HTMLButtonElement).click();
    fixture.detectChanges();

    const error: HTMLElement = fixture.nativeElement.querySelector('[data-testid="amount-error"]');
    expect(error.textContent).toContain('The minimum must not be more than the maximum.');
    expect(filterChanges).toEqual([]);
  });

  it('should say so when an amount filter is applied empty', () => {
    render();
    (fixture.nativeElement.querySelector('#add-filter') as HTMLButtonElement).click();
    fixture.detectChanges();
    pick('add-kind', 'amount');

    (fixture.nativeElement.querySelector('#add-apply') as HTMLButtonElement).click();
    fixture.detectChanges();

    const error: HTMLElement = fixture.nativeElement.querySelector('[data-testid="amount-error"]');
    expect(error.textContent).toContain('Enter a minimum, a maximum or both.');
  });

  it('should point the Add filter button at its panel', () => {
    render();

    const button: HTMLButtonElement = fixture.nativeElement.querySelector('#add-filter');
    expect(button.hasAttribute('aria-controls')).toBe(false);
    button.click();
    fixture.detectChanges();

    expect(button.getAttribute('aria-controls')).toBe('add-filter-panel');
    expect(fixture.nativeElement.querySelector('#add-filter-panel')).not.toBeNull();
  });

  it('should close the add panel on Escape and give focus back to Add filter', () => {
    render();
    document.body.appendChild(fixture.nativeElement);
    const add: HTMLButtonElement = fixture.nativeElement.querySelector('#add-filter');
    add.click();
    fixture.detectChanges();

    const panel: HTMLElement = fixture.nativeElement.querySelector('#add-filter-panel');
    panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('#add-filter-panel')).toBeNull();
    expect(document.activeElement).toBe(add);
    fixture.nativeElement.remove();
  });

  it('should not let Escape in the add panel reach the page', () => {
    render();
    const add: HTMLButtonElement = fixture.nativeElement.querySelector('#add-filter');
    add.click();
    fixture.detectChanges();
    const reached: KeyboardEvent[] = [];
    const listener = (e: KeyboardEvent): void => void reached.push(e);
    document.addEventListener('keydown', listener);

    fixture.nativeElement
      .querySelector('#add-filter-panel')
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    document.removeEventListener('keydown', listener);
    expect(reached).toEqual([]);
  });

  it('should announce the transfers note through a live region', () => {
    render({}, [], 3);

    const note: HTMLElement = fixture.nativeElement.querySelector('[data-testid="excluded-note"]');
    expect(note.getAttribute('role')).toBe('status');
    expect(note.textContent).toContain('3');
  });

  describe('removing a chip', () => {
    const removeButtons = (): HTMLButtonElement[] =>
      Array.from(fixture.nativeElement.querySelectorAll('[data-chip] button'));

    it('should move focus to the next chip', () => {
      document.body.appendChild(fixture.nativeElement);
      render({ merchantId: 9, tagId: 3 });
      const first: HTMLButtonElement = removeButtons()[0];

      first.click();
      render({ tagId: 3 });

      expect(document.activeElement).toBe(removeButtons()[0]);
      expect(removeButtons()).toHaveLength(1);
      fixture.nativeElement.remove();
    });

    it('should move focus to Add filter when the last chip is removed', () => {
      document.body.appendChild(fixture.nativeElement);
      render({ merchantId: 9, tagId: 3 });

      removeButtons()[1].click();
      render({ merchantId: 9 });

      expect(document.activeElement).toBe(fixture.nativeElement.querySelector('#add-filter'));
      fixture.nativeElement.remove();
    });
  });
});
