import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AccountSnapshot } from '@models/account.model';
import { AccountBalanceHistoryComponent } from './account-balance-history.component';

const entry = (id: number, snapshotDate: string, balance: number): AccountSnapshot =>
  ({ id, snapshotDate, balance }) as AccountSnapshot;

describe('AccountBalanceHistoryComponent', () => {
  let fixture: ComponentFixture<AccountBalanceHistoryComponent>;

  const render = (entries: AccountSnapshot[]): void => {
    fixture.componentRef.setInput('entries', entries);
    fixture.componentRef.setInput('currencyCode', 'USD');
    fixture.detectChanges();
  };
  const rows = (): string[] =>
    Array.from<HTMLElement>(
      fixture.nativeElement.querySelectorAll('[data-testid="history-row"]'),
    ).map((r) => r.textContent!.replace(/\s+/g, ' ').trim());

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AccountBalanceHistoryComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(AccountBalanceHistoryComponent);
  });

  it('should show the empty state when there are no entries', () => {
    render([]);

    expect(fixture.nativeElement.textContent).toContain('No balance entries yet');
    expect(rows().length).toBe(0);
  });

  it('should list entries newest first with date and balance', () => {
    render([
      entry(1, '2026-10-01', 11000),
      entry(3, '2026-11-11', 12500.5),
      entry(2, '2026-11-01', 12000),
    ]);

    const list = rows();
    expect(list.length).toBe(3);
    expect(list[0]).toContain('Nov 11, 2026');
    expect(list[0]).toContain('$12,500.50');
    expect(list[1]).toContain('Nov 1, 2026');
    expect(list[2]).toContain('Oct 1, 2026');
    expect(fixture.nativeElement.textContent).not.toContain('No balance entries yet');
  });

  it('should read a positive loan balance as the amount owed', () => {
    fixture.componentRef.setInput('isLoan', true);
    render([entry(1, '2026-10-01', 11000)]);

    expect(rows()[0]).toContain('$11,000.00');
    expect(rows()[0]).toContain('owed');
    expect(rows()[0]).not.toContain('credit');
  });

  it('should read a negative loan balance as a credit, not as owed and not as a negative figure', () => {
    fixture.componentRef.setInput('isLoan', true);
    render([entry(1, '2026-10-01', 11000), entry(2, '2026-11-01', -10500)]);

    const list = rows();
    expect(list[0]).toContain('$10,500.00');
    expect(list[0]).toContain('credit');
    expect(list[0]).not.toContain('owed');
    expect(list[0]).not.toContain('-');
    expect(list[1]).toContain('owed');
  });

  it('should keep the sign on a history that is not a loan', () => {
    render([entry(1, '2026-10-01', -250)]);

    expect(rows()[0]).toContain('-$250.00');
    expect(rows()[0]).not.toContain('owed');
  });
});
