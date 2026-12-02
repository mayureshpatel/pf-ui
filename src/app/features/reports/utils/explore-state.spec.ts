import { DrillStep, ExploreState } from '../models/reports.model';
import {
  DEFAULT_STATE,
  defaultState,
  fromQueryParams,
  toApiParams,
  toQueryParams,
  todayParam,
} from './explore-state';

const TODAY = new Date(2026, 9, 25);

const CATEGORY_STEP: DrillStep = {
  groupBy: 'CATEGORY',
  filterKey: 'categoryId',
  label: 'Food',
  value: 5,
  before: {},
};
const PERIOD_STEP: DrillStep = {
  groupBy: 'WEEK',
  filterKey: 'period',
  label: 'Week of Mar 9',
  value: '2026-03-10..2026-03-16',
  before: {},
};

const FULL: ExploreState = {
  measure: 'COUNT',
  side: 'INCOME',
  groupBy: 'MERCHANT',
  startDate: '2026-03-01',
  endDate: '2026-03-31',
  rangeLabel: 'Last month',
  compare: 'PREVIOUS_PERIOD',
  sort: 'change',
  sortDir: 'asc',
  filters: {
    accountIds: [1, 2],
    categoryId: 5,
    categoryName: 'Food',
    uncategorized: false,
    merchantId: 9,
    merchantName: 'Whole Foods',
    noMerchant: false,
    tagId: 3,
    noTag: false,
    minAmount: 5,
    maxAmount: 500,
  },
  drill: [CATEGORY_STEP, PERIOD_STEP],
  leaf: true,
  period: { start: '2026-03-10', end: '2026-03-16', label: 'Week of Mar 9' },
};

describe('explore state', () => {
  describe('defaultState', () => {
    it('should open on spending by category for this year', () => {
      const state = defaultState(TODAY);

      expect(state).toEqual({
        measure: 'SPENDING',
        side: 'SPENDING',
        groupBy: 'CATEGORY',
        startDate: '2026-01-01',
        endDate: '2026-12-31',
        rangeLabel: 'This year',
        compare: 'NONE',
        sort: 'value',
        sortDir: 'desc',
        filters: { accountIds: [] },
        drill: [],
        leaf: false,
        period: null,
      });
      expect(DEFAULT_STATE.measure).toBe('SPENDING');
    });
  });

  describe('toQueryParams / fromQueryParams', () => {
    it('should leave sortDir out of the URL while it is the default for the sort', () => {
      expect(toQueryParams(defaultState(TODAY))['sortDir']).toBeUndefined();
      expect(
        toQueryParams({ ...defaultState(TODAY), sort: 'name', sortDir: 'asc' })['sortDir'],
      ).toBeUndefined();
    });

    it('should write and read a reversed sort', () => {
      const reversed: ExploreState = { ...defaultState(TODAY), sort: 'value', sortDir: 'asc' };
      const params = toQueryParams(reversed);

      expect(params['sortDir']).toBe('asc');
      expect(fromQueryParams(params, TODAY).state.sortDir).toBe('asc');
    });

    it('should default a name sort to ascending and the others to descending', () => {
      expect(fromQueryParams({ sort: 'name' }, TODAY).state.sortDir).toBe('asc');
      expect(fromQueryParams({ sort: 'count' }, TODAY).state.sortDir).toBe('desc');
      expect(fromQueryParams({}, TODAY).state.sortDir).toBe('desc');
    });

    it('should say when the sort direction in a link is not recognised', () => {
      const { state, note } = fromQueryParams({ sort: 'count', sortDir: 'sideways' }, TODAY);

      expect(state.sortDir).toBe('desc');
      expect(note).toContain('sortDir');
    });

    it('should honour a preset range label that comes without dates', () => {
      const { state, note } = fromQueryParams({ range: 'Last month' }, TODAY);

      expect(state.rangeLabel).toBe('Last month');
      expect(state.startDate).toBe('2026-09-01');
      expect(state.endDate).toBe('2026-09-30');
      expect(note).toBeNull();
    });

    it('should say when a range label without dates is not a known preset', () => {
      const { state, note } = fromQueryParams({ range: 'Whenever' }, TODAY);

      expect(state.rangeLabel).toBe(DEFAULT_STATE.rangeLabel);
      expect(note).toContain('range');
    });

    it('should round trip every field', () => {
      const { state, note } = fromQueryParams(toQueryParams(FULL), TODAY);

      expect(note).toBeNull();
      expect(state.measure).toBe('COUNT');
      expect(state.side).toBe('INCOME');
      expect(state.groupBy).toBe('MERCHANT');
      expect(state.startDate).toBe('2026-03-01');
      expect(state.endDate).toBe('2026-03-31');
      expect(state.rangeLabel).toBe('Last month');
      expect(state.compare).toBe('PREVIOUS_PERIOD');
      expect(state.sort).toBe('change');
      expect(state.sortDir).toBe('asc');
      expect(state.leaf).toBe(true);
      expect(state.period).toEqual(FULL.period);
      expect(state.drill).toEqual([CATEGORY_STEP, PERIOD_STEP]);
      expect(state.filters.accountIds).toEqual([1, 2]);
      expect(state.filters.categoryId).toBe(5);
      expect(state.filters.categoryName).toBe('Food');
      expect(state.filters.merchantId).toBe(9);
      expect(state.filters.merchantName).toBe('Whole Foods');
      expect(state.filters.tagId).toBe(3);
      expect(state.filters.minAmount).toBe(5);
      expect(state.filters.maxAmount).toBe(500);
    });

    it('should round trip the "none" filters and a label containing a pipe', () => {
      const none: ExploreState = {
        ...defaultState(TODAY),
        filters: { accountIds: [], uncategorized: true, noMerchant: true, noTag: true },
        drill: [
          {
            groupBy: 'MERCHANT',
            filterKey: 'noMerchant',
            label: 'No merchant | misc',
            value: true,
          },
        ],
      };

      const { state } = fromQueryParams(toQueryParams(none), TODAY);

      expect(state.filters.uncategorized).toBe(true);
      expect(state.filters.noMerchant).toBe(true);
      expect(state.filters.noTag).toBe(true);
      expect(state.drill).toEqual(none.drill);
    });

    it('should leave defaults out of the URL', () => {
      const params = toQueryParams(defaultState(TODAY));

      expect(Object.keys(params).sort()).toEqual(
        ['endDate', 'groupBy', 'measure', 'range', 'startDate'].sort(),
      );
    });

    it('should fall back to the default for an invalid measure and grouping pair, with a note', () => {
      const { state, note } = fromQueryParams(
        { measure: 'NET', groupBy: 'CATEGORY', startDate: '2026-03-01', endDate: '2026-03-31' },
        TODAY,
      );

      expect(state.measure).toBe('SPENDING');
      expect(state.groupBy).toBe('CATEGORY');
      expect(state.startDate).toBe('2026-03-01');
      expect(note).not.toBeNull();
    });

    it('should ignore an unknown grouping and say so', () => {
      const { state, note } = fromQueryParams({ groupBy: 'BOGUS', compare: 'LATER' }, TODAY);

      expect(state.groupBy).toBe('CATEGORY');
      expect(state.compare).toBe('NONE');
      expect(note).not.toBeNull();
    });

    it('should default missing dates to this year without a note', () => {
      const { state, note } = fromQueryParams({ measure: 'INCOME' }, TODAY);

      expect(state.startDate).toBe('2026-01-01');
      expect(state.endDate).toBe('2026-12-31');
      expect(state.rangeLabel).toBe('This year');
      expect(note).toBeNull();
    });

    it('should fall back to this year for malformed or reversed dates, with a note', () => {
      const malformed = fromQueryParams({ startDate: 'nope', endDate: '2026-03-01' }, TODAY);
      const reversed = fromQueryParams({ startDate: '2026-05-01', endDate: '2026-03-01' }, TODAY);

      expect(malformed.state.startDate).toBe('2026-01-01');
      expect(malformed.note).not.toBeNull();
      expect(reversed.state.endDate).toBe('2026-12-31');
      expect(reversed.note).not.toBeNull();
    });

    it('should drop a malformed drill path and non-numeric ids with a note', () => {
      const { state, note } = fromQueryParams(
        { drill: ['CATEGORY|categoryId|5'], categoryId: 'abc', accountIds: '1,x' },
        TODAY,
      );

      expect(state.drill).toEqual([]);
      expect(state.filters.categoryId).toBeUndefined();
      expect(state.filters.accountIds).toEqual([1]);
      expect(note).not.toBeNull();
    });

    it('should read a single drill value as a one-step path', () => {
      const { state } = fromQueryParams({ drill: 'CATEGORY|categoryId|5|%7B%7D|Food' }, TODAY);

      expect(state.drill).toEqual([CATEGORY_STEP]);
    });
  });

  describe('toApiParams', () => {
    it('should send the measure, grouping, range, comparison and filters by their API names', () => {
      const params = toApiParams({ ...FULL, period: null });

      expect(params).toEqual({
        measure: 'COUNT',
        side: 'INCOME',
        groupBy: 'MERCHANT',
        startDate: '2026-03-01',
        endDate: '2026-03-31',
        compare: 'PREVIOUS_PERIOD',
        accountIds: '1,2',
        categoryId: '5',
        merchantId: '9',
        tagId: '3',
        minAmount: '5',
        maxAmount: '500',
      });
    });

    it('should use the period instead of the range when one is set', () => {
      const params = toApiParams(FULL);

      expect(params['startDate']).toBe('2026-03-10');
      expect(params['endDate']).toBe('2026-03-16');
    });

    it('should send only what is set', () => {
      const params = toApiParams({
        ...defaultState(TODAY),
        filters: { accountIds: [], uncategorized: true, noTag: true },
      });

      expect(params).toEqual({
        measure: 'SPENDING',
        side: 'SPENDING',
        groupBy: 'CATEGORY',
        startDate: '2026-01-01',
        endDate: '2026-12-31',
        compare: 'NONE',
        uncategorized: 'true',
        noTag: 'true',
      });
    });
  });

  describe('todayParam (PF-894)', () => {
    afterEach(() => vi.useRealTimers());

    it('should be the local calendar date, not the UTC date, just before and after midnight', () => {
      expect(todayParam(new Date(2026, 11, 31, 23, 30))).toBe('2026-12-31');
      expect(todayParam(new Date(2027, 0, 1, 0, 30))).toBe('2027-01-01');
      expect(todayParam(new Date(2026, 2, 5, 9))).toBe('2026-03-05');
    });

    it('should read the clock by default', () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(2026, 10, 30, 23, 45));

      expect(todayParam()).toBe('2026-11-30');
    });
  });
});
