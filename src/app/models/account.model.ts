import { User } from '@models/auth.model';
import { Currency } from '@models/currency.model';

export interface Account {
  id: number;
  user: User;
  name: string;
  type: AccountType;
  currentBalance: number;
  currency: Currency;
  bank: BankName;
  version: number;
  balanceMode: BalanceMode;
  moneyIn: number | null;
  gain: number | null;
  transactionCount?: number;
  openedOn?: string | null;
}

export type BalanceMode = 'DERIVED' | 'MANUAL';

export const LOAN_TYPE_CODE = 'LOAN';

export interface AccountSnapshot {
  id: number;
  account: Account;
  snapshotDate: string;
  balance: number;
}

export interface BalanceEntryRequest {
  accountId: number;
  balance: number;
  asOfDate: string;
  version: number;
}

export interface AccountCreateRequest {
  name: string;
  type: string;
  startingBalance: number;
  currencyCode: string;
  bankName: string | null;
  balanceMode?: BalanceMode;
  openedOn?: string;
}

export interface AccountUpdateRequest {
  id: number;
  name: string;
  type: string;
  currencyCode: string;
  bankName: string | null;
  version: number;
  balanceMode?: BalanceMode;
  openedOn?: string;
}

export interface AccountReconcileRequest {
  accountId: number;
  newBalance: number;
  version: number;
}

export interface AccountType {
  code: string;
  label: string;
  isAsset: boolean;
  sortOrder: number;
  isActive: boolean;
  icon: string;
  color: string;
}

export interface AccountTypeCreateRequest {
  code: string;
  label: string;
  icon: string;
  color: string;
  isAsset: boolean;
  sortOrder: number;
  isActive: boolean;
}

export enum BankName {
  CAPITAL_ONE = 'CAPITAL_ONE',
  DISCOVER = 'DISCOVER',
  SYNOVUS = 'SYNOVUS',
  ALLY = 'ALLY',
  FIDELITY_RETIREMENT = 'FIDELITY_RETIREMENT',
  FIDELITY_BROKERAGE = 'FIDELITY_BROKERAGE',
  STANDARD = 'STANDARD',
  UNIVERSAL = 'UNIVERSAL',
}

export interface AccountSummary {
  totalAssets: number;
  totalLiabilities: number;
  netWorth: number;
}
