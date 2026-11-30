import {
  describePeriod,
  formatRange,
  monthRange,
  previousMonthRange,
  previousRange,
} from './period-label';

describe('period-label', () => {
  describe('previousRange', () => {
    it('should return the same number of days immediately before the start', () => {
      const result = previousRange({ start: '2026-10-05', end: '2026-10-17' });

      expect(result).toEqual({ start: '2026-09-22', end: '2026-10-04' });
    });

    it('should compare a whole month with the whole prior calendar month (PF-953)', () => {
      const result = previousRange({ start: '2026-10-01', end: '2026-10-31' });

      expect(result).toEqual({ start: '2026-09-01', end: '2026-09-30' });
    });

    it('should compare month to date with the same days of the prior month (PF-953)', () => {
      const result = previousRange({ start: '2026-11-01', end: '2026-11-18' });

      expect(result).toEqual({ start: '2026-10-01', end: '2026-10-18' });
    });

    it('should compare a 30-day month with the whole of a 31-day prior month (PF-953)', () => {
      const result = previousRange({ start: '2026-09-01', end: '2026-09-30' });

      expect(result).toEqual({ start: '2026-08-01', end: '2026-08-31' });
    });

    it('should clamp the prior month end to its length (PF-953)', () => {
      const result = previousRange({ start: '2026-03-01', end: '2026-03-31' });

      expect(result).toEqual({ start: '2026-02-01', end: '2026-02-28' });
    });

    it('should compare a year-to-date range against the same dates the prior year', () => {
      const result = previousRange({ start: '2026-01-01', end: '2026-11-12' });

      expect(result).toEqual({ start: '2025-01-01', end: '2025-11-12' });
    });

    it('should compare a full calendar year against the whole prior year', () => {
      const result = previousRange({ start: '2025-01-01', end: '2025-12-31' });

      expect(result).toEqual({ start: '2024-01-01', end: '2024-12-31' });
    });

    it('should clamp Feb 29 to Feb 28 when the prior year is not a leap year', () => {
      const result = previousRange({ start: '2028-01-01', end: '2028-02-29' });

      expect(result).toEqual({ start: '2027-01-01', end: '2027-02-28' });
    });

    it('should compare whole January with the prior December', () => {
      const result = previousRange({ start: '2026-01-01', end: '2026-01-31' });

      expect(result).toEqual({ start: '2025-12-01', end: '2025-12-31' });
    });
  });

  describe('monthRange and previousMonthRange', () => {
    it('should cover a whole calendar month, including a leap February', () => {
      expect(monthRange(2, 2028)).toEqual({ start: '2028-02-01', end: '2028-02-29' });
      expect(monthRange(10, 2026)).toEqual({ start: '2026-10-01', end: '2026-10-31' });
    });

    it('should wrap January back to December of the prior year', () => {
      expect(previousMonthRange(1, 2026)).toEqual({ start: '2025-12-01', end: '2025-12-31' });
    });

    it('should step back one month otherwise', () => {
      expect(previousMonthRange(3, 2026)).toEqual({ start: '2026-02-01', end: '2026-02-28' });
    });
  });

  describe('formatRange', () => {
    it('should print a full calendar month as month and year', () => {
      expect(formatRange({ start: '2026-09-01', end: '2026-09-30' })).toBe('September 2026');
    });

    it('should print a partial range within one year with the year once', () => {
      expect(formatRange({ start: '2026-10-01', end: '2026-10-13' })).toBe('Oct 1 to Oct 13, 2026');
    });

    it('should print a single day once', () => {
      expect(formatRange({ start: '2026-10-31', end: '2026-10-31' })).toBe('Oct 31, 2026');
    });

    it('should print both years when a range spans two years', () => {
      expect(formatRange({ start: '2025-12-01', end: '2026-01-13' })).toBe(
        'Dec 1, 2025 to Jan 13, 2026',
      );
    });
  });

  describe('describePeriod', () => {
    it('should name both years for a year-to-date comparison', () => {
      const text = describePeriod(
        { start: '2026-01-01', end: '2026-11-12' },
        { start: '2025-01-01', end: '2025-11-12' },
      );

      expect(text).toBe('Jan 1 to Nov 12, 2026 compared with Jan 1 to Nov 12, 2025');
    });

    it('should join the current and previous labels in plain words', () => {
      const text = describePeriod(monthRange(3, 2026), previousMonthRange(3, 2026));

      expect(text).toBe('March 2026 compared with February 2026');
    });

    it('should explain a same-length comparison window instead of printing it like a month', () => {
      const text = describePeriod(
        { start: '2026-09-05', end: '2026-09-30' },
        { start: '2026-08-10', end: '2026-09-04' },
      );

      expect(text).toBe(
        'Sep 5 to Sep 30, 2026 compared with the 26 days before (Aug 10 to Sep 4, 2026)',
      );
    });

    it('should name the same days of the prior month for month to date (PF-953)', () => {
      const text = describePeriod(
        { start: '2026-11-01', end: '2026-11-18' },
        { start: '2026-10-01', end: '2026-10-18' },
      );

      expect(text).toBe('Nov 1 to Nov 18, 2026 compared with Oct 1 to Oct 18, 2026');
    });

    it('should say "the day before" for a one-day comparison window', () => {
      const text = describePeriod(
        { start: '2026-11-01', end: '2026-11-01' },
        { start: '2026-10-31', end: '2026-10-31' },
      );

      expect(text).toBe('Nov 1, 2026 compared with the day before (Oct 31, 2026)');
    });
  });
});
