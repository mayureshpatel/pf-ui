import { Merchant, MerchantListFilter, TransactionDescription } from '@models/merchant.model';

/**
 * The second line of a merchant row: "City, ST", just one of them, or "No location".
 * @param merchant the merchant to describe.
 * @returns the location text.
 */
/** What `locationLabel` says when a merchant has neither city nor state. */
export const NO_LOCATION = 'No location';

export function locationLabel(merchant: Merchant): string {
  const parts: string[] = [merchant.city, merchant.state]
    .map((part: string | null): string => (part ?? '').trim())
    .filter((part: string): boolean => part.length > 0);
  return parts.length > 0 ? parts.join(', ') : NO_LOCATION;
}

const COUNT_FORMAT: Intl.NumberFormat = new Intl.NumberFormat('en-US');

/**
 * A count with thousands separators, e.g. 1,234, so long lists read the same everywhere (PF-987).
 * @param count the count.
 * @returns the formatted count.
 */
export function formatCount(count: number): string {
  return COUNT_FORMAT.format(count);
}

/**
 * A count and its noun, singular at one.
 * @param count the number.
 * @param noun the singular noun.
 * @returns "1 rule", "12 rules" or "1,204 transactions".
 */
export function countLabel(count: number, noun: string): string {
  return `${COUNT_FORMAT.format(count)} ${count === 1 ? noun : `${noun}s`}`;
}

/**
 * What a merchant row says about the merchant's work (PF-986): its link, rule and transaction
 * counts, leaving out each one that is zero so an untouched merchant reads blank, not "No links".
 * @param merchant the merchant from the list.
 * @returns the non-zero counts in that order, each in words.
 */
export function merchantCounts(merchant: Merchant): string[] {
  const counts: [number, string][] = [
    [merchant.linkCount ?? 0, 'link'],
    [merchant.ruleCount ?? 0, 'rule'],
    [merchant.transactionCount ?? 0, 'transaction'],
  ];
  return counts.filter(([count]) => count > 0).map(([count, noun]) => countLabel(count, noun));
}

/**
 * The merchant total shown above the list.
 * @param count the number of merchants.
 * @returns "1 merchant" or "N merchants".
 */
export function merchantCountLabel(count: number): string {
  return countLabel(count, 'merchant');
}

/**
 * The count above a searched or filtered merchant list.
 * @param shown how many merchants the search or filter keeps.
 * @param all how many merchants there are in all.
 * @returns "41 of 344 merchants", or "1 of 1 merchant".
 */
export function narrowedCountLabel(shown: number, all: number): string {
  return `${COUNT_FORMAT.format(shown)} of ${merchantCountLabel(all)}`;
}

/** A filter chip above the merchant list (PF-986): its label and what an empty result says. */
export interface MerchantFilterOption {
  filter: MerchantListFilter;
  label: string;
  /** Shown when the filter keeps no merchants and no search narrows it further. */
  empty: string;
}

/** The merchant list's filter chips, in order. */
export const MERCHANT_FILTERS: readonly MerchantFilterOption[] = [
  { filter: 'NO_LINKS', label: 'No links', empty: 'Every merchant has a linked description.' },
  { filter: 'NO_RULES', label: 'No rules', empty: 'Every merchant has a rule.' },
  { filter: 'SIMILAR_NAMES', label: 'Similar names', empty: 'No merchant names look alike.' },
];

/**
 * The overview sentence about transaction descriptions not yet linked to a merchant.
 * @param count how many descriptions are unlinked.
 * @returns the sentence, or the all-linked message at zero.
 */
export function unlinkedLabel(count: number): string {
  if (count === 0) {
    return 'Every transaction description is linked.';
  }
  return count === 1
    ? "1 transaction description isn't linked to a merchant."
    : `${COUNT_FORMAT.format(count)} transaction descriptions aren't linked to a merchant.`;
}

/**
 * Whether linking a description to the target merchant would move it away from another merchant.
 * @param row the picker row.
 * @param targetId the merchant being linked to, or null when none is chosen yet.
 * @returns true when the description is already linked to a different merchant.
 */
export function isMovingLink(row: TransactionDescription, targetId: number | null): boolean {
  return row.merchantId !== null && row.merchantId !== targetId;
}

/** The most descriptions one bulk-link request may carry (the API's limit). */
export const BULK_LINK_LIMIT = 500;

/**
 * Splits a list into consecutive groups of at most `size`.
 * @param items the list to split.
 * @param size the largest group size.
 * @returns the groups, in order; an empty list gives no groups.
 */
export function chunk<T>(items: readonly T[], size: number): T[][] {
  const groups: T[][] = [];
  for (let start = 0; start < items.length; start += size) {
    groups.push(items.slice(start, start + size));
  }
  return groups;
}
