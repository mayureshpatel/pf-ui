import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { vi } from 'vitest';

import { ReviewCountService } from './review-count.service';
import { DashboardApiService } from '@features/dashboard/services/dashboard-api.service';
import { ActionItem, ActionType } from '@models/dashboard.model';

describe('ReviewCountService', () => {
  let getActionItems: ReturnType<typeof vi.fn>;
  let service: ReviewCountService;

  const item = (type: ActionType, count: number): ActionItem => ({ type, count, message: '' });

  beforeEach(() => {
    getActionItems = vi.fn();
    TestBed.configureTestingModule({
      providers: [{ provide: DashboardApiService, useValue: { getActionItems } }],
    });
    service = TestBed.inject(ReviewCountService);
  });

  it('starts at zero', () => {
    expect(service.uncategorized()).toBe(0);
  });

  it('reads the uncategorized count from the action items', () => {
    getActionItems.mockReturnValue(
      of([item(ActionType.TRANSFER_REVIEW, 4), item(ActionType.UNCATEGORIZED, 7)]),
    );

    service.refresh();

    expect(service.uncategorized()).toBe(7);
  });

  it('is zero when there is no uncategorized item', () => {
    getActionItems.mockReturnValue(of([item(ActionType.STALE_DATA, 2)]));

    service.refresh();

    expect(service.uncategorized()).toBe(0);
  });

  it('falls back to zero when the load fails', () => {
    getActionItems.mockReturnValueOnce(
      of([item(ActionType.TRANSFER_REVIEW, 4), item(ActionType.UNCATEGORIZED, 5)]),
    );
    service.refresh();
    getActionItems.mockReturnValue(throwError(() => new Error('down')));

    service.refresh();

    expect(service.uncategorized()).toBe(0);
    expect(service.transfers()).toBe(0);
  });

  it('reads the transfer count from the same action items', () => {
    getActionItems.mockReturnValue(
      of([item(ActionType.TRANSFER_REVIEW, 4), item(ActionType.UNCATEGORIZED, 7)]),
    );

    service.refresh();

    expect(service.transfers()).toBe(4);
  });

  it('keeps the newest answer when an older request replies last', () => {
    const older = new Subject<ActionItem[]>();
    const newer = new Subject<ActionItem[]>();
    getActionItems.mockReturnValueOnce(older).mockReturnValueOnce(newer);

    service.refresh();
    service.refresh();
    newer.next([item(ActionType.UNCATEGORIZED, 2)]);
    older.next([item(ActionType.UNCATEGORIZED, 9)]);

    expect(service.uncategorized()).toBe(2);
  });

  describe('refreshIfStale', () => {
    beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }));
    afterEach(() => vi.useRealTimers());

    it('asks when nothing has been loaded yet', () => {
      getActionItems.mockReturnValue(of([]));

      service.refreshIfStale();

      expect(getActionItems).toHaveBeenCalledTimes(1);
    });

    it('does not ask again while a request is running', () => {
      getActionItems.mockReturnValue(new Subject<ActionItem[]>());

      service.refresh();
      vi.setSystemTime(Date.now() + 60_000);
      service.refreshIfStale();

      expect(getActionItems).toHaveBeenCalledTimes(1);
    });

    it('does not ask again right after a load, and asks once the counts are old', () => {
      getActionItems.mockReturnValue(of([]));

      service.refresh();
      service.refreshIfStale();
      expect(getActionItems).toHaveBeenCalledTimes(1);

      vi.setSystemTime(Date.now() + 10_001);
      service.refreshIfStale();
      expect(getActionItems).toHaveBeenCalledTimes(2);
    });

    it('asks again after a failed load', () => {
      getActionItems.mockReturnValue(throwError(() => new Error('down')));

      service.refresh();
      service.refreshIfStale();

      expect(getActionItems).toHaveBeenCalledTimes(2);
    });
  });
});
