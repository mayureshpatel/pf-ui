import { FormatCurrencyPipe } from '@shared/pipes/format-currency.pipe';
import { FormatTransactionTypeAmountPipe } from '@shared/pipes/format-transaction-type-amount.pipe';
import { TestBed } from '@angular/core/testing';
import { Transaction, TransactionType } from '@models/transaction.model';
import { groupByDay } from './transaction-day-groups';

describe('refund display', () => {
  it('should format a refund as money in', () => {
    TestBed.configureTestingModule({ providers: [FormatCurrencyPipe] });
    const pipe = TestBed.runInInjectionContext(() => new FormatTransactionTypeAmountPipe());

    expect(pipe.transform(50, TransactionType.REFUND)).toBe('+$50.00');
  });

  it('should add a refund to the day net', () => {
    const refund = {
      id: 1,
      amount: 50,
      date: '2026-12-01T00:00:00Z',
      type: TransactionType.REFUND,
    } as unknown as Transaction;

    const groups = groupByDay([refund], { today: new Date(2026, 11, 8), page: 0, pageCount: 1 });

    expect(groups[0].net).toBe(50);
  });
});
