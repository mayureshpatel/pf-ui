import { formatDate } from '@angular/common';
import { Transaction } from '@models/transaction.model';
import { FormatCurrencyPipe } from '@shared/pipes/format-currency.pipe';

export function transactionLabel(txn: Transaction): string {
  const name: string = txn.merchant?.name ?? txn.description;
  const amount: string = new FormatCurrencyPipe().transform(txn.amount);
  return `${name}, ${amount} on ${formatDate(txn.date.substring(0, 10), 'MMM d, y', 'en-US')}`;
}
