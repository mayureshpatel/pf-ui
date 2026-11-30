export type RuleKind = 'category' | 'merchant' | 'both';

export const RULE_KIND_LABELS: Record<RuleKind, string> = {
  category: 'Category rule',
  merchant: 'Merchant rule',
  both: 'Both',
};
