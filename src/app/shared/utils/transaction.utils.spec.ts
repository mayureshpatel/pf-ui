import { describe, it, expect, vi } from 'vitest';
import { fromLocalDateString, toLocalDateString } from './transaction.utils';

describe('toLocalDateString', () => {
  it("should read the Date's local getters directly, not derive from toISOString's UTC value (PF-199)", () => {
    const date = new Date(Date.UTC(2026, 2, 14, 15, 30, 0));
    vi.spyOn(date, 'getFullYear').mockReturnValue(2026);
    vi.spyOn(date, 'getMonth').mockReturnValue(2);
    vi.spyOn(date, 'getDate').mockReturnValue(15);

    const result = toLocalDateString(date);

    expect(result).toBe('2026-03-15');
  });

  it('should pad single-digit months and days with a leading zero', () => {
    const date = new Date(2026, 0, 5);

    expect(toLocalDateString(date)).toBe('2026-01-05');
  });
});

describe('fromLocalDateString', () => {
  it(
    "bug regression: should parse a 'yyyy-MM-dd' string to local midnight, not UTC midnight " +
      '(reports.component.ts and date-range-filter.component.ts both round-tripped a ' +
      'toLocalDateString() result through the plain new Date(string) constructor, which always ' +
      'parses a bare date string as UTC midnight regardless of local timezone -- reformatting ' +
      'that Date through toLocalDateString() again then rolled the date back by a full day for ' +
      'any user in a negative UTC offset (the Americas), silently excluding "today"\'s own ' +
      'transactions from every reports date-range preset for its entire duration in production, ' +
      'confirmed live)',
    () => {
      const result = fromLocalDateString('2026-09-11');

      expect(result.getFullYear()).toBe(2026);
      expect(result.getMonth()).toBe(8);
      expect(result.getDate()).toBe(11);
    },
  );

  it('should round-trip through toLocalDateString unchanged', () => {
    const original = '2026-01-05';

    const result = toLocalDateString(fromLocalDateString(original));

    expect(result).toBe(original);
  });
});
