import { Merchant, MerchantListFilter, TransactionDescription } from '@models/merchant.model';

export const NO_LOCATION = 'No location';

export function locationLabel(merchant: Merchant): string {
  const parts: string[] = [merchant.city, merchant.state]
    .map((part: string | null): string => (part ?? '').trim())
    .filter((part: string): boolean => part.length > 0);
  return parts.length > 0 ? parts.join(', ') : NO_LOCATION;
}

const COUNT_FORMAT: Intl.NumberFormat = new Intl.NumberFormat('en-US');

export function formatCount(count: number): string {
  return COUNT_FORMAT.format(count);
}

export function countLabel(count: number, noun: string): string {
  return `${COUNT_FORMAT.format(count)} ${count === 1 ? noun : `${noun}s`}`;
}

export function merchantCounts(merchant: Merchant): string[] {
  const counts: [number, string][] = [
    [merchant.linkCount ?? 0, 'link'],
    [merchant.ruleCount ?? 0, 'rule'],
    [merchant.transactionCount ?? 0, 'transaction'],
  ];
  return counts.filter(([count]) => count > 0).map(([count, noun]) => countLabel(count, noun));
}

export function merchantCountLabel(count: number): string {
  return countLabel(count, 'merchant');
}

export function narrowedCountLabel(shown: number, all: number): string {
  return `${COUNT_FORMAT.format(shown)} of ${merchantCountLabel(all)}`;
}

export interface MerchantFilterOption {
  filter: MerchantListFilter;
  label: string;
  empty: string;
}

export const MERCHANT_FILTERS: readonly MerchantFilterOption[] = [
  { filter: 'NO_LINKS', label: 'No links', empty: 'Every merchant has a linked description.' },
  { filter: 'NO_RULES', label: 'No rules', empty: 'Every merchant has a rule.' },
  { filter: 'SIMILAR_NAMES', label: 'Similar names', empty: 'No merchant names look alike.' },
];

export function unlinkedLabel(count: number): string {
  if (count === 0) {
    return 'Every transaction description is linked.';
  }
  return count === 1
    ? "1 transaction description isn't linked to a merchant."
    : `${COUNT_FORMAT.format(count)} transaction descriptions aren't linked to a merchant.`;
}

export function isMovingLink(row: TransactionDescription, targetId: number | null): boolean {
  return row.merchantId !== null && row.merchantId !== targetId;
}

export const BULK_LINK_LIMIT = 500;

export function chunk<T>(items: readonly T[], size: number): T[][] {
  const groups: T[][] = [];
  for (let start = 0; start < items.length; start += size) {
    groups.push(items.slice(start, start + size));
  }
  return groups;
}

const MIN_PARTIAL_LENGTH = 3;

export function nameWords(name: string): string[] {
  return name
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word: string): boolean => word.length > 0);
}

function isAbbreviation(shorter: string, longer: string): boolean {
  if (shorter.length >= longer.length || shorter[0] !== longer[0]) return false;
  let next = 1;
  for (let i = 1; i < longer.length && next < shorter.length; i++) {
    if (longer[i] === shorter[next]) next++;
  }
  return next === shorter.length;
}

export function wordsFit(first: string, second: string): boolean {
  if (first === second) return true;
  if (Math.min(first.length, second.length) < MIN_PARTIAL_LENGTH) return false;
  if (first.startsWith(second) || second.startsWith(first)) return true;
  return first.length < second.length
    ? isAbbreviation(first, second)
    : isAbbreviation(second, first);
}

export function sharesNameWord(groupName: string, merchantName: string): boolean {
  const merchant: string[] = nameWords(merchantName);
  return nameWords(groupName).some((word: string): boolean =>
    merchant.some((own: string): boolean => wordsFit(word, own)),
  );
}

export function similarLabel(keys: readonly string[], names: ReadonlyMap<string, string>): string {
  if (keys.length === 0) return '';
  const first: string = names.get(keys[0]) ?? keys[0].toUpperCase();
  return keys.length === 1 ? `Like ${first}` : `Like ${first} +${keys.length - 1}`;
}
