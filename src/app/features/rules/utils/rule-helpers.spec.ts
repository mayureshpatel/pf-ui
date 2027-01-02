import { Category } from '@models/category.model';
import { CategoryRule } from '@models/category-rule.model';
import { Merchant } from '@models/merchant.model';
import { MerchantRule } from '@models/merchant-rule.model';
import {
  amountLimitText,
  amountRangeError,
  filterMerchantRules,
  filterRules,
  joinKeywords,
  keywordTooLong,
  parseKeywords,
  ruleKeywordsText,
  sortRules,
} from './rule-helpers';

const rule = (id: number, priority: number, keywords: string[], category = 'Food'): CategoryRule =>
  ({
    id,
    userId: 1,
    keywords,
    matchType: 'OR',
    priority,
    category: { id: 5, name: category } as Category,
    minAmount: null,
    maxAmount: null,
  }) as CategoryRule;
const merchantRule = (id: number, keywords: string[], merchant: string | null): MerchantRule => ({
  id,
  userId: 1,
  keywords,
  matchType: 'OR',
  priority: 0,
  merchant: merchant ? ({ id: 9, userId: 1, name: merchant } as Merchant) : null,
  minAmount: null,
  maxAmount: null,
});

describe('rule helpers', () => {
  describe('keywords', () => {
    it('should split, trim, drop blanks and exact duplicates, keeping order', () => {
      expect(parseKeywords(' a, b ,, c,a ')).toEqual(['a', 'b', 'c']);
      expect(parseKeywords(',, ,')).toEqual([]);
      expect(parseKeywords('net flix, spotify')).toEqual(['net flix', 'spotify']);
    });

    it('should round trip through join', () => {
      const keywords = ['netflix', 'spotify premium'];

      expect(joinKeywords(keywords)).toBe('netflix, spotify premium');
      expect(parseKeywords(joinKeywords(keywords))).toEqual(keywords);
    });

    it('should flag a keyword over 255 characters', () => {
      expect(keywordTooLong(['a'.repeat(255)])).toBe(false);
      expect(keywordTooLong(['ok', 'a'.repeat(256)])).toBe(true);
    });
  });

  describe('rules', () => {
    it('should sort by priority descending, then id, without mutating the input', () => {
      const input = [rule(3, 1, ['c']), rule(1, 5, ['a']), rule(2, 5, ['b'])];

      const sorted = sortRules(input);

      expect(sorted.map((r) => r.id)).toEqual([1, 2, 3]);
      expect(input.map((r) => r.id)).toEqual([3, 1, 2]);
    });

    it('should filter by keyword or category name, case-insensitively', () => {
      const rules = [rule(1, 0, ['Netflix'], 'Streaming'), rule(2, 0, ['shell'], 'Gas')];

      expect(filterRules(rules, 'netf').map((r) => r.id)).toEqual([1]);
      expect(filterRules(rules, 'GAS').map((r) => r.id)).toEqual([2]);
      expect(filterRules(rules, '  ')).toHaveLength(2);
      expect(filterRules(rules, 'zzz')).toEqual([]);
    });

    it('should sort merchant rules by priority as well', () => {
      expect(
        sortRules([
          merchantRule(2, ['b'], 'B'),
          { ...merchantRule(1, ['a'], 'A'), priority: 4 },
        ]).map((r) => r.id),
      ).toEqual([1, 2]);
    });

    it('should filter merchant rules by keyword or merchant name, case-insensitively', () => {
      const rules = [merchantRule(1, ['kroger'], 'Kroger Fuel'), merchantRule(2, ['shell'], null)];

      expect(filterMerchantRules(rules, 'FUEL').map((r) => r.id)).toEqual([1]);
      expect(filterMerchantRules(rules, 'she').map((r) => r.id)).toEqual([2]);
      expect(filterMerchantRules(rules, ' ')).toHaveLength(2);
      expect(filterMerchantRules(rules, 'zzz')).toEqual([]);
    });

    it('should name a rule by its keywords without saying how they combine', () => {
      expect(ruleKeywordsText(['kroger'])).toBe('a rule with keyword "kroger"');
      expect(ruleKeywordsText(['kroger', '431'])).toBe('a rule with keywords "kroger", "431"');
    });

    it('should word the amount limits', () => {
      expect(amountLimitText(50, null)).toBe('$50 or more');
      expect(amountLimitText(null, 200)).toBe('up to $200');
      expect(amountLimitText(50, 200)).toBe('$50 to $200');
      expect(amountLimitText(null, null)).toBe('');
      expect(amountLimitText(50.5, null)).toBe('$50.50 or more');
      expect(amountLimitText(0, 10)).toBe('$0 to $10');
    });

    it('should report a minimum above the maximum', () => {
      expect(amountRangeError(10, 5)).toBe("The minimum can't be more than the maximum.");
      expect(amountRangeError(5, 5)).toBeNull();
      expect(amountRangeError(null, 5)).toBeNull();
      expect(amountRangeError(5, null)).toBeNull();
    });
  });
});
