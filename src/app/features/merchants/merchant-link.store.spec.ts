import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { MerchantApiService } from '@core/services/merchant-api.service';
import { ToastService } from '@core/services/toast.service';
import {
  DescriptionLinkCheck,
  DescriptionLinkResult,
  LookAlikeWarning,
  Merchant,
} from '@models/merchant.model';
import { LinkFinish, LinkRequest, MerchantLinkStore, RuleOffer } from './merchant-link.store';

describe('MerchantLinkStore', () => {
  const merchant = { id: 5, name: 'Shop' } as Merchant;
  const request = (key = 'a', descriptions = ['SHOP 1']): LinkRequest => ({
    key,
    merchant,
    descriptions,
  });
  const warning = { descriptions: ['SHOP 1'], words: ['FUEL'] } as unknown as LookAlikeWarning;
  const result = (linkedCount: number): DescriptionLinkResult => ({
    merchantId: 5,
    linkedCount,
    movedCount: 0,
    transactionsFilled: 0,
    linkChanges: [],
    filledTransactionIds: [],
  });
  const undone = {
    linksRestored: 1,
    linksSkipped: 0,
    transactionsRestored: 0,
    skippedTransactionIds: [],
  };

  const api = {
    checkDescriptionLinks: vi.fn(),
    addDescriptionLinks: vi.fn(),
    undoDescriptionLinks: vi.fn(),
  };
  const toast = { success: vi.fn(), error: vi.fn() };
  const finished = vi.fn<(finish: LinkFinish) => void>();
  const undoFinished = vi.fn();
  const stillWanted = vi.fn<(request: LinkRequest) => boolean>();
  let store: MerchantLinkStore;

  beforeEach(() => {
    vi.resetAllMocks();
    api.checkDescriptionLinks.mockReturnValue(of({ merchantId: 5, warnings: [] }));
    api.addDescriptionLinks.mockImplementation((_id: number, items: string[]) =>
      of(result(items.length)),
    );
    api.undoDescriptionLinks.mockReturnValue(of(undone));
    stillWanted.mockReturnValue(true);
    TestBed.configureTestingModule({
      providers: [
        { provide: MerchantApiService, useValue: api },
        { provide: ToastService, useValue: toast },
      ],
    });
    store = TestBed.runInInjectionContext(
      () => new MerchantLinkStore({ finished, undoFinished, stillWanted }),
    );
  });

  it('should check, link and report what was linked', () => {
    store.link(request());

    expect(finished).toHaveBeenCalledWith(
      expect.objectContaining({ linked: ['SHOP 1'], failed: [], failure: null }),
    );
    expect(store.lastLink()).toMatchObject({ merchantId: 5, link: { linked: 1 } });
    expect(store.linking().size).toBe(0);
  });

  it('should stop at the warnings, then link without checking again', () => {
    api.checkDescriptionLinks.mockReturnValue(of({ merchantId: 5, warnings: [warning] }));
    store.link(request());

    expect(store.guard()).toMatchObject({ key: 'a', warnings: [warning], checkFailed: false });
    expect(api.addDescriptionLinks).not.toHaveBeenCalled();

    store.linkChecked(request());

    expect(store.guard()).toBeNull();
    expect(api.checkDescriptionLinks).toHaveBeenCalledTimes(1);
    expect(finished).toHaveBeenCalledTimes(1);
  });

  it('should link nothing and say so when the check itself fails', () => {
    api.checkDescriptionLinks.mockReturnValue(throwError(() => new Error('offline')));

    store.link(request());

    expect(store.guard()).toMatchObject({ warnings: [], checkFailed: true });
    expect(api.addDescriptionLinks).not.toHaveBeenCalled();
    expect(store.canLink('a')).toBe(true);
  });

  it('should drop the link when it is no longer wanted after the check', () => {
    stillWanted.mockReturnValue(false);

    store.link(request());

    expect(api.addDescriptionLinks).not.toHaveBeenCalled();
    expect(store.guard()).toBeNull();
    expect(store.linking().size).toBe(0);
  });

  it('should refuse a second link for the same key but allow another key', () => {
    api.checkDescriptionLinks.mockReturnValue(new Subject<DescriptionLinkCheck>());

    store.link(request('a'));
    store.link(request('a'));
    store.link(request('b'));

    expect(api.checkDescriptionLinks).toHaveBeenCalledTimes(2);
    expect([...store.linking()]).toEqual(['a', 'b']);
  });

  it('should send more than 500 in batches and split what linked from what failed', () => {
    const many = Array.from({ length: 501 }, (_, i) => `SHOP ${i}`);
    api.addDescriptionLinks.mockImplementation((_id: number, items: string[]) =>
      items.length === 500
        ? of(result(500))
        : throwError(() => ({ status: 404, error: { detail: 'Gone.' } })),
    );

    store.link(request('a', many));

    const finish = finished.mock.lastCall![0];
    expect(finish.linked).toHaveLength(500);
    expect(finish.failed).toEqual(['SHOP 500']);
    expect(finish.failure).toBe('Linked 500, 1 failed: Gone.');
    expect(finish.merchantGone).toBe(true);
    expect(store.lastLink()?.link.linked).toBe(500);
  });

  it('should keep the warning and link nothing while an undo runs', () => {
    store.link(request());
    api.undoDescriptionLinks.mockReturnValue(new Subject<never>());
    api.checkDescriptionLinks.mockReturnValue(of({ merchantId: 5, warnings: [warning] }));
    store.link(request('b'));
    store.undo();
    api.addDescriptionLinks.mockClear();

    store.linkChecked(request('b'));

    expect(api.addDescriptionLinks).not.toHaveBeenCalled();
    expect(store.guard()?.key).toBe('b');
  });

  it('should drop the offer on undo, and retry only the part that failed', () => {
    api.addDescriptionLinks.mockImplementation((_id: number, items: string[]) =>
      of(result(items.length)),
    );
    store.link(
      request(
        'a',
        Array.from({ length: 501 }, (_, i) => `SHOP ${i}`),
      ),
    );
    store.offer.set({ key: 'a' } as RuleOffer);
    api.undoDescriptionLinks
      .mockReturnValueOnce(of({ ...undone, linksRestored: 500 }))
      .mockReturnValueOnce(throwError(() => ({ error: {} })));

    store.undo();

    expect(store.offer()).toBeNull();
    expect(store.undone()?.failed).toBe(true);
    expect(undoFinished).toHaveBeenLastCalledWith(store.lastLink(), 500);

    store.undo();

    expect(api.undoDescriptionLinks).toHaveBeenCalledTimes(3);
    expect(store.undone()?.failed).toBe(false);
    expect(undoFinished).toHaveBeenLastCalledWith(store.lastLink(), 1);

    store.undo();
    expect(api.undoDescriptionLinks).toHaveBeenCalledTimes(3);
  });
});
