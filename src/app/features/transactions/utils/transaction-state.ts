import { TransactionState } from '@models/transaction.model';

function canonical(state: TransactionState): string {
  return JSON.stringify(state, (_key: string, value: unknown): unknown => {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return value;
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)),
    );
  });
}

export function isSameTransactionState(a: TransactionState, b: TransactionState): boolean {
  return canonical(a) === canonical(b);
}
