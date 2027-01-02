import { CategoryRule } from '@models/category-rule.model';
import { MerchantRule } from '@models/merchant-rule.model';

const MAX_KEYWORD_LENGTH = 255;
export const MAX_KEYWORDS = 20;

export function parseKeywords(input: string): string[] {
  const seen = new Set<string>();
  return input
    .split(',')
    .map((keyword: string): string => keyword.trim())
    .filter((keyword: string): boolean => {
      if (keyword === '' || seen.has(keyword)) return false;
      seen.add(keyword);
      return true;
    });
}

export const joinKeywords = (keywords: string[]): string => keywords.join(', ');

export const keywordTooLong = (keywords: string[]): boolean =>
  keywords.some((keyword: string): boolean => keyword.length > MAX_KEYWORD_LENGTH);

export function sortRules<T extends { id: number; priority: number }>(rules: T[]): T[] {
  return [...rules].sort((a: T, b: T) => b.priority - a.priority || a.id - b.id);
}

function filterByTerm<T extends { keywords: string[] }>(
  rules: T[],
  term: string,
  targetName: (rule: T) => string | undefined,
): T[] {
  const needle: string = term.trim().toLowerCase();
  if (needle === '') return rules;
  return rules.filter(
    (rule: T): boolean =>
      targetName(rule)?.toLowerCase().includes(needle) ||
      rule.keywords.some((keyword: string): boolean => keyword.toLowerCase().includes(needle)),
  );
}

export function filterRules(rules: CategoryRule[], term: string): CategoryRule[] {
  return filterByTerm(rules, term, (rule: CategoryRule) => rule.category?.name);
}

export function filterMerchantRules(rules: MerchantRule[], term: string): MerchantRule[] {
  return filterByTerm(rules, term, (rule: MerchantRule) => rule.merchant?.name);
}

export function ruleKeywordsText(keywords: string[]): string {
  const quoted: string = keywords.map((k: string): string => `"${k}"`).join(', ');
  return `a rule with ${keywords.length === 1 ? 'keyword' : 'keywords'} ${quoted}`;
}

const dollars = (value: number): string =>
  Number.isInteger(value) ? `$${value}` : `$${value.toFixed(2)}`;

export function amountLimitText(min: number | null, max: number | null): string {
  if (min !== null && max !== null) return `${dollars(min)} to ${dollars(max)}`;
  if (min !== null) return `${dollars(min)} or more`;
  if (max !== null) return `up to ${dollars(max)}`;
  return '';
}

export function amountRangeError(min: number | null, max: number | null): string | null {
  return min !== null && max !== null && min > max
    ? "The minimum can't be more than the maximum."
    : null;
}
