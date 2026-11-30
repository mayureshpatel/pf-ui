import { Merchant } from '@models/merchant.model';
import { Category } from '@models/category.model';
import { Account, BankName } from './account.model';
import { Tag } from '@models/tag.model';
import { components } from '../generated/api-types';

export interface Transaction {
  id: number;
  account: Account;
  category: Category | null;
  amount: number;
  date: string;
  description: string;
  type: TransactionType;
  merchant: Merchant | null;
  postDate?: string;
  tags: Tag[];
}

export enum TransactionType {
  INCOME = 'INCOME',
  EXPENSE = 'EXPENSE',
  TRANSFER = 'TRANSFER',
  TRANSFER_IN = 'TRANSFER_IN',
  TRANSFER_OUT = 'TRANSFER_OUT',
  ADJUSTMENT = 'ADJUSTMENT',
  CONTRIBUTION = 'CONTRIBUTION',
  EMPLOYER_CONTRIBUTION = 'EMPLOYER_CONTRIBUTION',
  EARNINGS = 'EARNINGS',
}

export interface TransactionFilter {
  accountId?: number;
  type?: TransactionType;
  description?: string;
  categoryName?: string;
  categoryId?: number;
  merchant?: string;
  minAmount?: number;
  maxAmount?: number;
  startDate?: Date;
  endDate?: Date;
  tagId?: number;
}

export interface TransactionState {
  filter: TransactionFilter;
  page: number;
  size: number;
  sort: string;
}

export interface PageRequest {
  page: number;
  size: number;
  sort?: string;
}

export interface PageResponse<T> {
  content: T[];
  page: {
    totalElements: number;
    totalPages: number;
    number: number;
    size: number;
  };
}

export interface TransferSuggestion {
  sourceTransaction: Transaction;
  targetTransaction: Transaction;
  confidenceScore: number;
}

export interface TransactionPreview {
  date: string;
  postDate: string;
  description: string;
  amount: number;
  type: TransactionType;
  suggestedCategory?: Category | null;
  suggestedMerchant?: Merchant | null;
  duplicate: boolean;
}

export type FileImportStatus = 'IMPORTED' | 'SKIPPED_ALREADY_IMPORTED' | 'FAILED';

export interface FileImportResult {
  fileName: string;
  status: FileImportStatus;
  savedCount: number;
  duplicateRowCount: number;
  error: string | null;
}

export interface TransactionDto {
  id?: number;
  account?: Account;
  category?: Category | null;
  amount: number;
  date: string;
  description: string;
  type: TransactionType;
  postDate?: string | null;
  merchant?: Merchant | null;
}

export interface SaveTransactionRequest {
  transactions: TransactionDto[];
  fileName: string;
  fileHash: string;
  accountId: number;
  merchantsReviewed?: boolean;
}

export type TransactionCreateRequest = components['schemas']['TransactionCreateRequest'];

export type TransactionUpdateRequest = components['schemas']['TransactionUpdateRequest'];

export interface TransactionFormSaveEvent {
  request: TransactionCreateRequest | TransactionUpdateRequest;
  tagIds: number[];
}

export interface BankOption {
  label: string;
  value: BankName;
  description: string;
}

export interface RuleCoverage {
  transactionId: number;
  categoryRuleCovers: boolean;
  merchantRuleCovers: boolean;
}
