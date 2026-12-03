export type LoanState = 'owed' | 'credit';

export interface LoanPosition {
  readonly amount: number;
  readonly state: LoanState;
}

export function loanPositionFromAccount(currentBalance: number): LoanPosition {
  return { amount: Math.abs(currentBalance), state: currentBalance > 0 ? 'credit' : 'owed' };
}

export function loanPositionFromSnapshot(balance: number): LoanPosition {
  return { amount: Math.abs(balance), state: balance < 0 ? 'credit' : 'owed' };
}
