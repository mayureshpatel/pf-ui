import { MatchType, RuleDraft } from '@models/category-rule.model';
import { Merchant } from '@models/merchant.model';

export interface MerchantRule {
  id: number;
  userId: number;
  keywords: string[];
  matchType: MatchType;
  priority: number;
  merchant: Merchant | null;
  minAmount: number | null;
  maxAmount: number | null;
  matchedDescriptionCount?: number | null;
  matchedTransactionCount?: number | null;
  losses?: MerchantRuleOverlap[] | null;
}

export interface MerchantRuleCreateRequest {
  merchantId: number;
  keywords: string[];
  matchType?: MatchType;
  priority?: number;
  minAmount?: number | null;
  maxAmount?: number | null;
}

export interface MerchantRuleNewMerchantRequest extends Omit<
  MerchantRuleCreateRequest,
  'merchantId'
> {
  newMerchantName: string;
}

export interface MerchantRuleUpdateRequest extends MerchantRuleCreateRequest {
  id: number;
}

export type MerchantRuleVerdict =
  'WILL_ASSIGN' | 'LOSES_TO_OTHER_RULE' | 'ALREADY_HAS_MERCHANT' | 'LINKED';

export interface MerchantRuleRef {
  id: number;
  keywords: string[];
  merchantName: string | null;
  priority: number;
}

export interface MerchantRuleMatchRow {
  transactionId: number;
  date: string;
  description: string;
  amount: number;
  accountName: string | null;
  currentMerchant: Merchant | null;
  verdict: MerchantRuleVerdict;
  otherRules: MerchantRuleRef[];
  winningRule: MerchantRuleRef | null;
}

export interface MerchantRuleMatchPreview {
  targetMerchantName: string | null;
  totalMatches: number;
  willAssignCount: number;
  losesToOtherRuleCount: number;
  alreadyHasMerchantCount: number;
  linkedCount: number;
  truncated: boolean;
  rows: MerchantRuleMatchRow[];
  willAssignIds?: number[];
  overlaps?: MerchantRuleOverlap[];
}

export type MerchantRuleOverlapOutcome = 'THIS_RULE_WINS' | 'OTHER_WINS';

export type MerchantRuleOverlapReason = 'LINK' | 'HIGHER_PRIORITY' | 'LONGER_KEYWORDS' | 'LOWER_ID';

export interface MerchantRuleOverlap {
  outcome: MerchantRuleOverlapOutcome;
  reason: MerchantRuleOverlapReason;
  merchantId: number;
  merchantName: string;
  rule: MerchantRuleRef | null;
  descriptionCount: number;
  transactionCount: number;
  descriptions: string[];
}

export interface MerchantRuleCoverage {
  merchantId: number;
  coveredDescriptions: string[];
  rules: MerchantRuleRef[];
}

export interface MerchantRuleChangePreview {
  transactionId: number;
  date: string;
  description: string;
  amount: number;
  accountName: string | null;
  merchant: Merchant | null;
  rule: MerchantRuleRef | null;
}

export interface MerchantRuleDraft extends RuleDraft {
  merchantId: number | null;
}

export interface MerchantRuleApplyRule {
  merchantId?: number | null;
  newMerchantName?: string | null;
  keywords: string[];
  matchType?: MatchType;
  priority?: number;
  minAmount?: number | null;
  maxAmount?: number | null;
}

export interface MerchantRuleApplyRequest {
  rule: MerchantRuleApplyRule;
  transactionIds: number[];
}

export interface AppliedMerchantChange {
  transactionId: number;
  previousMerchantId: number | null;
}

export interface MerchantRuleApplyResult {
  ruleId: number;
  merchantId: number;
  changes: AppliedMerchantChange[];
}
