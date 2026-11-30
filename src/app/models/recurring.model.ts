import { Merchant } from '@models/merchant.model';
import { Account } from '@models/account.model';

export type RecurringFrequency = 'WEEKLY' | 'BI_WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'YEARLY';

export interface RecurringTransaction {
  id: number;
  userId: number;
  account: Account | null;
  merchant: Merchant;
  amount: number;
  frequency: RecurringFrequency;
  nextDate: string;
  active: boolean;
  lastDate?: string;
  lastChargeDate?: string | null;
  lastChargeAmount?: number | null;
  projectedNextDate?: string | null;
  overdue?: boolean;
  priceChange?: PriceChange | null;
}

export interface PriceChange {
  previousAmount: number;
  newAmount: number;
  since: string;
}

export interface DismissedPattern {
  id: number;
  patternKey: string;
  name: string;
  dismissedAt: string;
}

export interface RecurringSuggestion {
  merchant: Merchant;
  amount: number;
  frequency: RecurringFrequency;
  lastDate: string;
  nextDate: string;
  occurrenceCount: number;
  confidenceScore: number;
  accountId?: number | null;
  accountName?: string | null;
  previousAmount?: number | null;
  priceChangedOn?: string | null;
  patternKey: string;
  linkedMerchantId?: number | null;
  linkedMerchantName?: string | null;
}

export interface RecurringTransactionCreateRequest {
  userId: number;
  accountId: number;
  merchantId: number;
  amount: number;
  frequency: string;
  nextDate: string;
  active: boolean;
  lastDate?: string;
}

export interface RecurringTransactionUpdateRequest {
  id: number;
  accountId: number;
  merchantId: number;
  amount: number;
  frequency: string;
  nextDate: string;
  active: boolean;
}
