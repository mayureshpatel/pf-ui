import { TestBed } from '@angular/core/testing';
import { Params } from '@angular/router';
import { TransactionUrlStateService } from './transaction-url-state.service';
import { TransactionState, TransactionType } from '@models/transaction.model';

describe('TransactionUrlStateService', () => {
  let service: TransactionUrlStateService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(TransactionUrlStateService);
  });

  describe('category id (PF-961)', () => {
    it('should round-trip a category id beside its name', () => {
      const state: TransactionState = {
        filter: { categoryId: 9, categoryName: 'Cash Deposit' },
        page: 0,
        size: 20,
        sort: 'date,desc',
      };

      const params: Params = service.buildQueryParams(state);

      expect(params['categoryId']).toBe(9);
      expect(service.hydrateFromParams(params).filter.categoryId).toBe(9);
      expect(
        service.hydrateFromParams({ categoryName: 'Cash Deposit' }).filter.categoryId,
      ).toBeUndefined();
    });
  });

  describe('hydrateFromParams / buildQueryParams round-trip', () => {
    it('should round-trip a full filter covering all 10 TransactionFilter fields', () => {
      const state: TransactionState = {
        filter: {
          accountId: 7,
          type: TransactionType.EXPENSE,
          description: 'coffee',
          merchant: 'Starbucks',
          categoryName: 'Dining',
          minAmount: 5,
          maxAmount: 50,
          startDate: new Date(2026, 2, 1),
          endDate: new Date(2026, 2, 31),
          tagId: 42,
        },
        page: 2,
        size: 50,
        sort: 'amount,asc',
      };

      const params: Params = service.buildQueryParams(state);
      const rehydrated: TransactionState = service.hydrateFromParams(params);

      expect(rehydrated).toEqual(state);
    });

    it('should round-trip a same-day filter (startDate equal to endDate)', () => {
      const sameDay = new Date(2026, 4, 15);
      const state: TransactionState = {
        filter: { startDate: sameDay, endDate: sameDay },
        page: 0,
        size: 20,
        sort: 'date,desc',
      };

      const params: Params = service.buildQueryParams(state);
      const rehydrated: TransactionState = service.hydrateFromParams(params);

      expect(params['startDate']).toBeDefined();
      expect(params['endDate']).toBeDefined();
      expect(rehydrated.filter.startDate).toEqual(sameDay);
      expect(rehydrated.filter.endDate).toEqual(sameDay);
    });

    it('should write dates as plain yyyy-MM-dd, not a locale-dependent long string', () => {
      const state: TransactionState = {
        filter: { startDate: new Date(2026, 9, 1), endDate: new Date(2026, 9, 31) },
        page: 0,
        size: 20,
        sort: 'date,desc',
      };

      const params: Params = service.buildQueryParams(state);

      expect(params['startDate']).toBe('2026-10-01');
      expect(params['endDate']).toBe('2026-10-31');
    });

    it('should read a plain yyyy-MM-dd date as local midnight on that day', () => {
      const state: TransactionState = service.hydrateFromParams({
        startDate: '2026-10-01',
        endDate: '2026-10-31',
      });

      expect(state.filter.startDate).toEqual(new Date(2026, 9, 1));
      expect(state.filter.endDate).toEqual(new Date(2026, 9, 31));
    });

    it('should still read an older long-format date from a saved link', () => {
      const legacy: string = new Date(2026, 9, 1).toString();

      const state: TransactionState = service.hydrateFromParams({ startDate: legacy });

      expect(state.filter.startDate).toEqual(new Date(2026, 9, 1));
    });

    it('should omit default page, size, and sort values from the built params', () => {
      const state: TransactionState = {
        filter: {},
        page: 0,
        size: 20,
        sort: 'date,desc',
      };

      const params: Params = service.buildQueryParams(state);

      expect(params['page']).toBeUndefined();
      expect(params['size']).toBeUndefined();
      expect(params['sort']).toBeUndefined();
    });

    it('should include non-default page, size, and sort values in the built params', () => {
      const state: TransactionState = { filter: {}, page: 3, size: 100, sort: 'amount,asc' };

      const params: Params = service.buildQueryParams(state);

      expect(params['page']).toBe(3);
      expect(params['size']).toBe(100);
      expect(params['sort']).toBe('amount,asc');
    });

    it('should omit unset filter fields from the built params entirely', () => {
      const state: TransactionState = {
        filter: { merchant: 'Starbucks' },
        page: 0,
        size: 20,
        sort: 'date,desc',
      };

      const params: Params = service.buildQueryParams(state);

      expect(Object.keys(params).sort()).toEqual(['merchant', 'period']);
    });
  });

  describe('hydrateFromParams', () => {
    it('should default page, size, and sort when missing from params', () => {
      const state: TransactionState = service.hydrateFromParams({});

      expect(state.page).toBe(0);
      expect(state.size).toBe(20);
      expect(state.sort).toBe('date,desc');
    });

    it('should not throw on malformed numeric params', () => {
      expect(() =>
        service.hydrateFromParams({ accountId: 'not-a-number', minAmount: 'also-not-a-number' }),
      ).not.toThrow();
    });

    it.each([
      ['0', 0],
      ['12.5', 12.5],
      ['', undefined],
      ['abc', undefined],
    ])('should read the amount "%s" as %s (PF-1065)', (value, expected) => {
      const { filter } = service.hydrateFromParams({ minAmount: value, maxAmount: value });

      expect(filter.minAmount).toBe(expected);
      expect(filter.maxAmount).toBe(expected);
    });

    it('should produce undefined filter fields when params are missing', () => {
      const state: TransactionState = service.hydrateFromParams({});

      expect(state.filter).toEqual({
        accountId: undefined,
        type: undefined,
        description: undefined,
        merchant: undefined,
        categoryName: undefined,
        minAmount: undefined,
        maxAmount: undefined,
        startDate: undefined,
        endDate: undefined,
        tagId: undefined,
      });
    });
  });

  describe('explicit All time marker', () => {
    it('should write period=all when no dates are set, so All time survives a refresh', () => {
      const params: Params = service.buildQueryParams({
        filter: {},
        page: 2,
        size: 20,
        sort: 'date,desc',
      });

      expect(params['period']).toBe('all');
      expect(params['page']).toBe(2);
    });

    it('should not write period when dates are set', () => {
      const params: Params = service.buildQueryParams({
        filter: { startDate: new Date(2026, 9, 1) },
        page: 0,
        size: 20,
        sort: 'date,desc',
      });

      expect(params['period']).toBeUndefined();
    });
  });
});
