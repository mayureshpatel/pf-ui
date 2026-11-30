import { Account, BankName } from '@models/account.model';
import { toCents } from '@shared/utils/money.utils';

export { toCents };

export interface AccountTotals {
  assets: number;
  liabilities: number;
  netWorth: number;
}

export function accountTotals(accounts: Account[]): AccountTotals {
  let assets = 0;
  let liabilities = 0;
  for (const account of accounts) {
    if (account.type.isAsset) {
      assets += account.currentBalance;
    } else {
      liabilities += Math.abs(account.currentBalance);
    }
  }
  return {
    assets: toCents(assets),
    liabilities: toCents(liabilities),
    netWorth: toCents(assets - liabilities),
  };
}

export interface AccountGroup {
  key: 'ASSETS' | 'LIABILITIES';
  label: 'Assets' | 'Liabilities';
  subtotal: number;
  accounts: Account[];
}

const byDisplayOrder = (a: Account, b: Account): number =>
  a.type.sortOrder - b.type.sortOrder ||
  a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) ||
  a.id - b.id;

export function groupAccounts(accounts: Account[]): AccountGroup[] {
  const build = (
    key: AccountGroup['key'],
    label: AccountGroup['label'],
    members: Account[],
    subtotalOf: (members: Account[]) => number,
  ): AccountGroup | null =>
    members.length === 0
      ? null
      : {
          key,
          label,
          subtotal: toCents(subtotalOf(members)),
          accounts: [...members].sort(byDisplayOrder),
        };

  return [
    build(
      'ASSETS',
      'Assets',
      accounts.filter((a) => a.type.isAsset),
      (members) => members.reduce((sum, a) => sum + a.currentBalance, 0),
    ),
    build(
      'LIABILITIES',
      'Liabilities',
      accounts.filter((a) => !a.type.isAsset),
      (members) => -members.reduce((sum, a) => sum + Math.abs(a.currentBalance), 0),
    ),
  ].filter((group): group is AccountGroup => group !== null);
}

const BANK_LABELS: Record<BankName, string> = {
  [BankName.CAPITAL_ONE]: 'Capital One',
  [BankName.DISCOVER]: 'Discover',
  [BankName.SYNOVUS]: 'Synovus',
  [BankName.ALLY]: 'Ally savings',
  [BankName.FIDELITY_RETIREMENT]: 'Fidelity 401(k)',
  [BankName.FIDELITY_BROKERAGE]: 'Fidelity brokerage',
  [BankName.STANDARD]: 'Standard CSV',
  [BankName.UNIVERSAL]: 'Universal CSV',
};

export function bankLabel(bank: BankName | null | undefined): string {
  return bank ? (BANK_LABELS[bank] ?? '') : '';
}
