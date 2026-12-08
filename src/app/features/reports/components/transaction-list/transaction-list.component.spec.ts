import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PageResponse } from '@models/transaction.model';
import { ExploreTransaction } from '../../models/reports.model';
import { TransactionListComponent } from './transaction-list.component';

const tx = (id: number, over: Partial<ExploreTransaction> = {}): ExploreTransaction => ({
  id,
  date: '2026-10-18',
  description: 'WHOLEFDS ROSWELL',
  merchantName: 'Whole Foods',
  accountName: 'Capital One',
  categoryName: 'Groceries',
  amount: 84.12,
  type: 'EXPENSE',
  ...over,
});
const page = (
  items: ExploreTransaction[],
  number = 0,
  totalPages = 3,
): PageResponse<ExploreTransaction> => ({
  content: items,
  page: { totalElements: 50, totalPages, number, size: 20 },
});

describe('TransactionListComponent', () => {
  let fixture: ComponentFixture<TransactionListComponent>;

  function render(
    p: PageResponse<ExploreTransaction> | null,
    linkable: { ok: boolean; reason?: string } = { ok: true },
    loading = false,
  ): void {
    fixture.componentRef.setInput('page', p);
    fixture.componentRef.setInput('linkable', linkable);
    fixture.componentRef.setInput('loading', loading);
    fixture.detectChanges();
  }

  const button = (text: string): HTMLButtonElement | undefined =>
    (Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[]).find(
      (b) => b.textContent?.includes(text),
    );

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [TransactionListComponent] });
    fixture = TestBed.createComponent(TransactionListComponent);
  });

  it('should show a refund with a minus sign and a Refund label', () => {
    render({
      content: [tx(1, { amount: 50, type: 'REFUND' })],
      page: { size: 25, number: 0, totalElements: 1, totalPages: 1 },
    } as unknown as PageResponse<ExploreTransaction>);

    const cells: string = fixture.nativeElement.textContent.replace(/\s+/g, ' ');
    expect(cells).toContain('-$50.00');
    expect(cells).toContain('Refund');
  });

  it('should list transactions with merchant, account and amount', () => {
    render(
      page([
        tx(1),
        tx(2, { merchantName: null, description: 'MYSTERY', amount: 5, type: 'INCOME' }),
      ]),
    );

    const text = fixture.nativeElement.textContent.replace(/\s+/g, ' ');
    expect(fixture.nativeElement.querySelectorAll('tbody tr')).toHaveLength(2);
    expect(text).toContain('Whole Foods');
    expect(text).toContain('WHOLEFDS ROSWELL');
    expect(text).toContain('Capital One');
    expect(text).toContain('$84.12');
    expect(text).toContain('MYSTERY');
    expect(text).toContain('Oct 18, 2026');
  });

  it('should page', () => {
    const pages: number[] = [];
    fixture.componentInstance.pageChange.subscribe((n: number) => pages.push(n));
    render(page([tx(1)], 1, 3));

    button('Next')!.click();
    button('Previous')!.click();

    expect(fixture.nativeElement.textContent).toContain('Page 2 of 3');
    expect(pages).toEqual([2, 0]);
  });

  it('should disable paging at the ends', () => {
    render(page([tx(1)], 0, 2));

    expect(button('Previous')!.disabled).toBe(true);
    expect(button('Next')!.disabled).toBe(false);
  });

  it('should hide the pager when everything fits on one page', () => {
    render(page([tx(1)], 0, 1));

    expect(button('Next')).toBeUndefined();
    expect(fixture.nativeElement.textContent).not.toContain('Page 1 of 1');
  });

  it('should say it is updating instead of fading the list while loading', () => {
    render(page([tx(1)]), { ok: true }, true);

    const root: HTMLElement = fixture.nativeElement.firstElementChild;
    document.body.appendChild(fixture.nativeElement);
    expect(getComputedStyle(root).opacity).toBe('1');
    expect(fixture.nativeElement.querySelector('[role="status"]').textContent).toContain(
      'Updating',
    );
    fixture.nativeElement.remove();
  });

  it('should open the link when the filters fit and explain when they do not', () => {
    let opened = 0;
    fixture.componentInstance.openInTransactions.subscribe(() => opened++);
    render(page([tx(1)]), { ok: true });

    button('Open in Transactions')!.click();
    render(page([tx(1)]), {
      ok: false,
      reason: "The Transactions page can't show several accounts at once.",
    });
    button('Open in Transactions')!.click();

    expect(opened).toBe(1);
    expect(button('Open in Transactions')!.disabled).toBe(true);
    expect(fixture.nativeElement.textContent).toContain("can't show several accounts at once");
  });

  it('should say when there are no transactions and mark busy while loading', () => {
    render(page([], 0, 0), { ok: true }, true);

    expect(fixture.nativeElement.textContent).toContain('No transactions');
    expect(fixture.nativeElement.querySelector('[aria-busy="true"]')).not.toBeNull();
  });

  it('should title the list as the transactions in this view', () => {
    render(page([tx(1)]));

    expect(fixture.nativeElement.querySelector('h3').textContent).toContain(
      'Transactions in this view',
    );
  });
});
