import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NetWorthGroup } from '../../models/reports.model';
import { NetWorthTableComponent } from './net-worth-table.component';

const group = (over: Partial<NetWorthGroup> = {}): NetWorthGroup => ({
  key: 'SAVINGS',
  label: 'Savings',
  kind: 'ASSET',
  typeCode: 'SAVINGS',
  accountCount: 2,
  balance: 42900,
  previousBalance: 40320,
  comparisonBalance: null,
  series: [40000, 41000, 42900],
  story: null,
  ...over,
});
const card = group({
  key: 'CREDIT_CARD',
  label: 'Credit cards',
  kind: 'DEBT',
  typeCode: 'CREDIT_CARD',
  balance: -43470,
  previousBalance: -47820,
  series: [-47820, -43470],
});

describe('NetWorthTableComponent (PF-887)', () => {
  let fixture: ComponentFixture<NetWorthTableComponent>;
  let component: NetWorthTableComponent;
  let opened: NetWorthGroup[];

  function render(
    groups: NetWorthGroup[],
    groupBy: 'TYPE' | 'ACCOUNT' = 'TYPE',
    label: string | null = null,
  ): void {
    fixture.componentRef.setInput('groups', groups);
    fixture.componentRef.setInput('groupBy', groupBy);
    fixture.componentRef.setInput('totalAssets', 171900);
    fixture.componentRef.setInput('compareLabel', label);
    fixture.detectChanges();
  }
  const rows = (): HTMLElement[] =>
    Array.from(fixture.nativeElement.querySelectorAll('[data-testid="group-row"]'));
  const text = (el: Element): string => (el.textContent ?? '').replace(/\s+/g, ' ').trim();

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [NetWorthTableComponent] });
    fixture = TestBed.createComponent(NetWorthTableComponent);
    component = fixture.componentInstance;
    opened = [];
    component.openGroup.subscribe((g: NetWorthGroup) => opened.push(g));
  });

  it('should list groups as buttons with balance, change and trend', () => {
    render([group()]);

    const row = rows()[0];
    expect(row.querySelector('button')?.textContent).toContain('Savings');
    expect(text(row)).toContain('$42,900');
    expect(text(row)).toContain('▲ up 6.4%');
    expect(row.querySelector('svg path')?.getAttribute('d')).toMatch(/^M/);
  });

  it('should show debts in their own colour with a minus balance and a debt wording', () => {
    render([group(), card]);

    const debt = rows()[1];
    expect(text(debt)).toContain('-$43,470');
    expect(text(debt)).toContain('▼ debt down 9.1%');
    expect(debt.querySelector('[data-bar]')?.className).toContain('bg-rose-');
    expect(rows()[0].querySelector('[data-bar]')?.className).toContain('bg-primary-');
  });

  it('should size an asset bar by its share of all assets', () => {
    render([group({ balance: 85950 })]);

    expect((rows()[0].querySelector('[data-bar]') as HTMLElement).style.width).toBe('50%');
  });

  it('should give a one-point series no trend line', () => {
    render([group({ series: [42900] })]);

    expect(rows()[0].querySelector('svg path')).toBeNull();
  });

  it('should name what the change is against in the heading', () => {
    render([group()], 'TYPE', 'a year ago');

    expect(text(fixture.nativeElement.querySelector('thead'))).toContain('vs a year ago');
    render([group()], 'ACCOUNT', null);
    expect(text(fixture.nativeElement.querySelector('thead'))).toContain('Account');
    expect(text(fixture.nativeElement.querySelector('thead'))).toContain('over the range');
  });

  it('should emit the clicked group', () => {
    render([group(), card]);

    (rows()[1].querySelector('button') as HTMLButtonElement).click();

    expect(opened).toEqual([card]);
  });

  it('should say when there is nothing to list', () => {
    render([]);

    expect(fixture.nativeElement.textContent).toContain('No accounts to show');
  });

  it('should size a debt bar by its share of all debts and say the percentage', () => {
    const loan = group({
      key: 'LOAN',
      label: 'Loan',
      kind: 'DEBT',
      typeCode: 'LOAN',
      balance: -10000,
    });
    fixture.componentRef.setInput('totalDebts', 40000);

    render([card, loan]);

    const bar = (i: number) => rows()[i].querySelector('[data-bar]') as HTMLElement;
    expect(Math.round(parseFloat(bar(1).style.width))).toBe(25);
    expect(rows()[1].querySelector('[data-share]')?.textContent).toContain('25% of debts');
    expect(rows()[0].querySelector('[data-share]')?.textContent).toContain('of debts');
  });

  it('should mark a debt row for screen readers and keep the asset share wording', () => {
    render([group(), card]);

    expect(text(rows()[1])).toContain('(debt)');
    expect(rows()[0].querySelector('[data-share]')?.textContent).toContain('% of assets');
  });

  it('should name the table for what it lists', () => {
    render([group()], 'TYPE');
    const table: HTMLElement = fixture.nativeElement.querySelector('table');
    expect(table.getAttribute('aria-label')).toBe('Balances by account type');

    render([group()], 'ACCOUNT');
    expect(table.getAttribute('aria-label')).toBe('Balances by account');
  });

  it('should show the share bar of a debt row on a phone too', () => {
    render([card], 'TYPE');

    const cell: HTMLElement = fixture.nativeElement.querySelector('[data-bar-phone]');
    expect(cell).not.toBeNull();
    expect(cell.classList).toContain('sm:hidden');
  });

  it('should list only debts, measured against debts, under the Debts measure', () => {
    fixture.componentRef.setInput('measure', 'DEBTS');
    render([group(), card]);

    expect(rows()).toHaveLength(1);
    expect(text(rows()[0])).toContain('of debts');
    expect(text(rows()[0])).not.toContain('of assets');
    expect(text(fixture.nativeElement.querySelector('[data-testid="table-legend"]'))).toContain(
      "a debt's share of all debts",
    );
  });

  it('should list only assets under the Assets measure', () => {
    fixture.componentRef.setInput('measure', 'ASSETS');
    render([group(), card]);

    expect(rows()).toHaveLength(1);
    expect(text(rows()[0])).toContain('of assets');
  });

  it('should list both under Net worth', () => {
    render([group(), card]);

    expect(rows()).toHaveLength(2);
  });
});
