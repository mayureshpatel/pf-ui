import { MerchantRuleApplyRequest, MerchantRuleApplyResult } from './merchant-rule.model';
import { Category } from '@models/category.model';

export type MatchType = 'AND' | 'OR';

export interface CategoryRule {
  id: number;
  userId: number;
  keywords: string[];
  matchType: MatchType;
  priority: number;
  category: Category | null;
  minAmount: number | null;
  maxAmount: number | null;
}

export interface CategoryRuleCreateRequest {
  userId: number;
  categoryId: number;
  keywords: string[];
  matchType?: MatchType;
  priority: number;
  minAmount?: number | null;
  maxAmount?: number | null;
}

export interface CategoryRuleUpdateRequest {
  id: number;
  categoryId: number;
  keywords: string[];
  matchType?: MatchType;
  priority: number;
  minAmount?: number | null;
  maxAmount?: number | null;
}

export interface RuleChangePreview {
  description: string;
  oldValue: string;
  newValue: string;
  decidedBy?: string;
}

export type RuleVerdict = 'WILL_CATEGORIZE' | 'LOSES_TO_OTHER_RULE' | 'ALREADY_CATEGORIZED';

export interface RuleRef {
  id: number;
  keywords: string[];
  categoryName: string | null;
  priority: number;
}

export interface RuleMatchRow {
  transactionId: number;
  date: string;
  description: string;
  amount: number;
  accountName: string | null;
  currentCategory: Category | null;
  verdict: RuleVerdict;
  otherRules: RuleRef[];
}

export interface RuleMatchPreview {
  totalMatches: number;
  willCategorizeCount: number;
  losesToOtherRuleCount: number;
  alreadyCategorizedCount: number;
  truncated: boolean;
  rows: RuleMatchRow[];
  willCategorizeIds?: number[];
}

export interface RuleDraft {
  ruleId: number | null;
  keywords: string[];
  matchType: MatchType;
  priority: number;
  minAmount: number | null;
  maxAmount: number | null;
}

export interface CategoryRuleApplyRequest {
  rule: CategoryRuleCreateRequest;
  transactionIds: number[];
}

export interface AppliedCategoryChange {
  transactionId: number;
  previousCategoryId: number | null;
}

export interface CategoryRuleApplyResult {
  ruleId: number;
  categoryId: number;
  changes: AppliedCategoryChange[];
  skippedTransactionIds: number[];
}

export interface RuleApplicationUndoRequest {
  category?: CategoryRuleApplyResult;
  merchant?: MerchantRuleApplyResult;
}

export interface RuleApplicationUndoResult {
  restoredCount: number;
  skippedTransactionIds: number[];
  categoryRuleDeleted: boolean;
  merchantRuleDeleted: boolean;
}

export interface CreateBothAndApplyRequest {
  category: CategoryRuleApplyRequest;
  merchant: MerchantRuleApplyRequest;
}

export interface CreateBothAndApplyResult {
  category: CategoryRuleApplyResult;
  merchant: MerchantRuleApplyResult;
}
