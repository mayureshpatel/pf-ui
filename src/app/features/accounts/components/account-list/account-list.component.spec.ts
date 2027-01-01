import { vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Account, AccountType, BankName } from '@models/account.model';
import { groupAccounts } from '../../utils/account-totals';
import { AccountListComponent } from './account-list.component';

const t = (isAsset: boolean): AccountType => ({
  code: 'X',
  label: 'Checking account',
  isAsset,
  sortOrder: 1,
  isActive: true,
  icon: 'pi-wallet',
  color: 'text-emerald-600',
});
const acct = (
  id: number,
  name: string,
  balance: number,
  isAsset: boolean,
  bank: BankName | null = BankName.SYNOVUS,
): Account =>
  ({ id, name, currentBalance: balance, type: t(isAsset), bank, version: 1 }) as unknown as Account;

describe('AccountListComponent', () => {
  let fixture: ComponentFixture<AccountListComponent>;
  let component: AccountListComponent;
  const accounts = [
    acct(1, 'Checking', 4820.15, true),
    acct(3, 'Venture card', -1240.33, false, BankName.CAPITAL_ONE),
  ];

  function render(
    over: { selectedId?: number | null; loading?: boolean; list?: Account[] } = {},
  ): void {
    fixture.componentRef.setInput('groups', groupAccounts(over.list ?? accounts));
    fixture.componentRef.setInput('selectedId', over.selectedId ?? null);
    fixture.componentRef.setInput('loading', over.loading ?? false);
    fixture.detectChanges();
  }
  const all = <T extends HTMLElement>(s: string): T[] =>
    Array.from(fixture.nativeElement.querySelectorAll(s));

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [AccountListComponent] }).compileComponents();
    fixture = TestBed.createComponent(AccountListComponent);
    component = fixture.componentInstance;
  });

  it('should show Assets and Liabilities headings with their subtotals', () => {
    render();

    const headings = all('[data-testid="group-heading"]').map((h) =>
      h.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(headings[0]).toContain('Assets');
    expect(headings[0]).toContain('$4,820.15');
    expect(headings[1]).toContain('Liabilities');
    expect(headings[1]).toContain('-$1,240.33');
  });

  it('should show each account with its bank and balance, liabilities with a minus sign', () => {
    render();

    const rows = all('[data-testid="open-account"]');
    expect(rows[0].textContent).toContain('Checking');
    expect(rows[0].textContent).toContain('Synovus');
    expect(rows[0].textContent).toContain('$4,820.15');
    expect(rows[1].textContent).toContain('Capital One');
    expect(rows[1].textContent).toContain('-$1,240.33');
  });

  it('should emit the account when a row is opened', () => {
    render();
    const opened = vi.fn();
    component.openAccount.subscribe(opened);

    all<HTMLButtonElement>('[data-testid="open-account"]')[1].click();

    expect(opened).toHaveBeenCalledWith(accounts[1]);
  });

  it('should give every row a separate, named menu button', () => {
    render();

    const menus = all<HTMLButtonElement>('[data-testid="account-menu"]');
    expect(menus.length).toBe(2);
    expect(menus[0].getAttribute('aria-label')).toBe('Actions for Checking');
    expect(menus[0].getAttribute('aria-haspopup')).toBe('menu');
    expect(menus[0].getAttribute('aria-expanded')).toBe('false');
  });

  it('should mark only the open row menu as expanded', () => {
    render();
    const menus = all<HTMLButtonElement>('[data-testid="account-menu"]');

    component.menuOpenId.set(accounts[0].id);
    fixture.detectChanges();

    expect(menus[0].getAttribute('aria-expanded')).toBe('true');
    expect(menus[1].getAttribute('aria-expanded')).toBe('false');
  });

  it('should offer View transactions, Reconcile, Edit and Delete, each emitting its output', () => {
    render();
    const events = { view: vi.fn(), rec: vi.fn(), edit: vi.fn(), del: vi.fn() };
    component.viewTransactions.subscribe(events.view);
    component.reconcileAccount.subscribe(events.rec);
    component.editAccount.subscribe(events.edit);
    component.deleteAccount.subscribe(events.del);

    const items = component.menuItemsFor(accounts[0]);
    items.forEach((item) => item.command?.({} as never));

    expect(items.map((i) => i.label)).toEqual(['View transactions', 'Reconcile', 'Edit', 'Delete']);
    for (const spy of Object.values(events)) expect(spy).toHaveBeenCalledWith(accounts[0]);
  });

  it('should offer Update balance instead of Reconcile for a hand-entered account', () => {
    render();
    const manual = { ...accounts[0], balanceMode: 'MANUAL' } as Account;

    const items = component.menuItemsFor(manual);

    expect(items.map((i) => i.label)).toEqual([
      'View transactions',
      'Update balance',
      'Edit',
      'Delete',
    ]);
  });

  it('should highlight the selected account, with a dark-mode variant', () => {
    render({ selectedId: 3 });

    const rows = all('li');
    expect(rows[0].className).not.toContain('bg-primary-50');
    expect(rows[1].className).toContain('bg-primary-50');
    expect(rows[1].className).toContain('dark:bg-primary-900/30');
  });

  it('should mark the selected account with a bar and aria-current, not tint alone', () => {
    render({ selectedId: 3 });

    const rows = all('li');
    expect(rows[1].className).toContain('border-l-primary-700');
    expect(rows[1].className).toContain('dark:border-l-primary-400');
    expect(rows[0].className).toContain('border-l-transparent');
    expect(all('[data-testid="open-account"]')[1].getAttribute('aria-current')).toBe('true');
    expect(all('[data-testid="open-account"]')[0].hasAttribute('aria-current')).toBe(false);
  });

  it.each([
    ['light', 'rgb(4, 120, 87)', 'rgb(245, 245, 244)'],
    ['dark', 'rgb(52, 211, 153)', 'rgb(41, 37, 36)'],
  ])('should give only the selected account a stripe, in %s mode', (mode, stripe, line) => {
    document.documentElement.classList.toggle('my-app-dark', mode === 'dark');
    try {
      render({ selectedId: 3 });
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

  it('should dim the list and mark it busy while reloading', () => {
    render({ loading: true });

    const wrapper = fixture.nativeElement.firstElementChild as HTMLElement;
    expect(wrapper.getAttribute('aria-busy')).toBe('true');
    expect(wrapper.className).toContain('opacity-60');
  });

  it('should key rows by id so two accounts with the same name both show', () => {
    render({ list: [acct(1, 'Checking', 1, true), acct(2, 'Checking', 2, true)] });

    expect(all('[data-testid="open-account"]').length).toBe(2);
  });
});
