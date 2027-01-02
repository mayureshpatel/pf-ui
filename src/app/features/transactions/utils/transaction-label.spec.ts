import { Transaction } from '@models/transaction.model';
import { transactionLabel } from './transaction-label';

describe('transactionLabel', () => {
  const txn = { description: 'CORNER SHOP 12', amount: 5, date: '2026-01-05' } as Transaction;

  it('should name a transaction by its description, amount and date', () => {
    expect(transactionLabel(txn)).toBe('CORNER SHOP 12, $5.00 on Jan 5, 2026');
  });

  it('should use the merchant when there is one', () => {
    const merchant = { id: 1, name: 'Corner Shop' } as Transaction['merchant'];

    expect(transactionLabel({ ...txn, merchant })).toBe('Corner Shop, $5.00 on Jan 5, 2026');
  });
});
