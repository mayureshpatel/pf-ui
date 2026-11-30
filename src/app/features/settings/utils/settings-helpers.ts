import { Params } from '@angular/router';
import { CategoryRule } from '@models/category-rule.model';
import { MerchantRule } from '@models/merchant-rule.model';
import { Tag } from '@models/tag.model';

export type SettingsSection = 'appearance' | 'rules' | 'tags';

const SECTIONS: SettingsSection[] = ['appearance', 'rules', 'tags'];
export const MOVED_MERCHANT_RULES_SECTION = 'merchant-rules';
const MAX_KEYWORD_LENGTH = 255;
export const MAX_KEYWORDS = 20;

export const SECTION_TITLES: Record<SettingsSection, string> = {
  appearance: 'Appearance',
  rules: 'Category rules',
  tags: 'Tags',
};

export const isKnownSection = (value: unknown): value is SettingsSection =>
  SECTIONS.includes(value as SettingsSection);

export function sectionFromParam(value: unknown): SettingsSection {
  const first: unknown = Array.isArray(value) ? value[0] : value;
  return SECTIONS.includes(first as SettingsSection) ? (first as SettingsSection) : 'rules';
}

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

export function sortTags(tags: Tag[]): Tag[] {
  return [...tags].sort(
    (a: Tag, b: Tag) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) || a.id - b.id,
  );
}

export function filterTags(tags: Tag[], term: string): Tag[] {
  const needle: string = term.trim().toLowerCase();
  return needle === ''
    ? tags
    : tags.filter((tag: Tag): boolean => tag.name.toLowerCase().includes(needle));
}

export const tagTransactionsQuery = (tag: Tag): Params => ({
  tagId: String(tag.id),
  period: 'all',
});

const DARK_TEXT = '#1c1917';
const LIGHT_TEXT = '#ffffff';

const channel = (value: number): number => {
  const c: number = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

const luminance = (hex: string): number =>
  0.2126 * channel(parseInt(hex.slice(0, 2), 16)) +
  0.7152 * channel(parseInt(hex.slice(2, 4), 16)) +
  0.0722 * channel(parseInt(hex.slice(4, 6), 16));

export function readableTextColor(color: string | null | undefined): string {
  const hex: string = (color ?? '').replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return LIGHT_TEXT;
  const l: number = luminance(hex);
  const withWhite: number = 1.05 / (l + 0.05);
  const withDark: number = (l + 0.05) / (luminance(DARK_TEXT.slice(1)) + 0.05);
  return withDark > withWhite ? DARK_TEXT : LIGHT_TEXT;
}

export const DEFAULT_TAG_COLOR = '#94a3b8';

export function normalizeHex(color: string | null | undefined): string {
  const hex: string = (color ?? '').replace('#', '');
  if (/^[0-9a-fA-F]{3}$/.test(hex)) return [...hex].map((c: string): string => c + c).join('');
  return /^[0-9a-fA-F]{6}$/.test(hex) ? hex : '';
}
