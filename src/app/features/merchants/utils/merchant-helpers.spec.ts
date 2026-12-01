import { Merchant, TransactionDescription } from '@models/merchant.model';
import {
  BULK_LINK_LIMIT,
  chunk,
  countLabel,
  isMovingLink,
  locationLabel,
  MERCHANT_FILTERS,
  merchantCountLabel,
  merchantCounts,
  nameWords,
  narrowedCountLabel,
  sharesNameWord,
  similarLabel,
  unlinkedLabel,
  wordsFit,
} from './merchant-helpers';
import cases from './merchant-name-matching.json';

const merchant = (city: string | null, state: string | null): Merchant =>
  ({
    id: 1,
    userId: 1,
    name: 'Amazon',
    city,
    state,
    postalCode: null,
    country: null,
    linkCount: 0,
  }) as Merchant;

const row = (merchantId: number | null): TransactionDescription => ({
  description: 'AMZN MKTP',
  transactionCount: 4,
  merchantId,
  merchantName: merchantId === null ? null : 'Amazon',
});

describe('merchant helpers', () => {
  describe('locationLabel', () => {
    it('should join city and state', () => {
      expect(locationLabel(merchant('Seattle', 'WA'))).toBe('Seattle, WA');
    });

    it('should show just the city or just the state', () => {
      expect(locationLabel(merchant('Seattle', null))).toBe('Seattle');
      expect(locationLabel(merchant(null, 'WA'))).toBe('WA');
    });

    it('should say No location when neither is given or both are blank', () => {
      expect(locationLabel(merchant(null, null))).toBe('No location');
      expect(locationLabel(merchant('  ', ''))).toBe('No location');
    });
  });

  describe('countLabel', () => {
    it('should use the singular at one and group thousands', () => {
      expect(countLabel(1, 'link')).toBe('1 link');
      expect(countLabel(12, 'rule')).toBe('12 rules');
      expect(countLabel(1204, 'transaction')).toBe('1,204 transactions');
    });
  });

  describe('merchantCounts', () => {
    it('should list the non-zero link, rule and transaction counts in that order', () => {
      const kroger = { ...merchant(null, null), linkCount: 3, ruleCount: 1, transactionCount: 140 };

      expect(merchantCounts(kroger)).toEqual(['3 links', '1 rule', '140 transactions']);
    });

    it('should leave out zero and missing counts, so an untouched merchant has none', () => {
      expect(merchantCounts({ ...merchant(null, null), ruleCount: 2 })).toEqual(['2 rules']);
      expect(merchantCounts(merchant(null, null))).toEqual([]);
    });
  });

  describe('merchantCountLabel', () => {
    it('should handle one and many', () => {
      expect(merchantCountLabel(1)).toBe('1 merchant');
      expect(merchantCountLabel(312)).toBe('312 merchants');
    });
  });

  describe('narrowedCountLabel', () => {
    it('should say how many of all the merchants are shown', () => {
      expect(narrowedCountLabel(41, 344)).toBe('41 of 344 merchants');
      expect(narrowedCountLabel(0, 1)).toBe('0 of 1 merchant');
    });
  });

  describe('MERCHANT_FILTERS', () => {
    it('should offer No links, No rules and Similar names, in that order', () => {
      expect(MERCHANT_FILTERS.map((option) => option.label)).toEqual([
        'No links',
        'No rules',
        'Similar names',
      ]);
    });
  });

  describe('unlinkedLabel', () => {
    it('should say every description is linked at zero', () => {
      expect(unlinkedLabel(0)).toBe('Every transaction description is linked.');
    });

    it('should handle one and many', () => {
      expect(unlinkedLabel(1)).toBe("1 transaction description isn't linked to a merchant.");
      expect(unlinkedLabel(47)).toBe("47 transaction descriptions aren't linked to a merchant.");
    });

    it('should separate thousands', () => {
      expect(unlinkedLabel(1234)).toBe(
        "1,234 transaction descriptions aren't linked to a merchant.",
      );
    });
  });

  describe('isMovingLink', () => {
    it('should be false for an unlinked description', () => {
      expect(isMovingLink(row(null), 5)).toBe(false);
    });

    it('should be false when already linked to the target merchant', () => {
      expect(isMovingLink(row(5), 5)).toBe(false);
    });

    it('should be true when linked to a different merchant', () => {
      expect(isMovingLink(row(7), 5)).toBe(true);
    });

    it('should be true for a linked description when no target is chosen yet', () => {
      expect(isMovingLink(row(7), null)).toBe(true);
    });
  });

  describe('chunk', () => {
    it('should split a list into groups of at most the size, in order', () => {
      expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    });

    it('should give no groups for an empty list', () => {
      expect(chunk([], 500)).toEqual([]);
    });

    it('should keep a list at the limit in one group', () => {
      expect(
        chunk(
          Array.from({ length: BULK_LINK_LIMIT }, (_, i) => i),
          BULK_LINK_LIMIT,
        ),
      ).toHaveLength(1);
    });
  });

  describe('cases shared with the server', () => {
    it.each(cases.words)('should split $name into words', ({ name, words }) => {
      expect(nameWords(name)).toEqual(words);
    });

    it.each(cases.fits)('should fit $first and $second: $fits', ({ first, second, fits }) => {
      expect(wordsFit(first, second)).toBe(fits);
    });

    it.each(cases.shares)(
      'should find a word $group shares with $merchant: $shares',
      ({ group, merchant, shares }) => {
        expect(sharesNameWord(group, merchant)).toBe(shares);
      },
    );
  });

  describe('sharesNameWord', () => {
    it('should match whole words, prefixes and abbreviations like the server does', () => {
      expect(sharesNameWord('KROGER FUEL CTR', 'Kroger')).toBe(true);
      expect(sharesNameWord('AMZN MKTP', 'Amazon')).toBe(true);
      expect(sharesNameWord('WAL-MART #12', 'Walmart Supercenter')).toBe(true);
    });

    it('should not match names with no word in common or only short fragments', () => {
      expect(sharesNameWord('CFA CATERING', 'Chick-fil-A')).toBe(false);
      expect(sharesNameWord('SQ *BLUE BOTTLE', 'Starbucks')).toBe(false);
      expect(sharesNameWord('AB 12', 'Abercrombie')).toBe(false);
    });
  });

  describe('similarLabel', () => {
    const names = new Map<string, string>([['kroger', 'KROGER']]);

    it('should name the first look-alike and count the rest', () => {
      expect(similarLabel(['kroger'], names)).toBe('Like KROGER');
      expect(similarLabel(['kroger', 'kroger fuel ctr', 'kroger pharmacy'], names)).toBe(
        'Like KROGER +2',
      );
    });

    it('should fall back to the key when that group is not loaded, and say nothing without any', () => {
      expect(similarLabel(['kroger fuel ctr'], names)).toBe('Like KROGER FUEL CTR');
      expect(similarLabel([], names)).toBe('');
    });
  });
});
