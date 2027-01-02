import { vi } from 'vitest';
import { firstValueFrom, of, throwError } from 'rxjs';
import { DescriptionLinkResult, LookAlikeWarning, Merchant } from '@models/merchant.model';
import { ToastAction, ToastService } from '@core/services/toast.service';
import { MerchantApiService } from '@core/services/merchant-api.service';
import {
  LastLink,
  lastLinkOf,
  lastLinkText,
  LinkOutcome,
  linkInBatches,
  reportLinkAfterLeaving,
  reportUndoAfterLeaving,
  undoLink,
  undoneText,
  warnedDescriptions,
  warningText,
} from './link-helpers';

const result = (linkedCount: number, transactionsFilled: number): DescriptionLinkResult => ({
  merchantId: 4,
  linkedCount,
  movedCount: 0,
  transactionsFilled,
  linkChanges: [],
  filledTransactionIds: [],
});
const merchant = (id: number, name: string): Merchant => ({
  id,
  userId: 1,
  name,
  city: null,
  state: null,
  postalCode: null,
  country: null,
});
const warning = (over: Partial<LookAlikeWarning> = {}): LookAlikeWarning => ({
  groupName: 'KROGER FUEL CTR',
  words: ['FUEL'],
  missingWords: [],
  descriptions: [
    'KROGER FUEL CTR #1',
    'KROGER FUEL CTR #2',
    'KROGER FUEL CTR #3',
    'KROGER FUEL #4',
  ],
  merchants: [merchant(5, 'Kroger Fuel Center')],
  nextToGroup: null,
  ...over,
});

describe('link-helpers', () => {
  describe('linkInBatches', () => {
    it('should send at most 500 per request and carry on past a failed one', async () => {
      const api = {
        addDescriptionLinks: vi
          .fn()
          .mockImplementation((_id: number, items: string[]) =>
            items.includes('BAD')
              ? throwError(() => ({ error: { detail: 'Too long.' } }))
              : of(result(items.length, 0)),
          ),
      } as unknown as MerchantApiService;
      const descriptions = [...Array.from({ length: 500 }, (_, i) => `D${i}`), 'BAD'];

      const outcomes: LinkOutcome[] = await firstValueFrom(linkInBatches(api, 4, descriptions));

      expect(outcomes.map((o) => [o.items.length, o.ok, o.message])).toEqual([
        [500, true, ''],
        [1, false, 'Too long.'],
      ]);
    });
  });

  describe('lastLinkOf', () => {
    it('should sum the successful requests and skip the failed ones', () => {
      const link = lastLinkOf('Kroger', [
        { items: ['A'], ok: true, message: '', result: result(8, 200), status: 0 },
        { items: ['B'], ok: false, message: 'x', result: null, status: 500 },
        { items: ['C'], ok: true, message: '', result: result(3, 5), status: 0 },
      ]);

      expect(link).toEqual({
        merchantName: 'Kroger',
        linked: 11,
        filled: 205,
        results: [result(8, 200), result(3, 5)],
      });
    });

    it('should give nothing when no request succeeded', () => {
      expect(
        lastLinkOf('Kroger', [
          { items: ['A'], ok: false, message: 'x', result: null, status: 500 },
        ]),
      ).toBe(null);
    });
  });

  describe('undoLink', () => {
    const link: LastLink = {
      merchantName: 'Kroger',
      linked: 11,
      filled: 205,
      results: [result(8, 200), result(3, 5)],
    };

    it('should send every result back and sum what was restored and kept', async () => {
      const api = {
        undoDescriptionLinks: vi
          .fn()
          .mockReturnValueOnce(
            of({
              linksRestored: 8,
              linksSkipped: 0,
              transactionsRestored: 198,
              skippedTransactionIds: [1, 2],
            }),
          )
          .mockReturnValueOnce(
            of({
              linksRestored: 2,
              linksSkipped: 1,
              transactionsRestored: 5,
              skippedTransactionIds: [],
            }),
          ),
      } as unknown as MerchantApiService;

      const outcome = await firstValueFrom(undoLink(api, link));

      expect(api.undoDescriptionLinks).toHaveBeenCalledWith(link.results[0]);
      expect(api.undoDescriptionLinks).toHaveBeenCalledWith(link.results[1]);
      expect(outcome).toEqual({
        restored: 213,
        skipped: 3,
        linksRestored: 10,
        failed: false,
        remaining: [],
      });
    });

    it('should report a failed request instead of throwing', async () => {
      const api = {
        undoDescriptionLinks: vi
          .fn()
          .mockReturnValueOnce(throwError(() => new Error('down')))
          .mockReturnValueOnce(
            of({
              linksRestored: 3,
              linksSkipped: 0,
              transactionsRestored: 5,
              skippedTransactionIds: [],
            }),
          ),
      } as unknown as MerchantApiService;

      const outcome = await firstValueFrom(undoLink(api, link));

      expect(outcome.failed).toBe(true);
      expect(outcome.remaining).toEqual([link.results[0]]);
      expect(api.undoDescriptionLinks).toHaveBeenCalledTimes(2);
    });

    it('should retry only the requests whose undo failed and add to what was undone before', async () => {
      const api = {
        undoDescriptionLinks: vi.fn().mockReturnValueOnce(
          of({
            linksRestored: 8,
            linksSkipped: 0,
            transactionsRestored: 200,
            skippedTransactionIds: [7],
          }),
        ),
      } as unknown as MerchantApiService;
      const previous = {
        restored: 8,
        skipped: 0,
        linksRestored: 3,
        failed: true,
        remaining: [link.results[0]],
      };

      const outcome = await firstValueFrom(undoLink(api, link, previous));

      expect(api.undoDescriptionLinks).toHaveBeenCalledTimes(1);
      expect(api.undoDescriptionLinks).toHaveBeenCalledWith(link.results[0]);
      expect(outcome).toEqual({
        restored: 216,
        skipped: 1,
        linksRestored: 11,
        failed: false,
        remaining: [],
      });
    });
  });

  describe('the message after leaving the page', () => {
    const undone = (linksSkipped = 0) => ({
      linksRestored: 1,
      linksSkipped,
      transactionsRestored: 0,
      skippedTransactionIds: [],
    });
    const linked = (ok: boolean, count: number): LinkOutcome => ({
      items: Array.from({ length: count }, (_, i) => `D${i}`),
      ok,
      message: ok ? '' : 'Too long.',
      result: ok ? result(count, 0) : null,
      status: ok ? 0 : 400,
    });
    const undoDescriptionLinks = vi.fn();
    const api = { undoDescriptionLinks } as unknown as MerchantApiService;
    const success = vi.fn();
    const error = vi.fn();
    const toast = { success, error } as unknown as ToastService;
    const actionOf = (shown: typeof success): ToastAction => shown.mock.calls.at(-1)![2];

    beforeEach(() => [undoDescriptionLinks, success, error].forEach((mock) => mock.mockReset()));

    it('should undo every batch once and say how it went', () => {
      undoDescriptionLinks.mockReturnValue(of(undone()));

      reportLinkAfterLeaving(toast, api, 'Kroger', [linked(true, 500), linked(true, 1)]);
      const undo = actionOf(success);
      expect(undo.label).toBe('Undo');
      undo.run();
      undo.run();

      expect(undoDescriptionLinks.mock.calls.map(([sent]) => sent.linkedCount)).toEqual([500, 1]);
      expect(success.mock.calls.slice(1)).toEqual([['Link undone']]);
    });

    it('should offer Undo for the part that was linked', () => {
      undoDescriptionLinks.mockReturnValue(of(undone(1)));

      reportLinkAfterLeaving(toast, api, 'Kroger', [linked(true, 2), linked(false, 3)]);
      expect(error).toHaveBeenCalledWith(
        'Linked 2, 3 failed: Too long.',
        undefined,
        expect.objectContaining({ label: 'Undo' }),
      );
      actionOf(error).run();

      expect(undoDescriptionLinks).toHaveBeenCalledTimes(1);
      expect(success.mock.calls).toEqual([['Link undone · 1 changed since and was kept']]);
    });

    it('should offer no Undo when nothing was linked', () => {
      reportLinkAfterLeaving(toast, api, 'Kroger', [linked(false, 3)]);

      expect(error.mock.calls).toEqual([['Linked 0, 3 failed: Too long.']]);
    });

    it('should offer to retry only the part that could not be undone', () => {
      undoDescriptionLinks
        .mockReturnValueOnce(throwError(() => ({ error: { detail: 'Busy.' } })))
        .mockReturnValue(of(undone()));

      reportLinkAfterLeaving(toast, api, 'Kroger', [linked(true, 500), linked(true, 1)]);
      actionOf(success).run();
      const retry = actionOf(error);
      expect(error.mock.calls[0][0]).toContain('Busy.');
      expect(retry.label).toBe('Retry undo');
      retry.run();

      expect(undoDescriptionLinks.mock.calls.map(([sent]) => sent.linkedCount)).toEqual([
        500, 1, 500,
      ]);
      expect(success).toHaveBeenLastCalledWith('Link undone');
    });

    it('should offer a retry when an undo started on the page fails', () => {
      const link = lastLinkOf('Kroger', [linked(true, 1)])!;
      reportUndoAfterLeaving(toast, api, link, {
        restored: 0,
        skipped: 0,
        linksRestored: 0,
        failed: true,
        remaining: link.results,
      });

      expect(actionOf(error).label).toBe('Retry undo');
    });
  });

  describe('the status line', () => {
    it('should name what was linked and filled', () => {
      expect(lastLinkText({ merchantName: 'Kroger', linked: 11, filled: 205, results: [] })).toBe(
        'Linked 11 to Kroger · 205 transactions filled',
      );
      expect(lastLinkText({ merchantName: 'Kroger', linked: 1, filled: 1, results: [] })).toBe(
        'Linked 1 to Kroger · 1 transaction filled',
      );
      expect(lastLinkText({ merchantName: 'Kroger', linked: 2, filled: 0, results: [] })).toBe(
        'Linked 2 to Kroger · no transactions filled',
      );
    });

    it('should say what Undo did, and what it kept', () => {
      expect(
        undoneText({ restored: 10, skipped: 0, linksRestored: 10, failed: false, remaining: [] }),
      ).toBe('Link undone');
      expect(
        undoneText({ restored: 10, skipped: 1, linksRestored: 10, failed: false, remaining: [] }),
      ).toBe('Link undone · 1 changed since and was kept');
      expect(
        undoneText({ restored: 10, skipped: 2, linksRestored: 10, failed: false, remaining: [] }),
      ).toBe('Link undone · 2 changed since and were kept');
      expect(
        undoneText({ restored: 0, skipped: 0, linksRestored: 0, failed: true, remaining: [] }),
      ).toBe("Couldn't undo the whole link. Some of it may still be in place.");
    });
  });

  describe('warningText', () => {
    it('should count the flagged ones and name the merchant that exists', () => {
      expect(warningText(warning(), 11, 'Kroger')).toBe(
        "4 of these contain FUEL, which Kroger doesn't. Kroger Fuel Center exists.",
      );
    });

    it('should name the words the descriptions lack and the merchant that fits them better', () => {
      const lacking = warning({
        groupName: 'KROGER',
        words: [],
        missingWords: ['FUEL', 'CENTER'],
        descriptions: ['KROGER #431'],
        merchants: [merchant(1, 'Kroger')],
        nextToGroup: null,
      });

      expect(warningText(lacking, 1, 'Kroger Fuel Center')).toBe(
        'This one lacks FUEL and CENTER, which Kroger Fuel Center has. Kroger exists.',
      );
      expect(warningText({ ...lacking, words: ['PHARMACY'] }, 3, 'Kroger Fuel Center')).toBe(
        "1 of these contains PHARMACY, which Kroger Fuel Center doesn't, and lacks FUEL and CENTER, which Kroger Fuel Center has. Kroger exists.",
      );
    });

    it('should say "all" or "this one" when every selected description is flagged', () => {
      expect(warningText(warning({ words: ['FUEL', 'CTR'] }), 4, 'Kroger')).toBe(
        "All 4 of these contain FUEL and CTR, which Kroger doesn't. Kroger Fuel Center exists.",
      );
      expect(warningText(warning({ descriptions: ['KROGER FUEL #4'] }), 1, 'Kroger')).toBe(
        "This one contains FUEL, which Kroger doesn't. Kroger Fuel Center exists.",
      );
    });

    it('should name a look-alike group when no other merchant claims the words', () => {
      expect(
        warningText(
          warning({ words: ['FUEL', 'CTR', 'EXPRESS'], merchants: [], nextToGroup: 'KROGER' }),
          11,
          'Kroger',
        ),
      ).toBe(
        "4 of these contain FUEL, CTR and EXPRESS, which Kroger doesn't. KROGER FUEL CTR is its own group, apart from KROGER.",
      );
    });

    it('should join two merchants with "exist"', () => {
      expect(
        warningText(
          warning({ merchants: [merchant(5, 'Kroger Fuel Center'), merchant(6, 'Kroger Fuel')] }),
          11,
          'Kroger',
        ),
      ).toBe(
        "4 of these contain FUEL, which Kroger doesn't. Kroger Fuel Center and Kroger Fuel exist.",
      );
    });
  });

  it('should collect every warned description once', () => {
    const warned = warnedDescriptions([
      warning({ descriptions: ['A', 'B'] }),
      warning({ descriptions: ['B', 'C'] }),
    ]);

    expect([...warned]).toEqual(['A', 'B', 'C']);
  });
});
