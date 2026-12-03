import { loanPositionFromAccount, loanPositionFromSnapshot } from './loan-balance';

describe('loanPositionFromAccount', () => {
  it('should read a negative account balance as the amount still owed', () => {
    expect(loanPositionFromAccount(-25358)).toEqual({ amount: 25358, state: 'owed' });
  });

  it('should read a positive account balance as a credit', () => {
    expect(loanPositionFromAccount(120)).toEqual({ amount: 120, state: 'credit' });
  });

  it('should read a zero balance as nothing owed', () => {
    expect(loanPositionFromAccount(0)).toEqual({ amount: 0, state: 'owed' });
  });
});

describe('loanPositionFromSnapshot', () => {
  it('should read a positive snapshot as the amount still owed', () => {
    expect(loanPositionFromSnapshot(25358)).toEqual({ amount: 25358, state: 'owed' });
  });

  it('should read a negative snapshot as a credit', () => {
    expect(loanPositionFromSnapshot(-120)).toEqual({ amount: 120, state: 'credit' });
  });

  it('should read a zero snapshot as nothing owed', () => {
    expect(loanPositionFromSnapshot(0)).toEqual({ amount: 0, state: 'owed' });
  });
});
