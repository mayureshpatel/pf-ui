import { By } from '@angular/platform-browser';
import { RuleOfferComponent } from '@features/rules/components/rule-offer/rule-offer.component';
import { vi, Mocked } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of, Subject, throwError } from 'rxjs';
import { TransactionApiService } from '@features/transactions/services/transaction-api.service';
import { ToastService } from '@core/services/toast.service';
import {
  DescriptionGroup,
  DescriptionGroupPage,
  DescriptionLinkCheck,
  DescriptionLinkResult,
  LookAlikeWarning,
  Merchant,
  MerchantSuggestion,
} from '@models/merchant.model';
import { MerchantRuleApiService } from '@features/rules/merchant-rules/merchant-rule-api.service';
import { MerchantApiService } from '@core/services/merchant-api.service';
import {
  CreateForGroup,
  GROUP_PAGE_SIZE,
  UnlinkedGroupsComponent,
} from './unlinked-groups.component';
import { timesRead } from '../../../../testing/read-aloud';

const RESULT: DescriptionLinkResult = {
  merchantId: 5,
  linkedCount: 1,
  movedCount: 0,
  transactionsFilled: 0,
  linkChanges: [],
  filledTransactionIds: [],
};
const merchant = (id: number, name: string): Merchant => ({
  id,
  userId: 1,
  name,
  city: null,
  state: null,
  postalCode: null,
  country: null,
});
const fuelCenter = merchant(5, 'Kroger Fuel Center');
const group = (
  key: string,
  name: string,
  variants: string[],
  similarKeys: string[] = [],
): DescriptionGroup => ({
  key,
  displayName: name,
  variantCount: variants.length,
  transactionCount: variants.length * 2,
  variants: variants.map((description) => ({
    description,
    transactionCount: 2,
    merchantId: null,
    merchantName: null,
  })),
  similarKeys,
});
const taco = group('taco bell', 'TACO BELL', ['TACO BELL #1', 'TACO BELL #2']);
const fuel = group(
  'kroger fuel ctr',
  'KROGER FUEL CTR',
  ['KROGER FUEL CTR #1', 'KROGER FUEL CTR #2', 'KROGER FUEL CTR #3'],
  ['kroger'],
);
const kroger = group('kroger', 'KROGER', ['KROGER #122'], ['kroger fuel ctr']);
const pageOf = (
  content: DescriptionGroup[],
  total = content.length,
  unlinked = 40,
): DescriptionGroupPage => ({
  content,
  page: { size: GROUP_PAGE_SIZE, number: 0, totalElements: total, totalPages: 1 },
  unlinkedDescriptionCount: unlinked,
});

const undoReply = (linksRestored: number) => ({
  linksRestored,
  linksSkipped: 0,
  transactionsRestored: 0,
  skippedTransactionIds: [] as number[],
});

describe('UnlinkedGroupsComponent', () => {
  let fixture: ComponentFixture<UnlinkedGroupsComponent>;
  let component: UnlinkedGroupsComponent;
  let transactions: Mocked<Pick<TransactionApiService, 'getDescriptionGroups'>>;
  let merchants: Mocked<
    Pick<
      MerchantApiService,
      | 'suggestMerchants'
      | 'addDescriptionLinks'
      | 'getMerchants'
      | 'checkDescriptionLinks'
      | 'undoDescriptionLinks'
    >
  >;
  let toast: Mocked<Pick<ToastService, 'success' | 'error'>>;
  let ruleApi: Mocked<
    Pick<MerchantRuleApiService, 'coverage' | 'previewMatches' | 'createRule' | 'createAndApply'>
  >;
  let counts: number[];
  let linked: number;
  let creates: CreateForGroup[];

  const text = (): string => fixture.nativeElement.textContent.replace(/\s+/g, ' ');
  const seen = (el: HTMLElement): string => visibleTo(el, '.sr-only');
  const heard = (el: HTMLElement): string => visibleTo(el, '[aria-hidden="true"]');
  const visibleTo = (el: HTMLElement, hidden: string): string => {
    const copy: HTMLElement = el.cloneNode(true) as HTMLElement;
    copy.querySelectorAll(hidden).forEach((node) => node.remove());
    return (copy.textContent ?? '').replace(/\s+/g, ' ').replace(/ ,/g, ',').trim();
  };
  const rows = (): HTMLElement[] =>
    Array.from(fixture.nativeElement.querySelectorAll('[data-testid=group-row] > [role=group]'));
  const offer = (): HTMLElement | null =>
    fixture.nativeElement.querySelector('[data-testid=rule-offer]');
  const names = (): string[] =>
    Array.from(
      fixture.nativeElement.querySelectorAll('[data-testid=group-name]') as NodeListOf<HTMLElement>,
    ).map((e) => e.textContent!.trim());
  const checkboxes = (): HTMLInputElement[] =>
    Array.from(fixture.nativeElement.querySelectorAll('[data-testid=variant-row] input'));
  const status = (): string =>
    (
      fixture.nativeElement.querySelector('[data-testid=link-result-announcement]')?.textContent ??
      ''
    ).trim();
  const key = (target: HTMLElement, k: string): KeyboardEvent => {
    const event = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    fixture.detectChanges();
    return event;
  };
  const create = async (): Promise<void> => {
    fixture = TestBed.createComponent(UnlinkedGroupsComponent);
    component = fixture.componentInstance;
    counts = [];
    linked = 0;
    creates = [];
    component.unlinkedCountChange.subscribe((n: number) => counts.push(n));
    component.linked.subscribe(() => linked++);
    component.createMerchant.subscribe((c: CreateForGroup) => creates.push(c));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  beforeEach(() => {
    transactions = {
      getDescriptionGroups: vi.fn().mockReturnValue(of(pageOf([taco, fuel, kroger], 30))),
    };
    merchants = {
      suggestMerchants: vi.fn().mockImplementation((names: string[]) =>
        of(
          names.map((name) => ({
            name,
            merchants: name === 'KROGER' ? [merchant(1, 'Kroger')] : [],
          })),
        ),
      ),
      addDescriptionLinks: vi.fn().mockReturnValue(of(RESULT)),
      checkDescriptionLinks: vi.fn().mockReturnValue(of({ merchantId: 5, warnings: [] })),
      undoDescriptionLinks: vi.fn().mockReturnValue(
        of({
          linksRestored: 1,
          linksSkipped: 0,
          transactionsRestored: 0,
          skippedTransactionIds: [],
        }),
      ),
      getMerchants: vi
        .fn()
        .mockReturnValue(
          of({ content: [], page: { totalElements: 0, totalPages: 0, number: 0, size: 50 } }),
        ),
    };
    toast = { success: vi.fn(), error: vi.fn() };
    ruleApi = {
      coverage: vi.fn().mockReturnValue(of({ merchantId: 5, coveredDescriptions: [], rules: [] })),
      previewMatches: vi.fn().mockReturnValue(new Subject()),
      createRule: vi.fn().mockReturnValue(of(9)),
      createAndApply: vi.fn(),
    };
    TestBed.configureTestingModule({
      imports: [UnlinkedGroupsComponent],
      providers: [
        { provide: TransactionApiService, useValue: transactions },
        { provide: MerchantApiService, useValue: merchants },
        { provide: ToastService, useValue: toast },
        { provide: MerchantRuleApiService, useValue: ruleApi },
      ],
    });
  });

  it('should load the unlinked groups with their counts, a look-alike marker and suggestions', async () => {
    await create();

    expect(transactions.getDescriptionGroups).toHaveBeenCalledWith({
      search: '',
      unlinkedOnly: true,
      page: 0,
      size: GROUP_PAGE_SIZE,
    });
    expect(names()).toEqual(['TACO BELL', 'KROGER FUEL CTR', 'KROGER']);
    expect(text()).toContain('3 of 30 groups shown');
    const countsLines: HTMLElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('[data-testid=group-counts]'),
    );
    expect(countsLines.map(seen)).toContain('3 variants · 6 transactions');
    expect(countsLines.map(heard)).toContain('3 variants, 6 transactions');
    const markers: HTMLElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('[data-testid=similar-marker]'),
    );
    expect(markers).toHaveLength(2);
    expect(markers[0].getAttribute('title')).toBe('Looks like KROGER');
    expect(counts).toEqual([40]);
    expect(merchants.suggestMerchants).toHaveBeenCalledWith(
      ['TACO BELL', 'KROGER FUEL CTR', 'KROGER'],
      5,
    );
    expect(component.suggestionsFor(kroger).map((m) => m.name)).toEqual(['Kroger']);
  });

  it('should show a skeleton while the first load runs', async () => {
    transactions.getDescriptionGroups.mockReturnValue(new Subject<DescriptionGroupPage>());

    await create();

    expect(fixture.nativeElement.querySelector('[data-testid=unlinked-loading]')).not.toBeNull();
  });

  it('should offer Retry when the load fails, and recover', async () => {
    transactions.getDescriptionGroups.mockReturnValueOnce(throwError(() => new Error('down')));
    await create();
    const failed = fixture.nativeElement.querySelector('[data-testid=unlinked-failed]');
    const failedReads: number = timesRead(fixture.nativeElement, "Couldn't load the descriptions.");

    fixture.nativeElement.querySelector('[data-testid=unlinked-retry]').click();
    fixture.detectChanges();

    expect(failed).not.toBeNull();
    expect(names()).toEqual(['TACO BELL', 'KROGER FUEL CTR', 'KROGER']);
    expect(failedReads).toBe(1);
  });

  it('should announce a failed load and then the groups from the same status region', async () => {
    transactions.getDescriptionGroups.mockReturnValueOnce(throwError(() => new Error('down')));
    await create();
    const region: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid=unlinked-status]',
    );
    const failedText: string | null = region.textContent?.trim() ?? null;

    fixture.nativeElement.querySelector('[data-testid=unlinked-retry]').click();
    fixture.detectChanges();

    expect(failedText).toBe("Couldn't load the descriptions.");
    expect(fixture.nativeElement.querySelector('[data-testid=unlinked-status]')).toBe(region);
    expect(region.getAttribute('role')).toBe('status');
    expect(region.textContent?.trim()).toBe('3 of 30 groups shown · 40 not linked yet');
  });

  it('should move focus to the search box when Retry is pressed', async () => {
    transactions.getDescriptionGroups.mockReturnValueOnce(throwError(() => new Error('down')));
    await create();
    document.body.appendChild(fixture.nativeElement);
    const retry: HTMLButtonElement = fixture.nativeElement.querySelector(
      '[data-testid=unlinked-retry]',
    );
    retry.focus();

    retry.click();
    fixture.detectChanges();

    expect(document.activeElement).toBe(fixture.nativeElement.querySelector('input[type=search]'));
    fixture.nativeElement.remove();
  });

  it('should separate thousands in the progress line and handle a one-variant group', async () => {
    transactions.getDescriptionGroups.mockReturnValue(of(pageOf([kroger], 1234, 5000)));

    await create();

    expect(text()).toContain('1 of 1,234 groups shown');
    expect(seen(fixture.nativeElement.querySelector('[data-testid=group-counts]'))).toBe(
      '1 variant · 2 transactions',
    );
  });

  it('should say every description is linked when nothing is left, and no match for a search', async () => {
    transactions.getDescriptionGroups.mockReturnValue(of(pageOf([], 0, 0)));
    await create();
    const allLinked: string = text();
    const allLinkedReads: number = timesRead(fixture.nativeElement, 'Every description is linked');

    vi.useFakeTimers();
    component.onSearch('kroger -fuel');
    vi.advanceTimersByTime(300);
    vi.useRealTimers();
    fixture.detectChanges();

    expect(allLinked).toContain('Every description is linked');
    expect(transactions.getDescriptionGroups).toHaveBeenLastCalledWith(
      expect.objectContaining({ search: 'kroger -fuel', page: 0 }),
    );
    expect(text()).toContain('No unlinked descriptions match');
    expect(allLinkedReads).toBe(1);
    expect(timesRead(fixture.nativeElement, 'No unlinked descriptions match')).toBe(1);
  });

  it('should show more by reloading from the top with a bigger page', async () => {
    await create();

    fixture.nativeElement.querySelector('[data-testid=show-more]').click();

    expect(transactions.getDescriptionGroups).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 0, size: 3 + GROUP_PAGE_SIZE }),
    );
  });

  it('should move between groups with the arrows and open and close one with right and left', async () => {
    await create();
    rows()[0].focus();

    key(rows()[0], 'ArrowDown');
    const moved: Element | null = document.activeElement;
    key(rows()[1], 'ArrowRight');
    const ticks: boolean[] = checkboxes().map((c) => c.checked);
    key(rows()[1], 'ArrowLeft');

    expect(moved).toBe(rows()[1]);
    expect(rows().map((r) => r.getAttribute('tabindex'))).toEqual(['-1', '0', '-1']);
    expect(ticks).toEqual([true, true, true]);
    expect(checkboxes()).toHaveLength(0);
  });

  it('should send typing on a row to its merchant field', async () => {
    await create();
    rows()[2].focus();

    const event = key(rows()[2], 'k');

    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Merchant for KROGER');
    expect((document.activeElement as HTMLInputElement).value).toBe('k');
  });

  it('should untick a range of variants with a shift-click', async () => {
    await create();
    component.setExpanded(fuel, true);
    fixture.detectChanges();

    checkboxes()[0].click();
    checkboxes()[2].dispatchEvent(new MouseEvent('click', { shiftKey: true, bubbles: true }));
    fixture.detectChanges();

    expect(checkboxes().map((c) => c.checked)).toEqual([false, false, false]);
    expect(component.tickedVariants(fuel)).toEqual([]);
  });

  it('should untick a range with a shift-click on the label text and keep focus on the box', async () => {
    await create();
    component.setExpanded(fuel, true);
    fixture.detectChanges();
    const labelText = (i: number): HTMLElement =>
      fixture.nativeElement.querySelectorAll('[data-testid=variant-row] label > span')[i];

    labelText(0).click();
    fixture.detectChanges();
    labelText(2).dispatchEvent(
      new MouseEvent('click', { shiftKey: true, bubbles: true, cancelable: true }),
    );
    fixture.detectChanges();

    expect(checkboxes().map((c) => c.checked)).toEqual([false, false, false]);
    expect(document.activeElement).toBe(checkboxes()[2]);
  });

  it('should link the ticked variants, drop the group and move focus to the next one', async () => {
    await create();
    component.setExpanded(fuel, true);
    fixture.detectChanges();
    checkboxes()[1].click();
    fixture.detectChanges();

    component.linkGroup(component.groups()[1], fuelCenter);
    fixture.detectChanges();
    await fixture.whenStable();
    const remaining = component.groups()[1];

    expect(merchants.addDescriptionLinks).toHaveBeenCalledWith(5, [
      'KROGER FUEL CTR #1',
      'KROGER FUEL CTR #3',
    ]);
    expect(remaining.variants.map((v) => v.description)).toEqual(['KROGER FUEL CTR #2']);
    expect(counts).toEqual([40, 38]);
    expect(linked).toBe(1);
    expect(toast.success).not.toHaveBeenCalled();
    expect(status()).toBe('Linked 1 to Kroger Fuel Center · no transactions filled');

    fixture.detectChanges();
    checkboxes()[0].click();
    component.linkGroup(remaining, fuelCenter);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(names()).toEqual(['TACO BELL', 'KROGER']);
    expect(text()).toContain('2 of 29 groups shown');
    expect(counts).toEqual([40, 38, 37]);
    expect(document.activeElement).toBe(offer());
    expect(transactions.getDescriptionGroups).toHaveBeenCalledTimes(1);
  });

  describe('the rule offer', () => {
    const title = (): string =>
      (offer()?.querySelector('#rule-offer-title')?.textContent ?? '').replace(/\s+/g, ' ').trim();

    beforeEach(async () => {
      await create();
      component.linkGroup(fuel, fuelCenter);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    });

    it('should offer a rule with the group key as its keyword, where the group was, with focus', () => {
      expect(ruleApi.coverage).toHaveBeenCalledWith(
        5,
        fuel.variants.map((v) => v.description),
      );
      expect(title()).toBe('Also create rule: `kroger fuel ctr` → Kroger Fuel Center');
      const items: HTMLElement[] = Array.from(
        fixture.nativeElement.querySelectorAll('ul[aria-label="Unlinked description groups"] > li'),
      );
      expect(items.map((li) => li.dataset['testid'])).toEqual([
        'group-row',
        'rule-offer-row',
        'group-row',
      ]);
      expect(document.activeElement).toBe(offer());
      expect(ruleApi.createRule).not.toHaveBeenCalled();
    });

    it('should skip on Escape and move focus to the next group', async () => {
      key(offer()!, 'Escape');
      await fixture.whenStable();

      expect(offer()).toBeNull();
      expect(ruleApi.createRule).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(rows()[1]);
      expect(names()[1]).toBe('KROGER');
    });

    it('should create the rule on Enter, then move focus to the next group', async () => {
      key(offer()!, 'Enter');
      await fixture.whenStable();

      expect(ruleApi.createRule).toHaveBeenCalledWith({
        keywords: ['kroger fuel ctr'],
        matchType: 'OR',
        priority: 0,
        minAmount: null,
        maxAmount: null,
        merchantId: 5,
      });
      expect(offer()).toBeNull();
      expect(linked).toBe(2);
      expect(document.activeElement).toBe(rows()[1]);
    });

    it('should keep the edited offer, its tick, coverage and focus when its anchor row leaves', async () => {
      const card = (): RuleOfferComponent =>
        fixture.debugElement.query(By.directive(RuleOfferComponent)).componentInstance;
      const before: RuleOfferComponent = card();
      before.edit();
      before.form.controls.keywordsInput.setValue('kroger fuel');
      before.form.markAsDirty();
      before.fillBlanks.set(true);
      fixture.detectChanges();
      await fixture.whenStable();
      const typing: Element | null = document.activeElement;
      expect(offer()!.contains(typing)).toBe(true);

      component.groups.set([kroger]);
      fixture.detectChanges();
      await fixture.whenStable();

      const after: RuleOfferComponent = card();
      expect(after).not.toBe(before);
      expect(fixture.nativeElement.querySelector('[data-testid=rule-offer-row]')).toBeNull();
      expect(after.form.controls.keywordsInput.value).toBe('kroger fuel');
      expect(after.dirty()).toBe(true);
      expect(after.fillBlanks()).toBe(true);
      expect(after.coverageLoading()).toBe(false);
      expect(ruleApi.coverage).toHaveBeenCalledTimes(1);
      expect(offer()!.contains(document.activeElement)).toBe(true);
    });

    it('should drop the offer when the link is undone', () => {
      fixture.nativeElement.querySelector('[data-testid=link-result-undo]').click();
      fixture.detectChanges();

      expect(offer()).toBeNull();
    });
  });

  it('should replace a load that was in flight when a link finished, so the group stays gone', async () => {
    await create();
    const stale = new Subject<DescriptionGroupPage>();
    transactions.getDescriptionGroups.mockReturnValueOnce(stale);
    transactions.getDescriptionGroups.mockReturnValueOnce(of(pageOf([taco, kroger], 29, 37)));
    component.load();

    component.linkGroup(fuel, fuelCenter);
    stale.next(pageOf([taco, fuel, kroger], 30));
    fixture.detectChanges();

    expect(transactions.getDescriptionGroups).toHaveBeenCalledTimes(3);
    expect(stale.observed).toBe(false);
    expect(names()).toEqual(['TACO BELL', 'KROGER']);
  });

  it('should leave focus alone when the user moved it while the link ran', async () => {
    const reply = new Subject<typeof RESULT>();
    merchants.addDescriptionLinks.mockReturnValue(reply);
    await create();
    rows()[1].focus();
    component.linkGroup(fuel, fuelCenter);
    const search: HTMLInputElement = fixture.nativeElement.querySelector('input[type=search]');

    search.focus();
    reply.next(RESULT);
    reply.complete();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(names()).toEqual(['TACO BELL', 'KROGER']);
    expect(document.activeElement).toBe(search);
  });

  it('should start a shift-click range afresh once linked variants leave the group', async () => {
    await create();
    component.setExpanded(fuel, true);
    fixture.detectChanges();
    checkboxes()[0].click();
    checkboxes()[1].click();
    fixture.detectChanges();
    component.linkGroup(component.groups()[1], fuelCenter);
    fixture.detectChanges();
    await fixture.whenStable();

    checkboxes()[0].dispatchEvent(new MouseEvent('click', { shiftKey: true, bubbles: true }));
    fixture.detectChanges();

    expect(checkboxes().map((c) => c.checked)).toEqual([true, false]);
  });

  it('should keep failed variants in the group, still ticked, and say what failed', async () => {
    merchants.addDescriptionLinks.mockReturnValue(
      throwError(
        () => new HttpErrorResponse({ status: 400, error: { detail: 'Bad description' } }),
      ),
    );
    await create();

    component.linkGroup(fuel, fuelCenter);
    fixture.detectChanges();

    expect(names()).toContain('KROGER FUEL CTR');
    expect(component.tickedVariants(component.groups()[1])).toHaveLength(3);
    expect(toast.error).toHaveBeenCalledWith('Linked 0, 3 failed: Bad description');
    expect(linked).toBe(0);
  });

  describe('leaving while linking', () => {
    const UNDO = expect.objectContaining({ label: 'Undo' });
    const many = group(
      'shop',
      'SHOP',
      Array.from({ length: 1001 }, (_, i) => `SHOP #${i}`),
    );
    const leaveMidLink = async (): Promise<Subject<DescriptionLinkResult>[]> => {
      const batches = [0, 1, 2].map(() => new Subject<DescriptionLinkResult>());
      batches.forEach((batch) => merchants.addDescriptionLinks.mockReturnValueOnce(batch));
      transactions.getDescriptionGroups.mockReturnValue(of(pageOf([many])));
      await create();
      component.linkGroup(many, fuelCenter);
      transactions.getDescriptionGroups.mockClear();
      fixture.destroy();
      return batches;
    };
    const answer = (batch: Subject<DescriptionLinkResult>, linkedCount: number): void => {
      batch.next({ ...RESULT, linkedCount });
      batch.complete();
    };

    it('should send every batch and then say what was linked', async () => {
      const batches = await leaveMidLink();

      answer(batches[0], 500);
      answer(batches[1], 500);
      expect(toast.success).not.toHaveBeenCalled();
      answer(batches[2], 1);

      expect(merchants.addDescriptionLinks.mock.calls.map(([, sent]) => sent.length)).toEqual([
        500, 500, 1,
      ]);
      expect(toast.success.mock.calls).toEqual([
        ['Linked 1,001 to Kroger Fuel Center · no transactions filled', undefined, UNDO],
      ]);
      expect(toast.error).not.toHaveBeenCalled();
      expect(linked).toBe(0);
      expect(transactions.getDescriptionGroups).not.toHaveBeenCalled();
    });

    it("should carry on past a failed batch and show the server's reason", async () => {
      const batches = await leaveMidLink();

      answer(batches[0], 500);
      batches[1].error({ status: 400, error: { detail: 'Too long.' } });
      answer(batches[2], 1);

      expect(merchants.addDescriptionLinks).toHaveBeenCalledTimes(3);
      expect(toast.error.mock.calls).toEqual([
        ['Linked 501, 500 failed: Too long.', undefined, UNDO],
      ]);
      expect(toast.success).not.toHaveBeenCalled();
    });

    it.each([
      [false, 'success', ['Link undone']],
      [
        true,
        'error',
        [
          "Couldn't undo the whole link. Some of it may still be in place. Changed since.",
          undefined,
          expect.objectContaining({ label: 'Retry undo' }),
        ],
      ],
    ] as const)('should finish an undo and report it (fails: %s)', async (fails, kind, message) => {
      await create();
      component.linkGroup(taco, fuelCenter);
      const pending = new Subject<ReturnType<typeof undoReply>>();
      merchants.undoDescriptionLinks.mockReturnValue(pending);
      component.linkFlow.undo();
      transactions.getDescriptionGroups.mockClear();

      fixture.destroy();
      if (fails) pending.error({ status: 409, error: { detail: 'Changed since.' } });
      else {
        pending.next(undoReply(1));
        pending.complete();
      }

      expect(toast[kind].mock.calls).toEqual([message]);
      expect(transactions.getDescriptionGroups).not.toHaveBeenCalled();
    });

    it('should not start linking when the page closes during the look-alike check', async () => {
      const check = new Subject<DescriptionLinkCheck>();
      merchants.checkDescriptionLinks.mockReturnValue(check);
      await create();
      component.linkGroup(taco, fuelCenter);

      fixture.destroy();
      check.next({ merchantId: 5, warnings: [] });

      expect(merchants.addDescriptionLinks).not.toHaveBeenCalled();
    });
  });

  describe('the look-alike guard', () => {
    const krogerMerchant = merchant(1, 'Kroger');
    const fuelWarning: LookAlikeWarning = {
      groupName: 'KROGER FUEL CTR',
      words: ['FUEL', 'CTR'],
      missingWords: [],
      descriptions: ['KROGER FUEL CTR #1', 'KROGER FUEL CTR #2', 'KROGER FUEL CTR #3'],
      merchants: [fuelCenter],
      nextToGroup: null,
    };
    const guard = (): HTMLElement | null =>
      fixture.nativeElement.querySelector('[data-testid=link-guard]');
    const click = (testId: string): void => {
      fixture.nativeElement.querySelector(`[data-testid=${testId}]`).click();
      fixture.detectChanges();
    };

    beforeEach(async () => {
      merchants.checkDescriptionLinks.mockReturnValue(
        of({ merchantId: 1, warnings: [fuelWarning] }),
      );
      await create();
      component.linkGroup(fuel, krogerMerchant);
      fixture.detectChanges();
    });

    it('should hold the link and say why when the group looks like another merchant', () => {
      expect(merchants.checkDescriptionLinks).toHaveBeenCalledWith(1, fuelWarning.descriptions);
      expect(merchants.addDescriptionLinks).not.toHaveBeenCalled();
      expect(guard()?.textContent).toContain(
        "All 3 of these contain FUEL and CTR, which Kroger doesn't. Kroger Fuel Center exists.",
      );
      expect(rows()[1].contains(guard())).toBe(true);
    });

    it('should link nothing and untick the group on Leave those out', () => {
      click('link-guard-leave-out');

      expect(merchants.addDescriptionLinks).not.toHaveBeenCalled();
      expect(guard()).toBeNull();
      expect(component.tickedVariants(fuel)).toEqual([]);
      expect(names()).toContain('KROGER FUEL CTR');
      expect(document.activeElement).toBe(rows()[1]);
    });

    it('should link nothing and keep the warning and the ticks when answered during an undo', () => {
      component.linkFlow.undoing.set(true);

      click('link-guard-anyway');
      component.onGuardLeaveOut(component.groups()[1], ['KROGER FUEL CTR #3']);
      fixture.detectChanges();

      expect(merchants.addDescriptionLinks).not.toHaveBeenCalled();
      expect(guard()).not.toBeNull();
      expect(component.tickedVariants(component.groups()[1])).toHaveLength(3);
    });

    it('should link every variant on Link anyway', () => {
      click('link-guard-anyway');

      expect(merchants.addDescriptionLinks).toHaveBeenCalledWith(1, fuelWarning.descriptions);
      expect(names()).toEqual(['TACO BELL', 'KROGER']);
    });

    it('should cancel on Escape and go back to the row', () => {
      guard()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      fixture.detectChanges();

      expect(guard()).toBeNull();
      expect(merchants.addDescriptionLinks).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(rows()[1]);
    });
  });

  describe('when the look-alike check fails', () => {
    const guard = (): HTMLElement | null =>
      fixture.nativeElement.querySelector('[data-testid=link-guard]');
    const click = (testId: string): void => {
      fixture.nativeElement.querySelector(`[data-testid=${testId}]`).click();
      fixture.detectChanges();
    };

    beforeEach(async () => {
      merchants.checkDescriptionLinks.mockReturnValue(throwError(() => new Error('down')));
      await create();
      component.linkGroup(taco, fuelCenter);
      fixture.detectChanges();
    });

    it('should link nothing, say so in the row and free the row', () => {
      expect(merchants.addDescriptionLinks).not.toHaveBeenCalled();
      expect(guard()?.textContent).toContain("Couldn't check for look-alikes");
      expect(rows()[0].contains(guard())).toBe(true);
      expect(component.isLinking(taco)).toBe(false);
    });

    it('should check again on Try again and link when that succeeds', () => {
      merchants.checkDescriptionLinks.mockClear();
      merchants.checkDescriptionLinks.mockReturnValue(of({ merchantId: 5, warnings: [] }));

      click('link-guard-try-again');

      expect(merchants.checkDescriptionLinks.mock.calls).toEqual([
        [5, ['TACO BELL #1', 'TACO BELL #2']],
      ]);
      expect(merchants.addDescriptionLinks).toHaveBeenCalledWith(5, [
        'TACO BELL #1',
        'TACO BELL #2',
      ]);
      expect(guard()).toBeNull();
    });

    it('should link the same descriptions on Link anyway without checking again', () => {
      merchants.checkDescriptionLinks.mockClear();

      click('link-guard-anyway');

      expect(merchants.checkDescriptionLinks).not.toHaveBeenCalled();
      expect(merchants.addDescriptionLinks).toHaveBeenCalledWith(5, [
        'TACO BELL #1',
        'TACO BELL #2',
      ]);
    });
  });

  it('should undo the last link from the status line and reload the list and the counts', async () => {
    const result: DescriptionLinkResult = { ...RESULT, linkedCount: 3, transactionsFilled: 6 };
    merchants.addDescriptionLinks.mockReturnValue(of(result));
    await create();
    component.linkGroup(fuel, fuelCenter);
    fixture.detectChanges();
    expect(status()).toBe('Linked 3 to Kroger Fuel Center · 6 transactions filled');
    transactions.getDescriptionGroups.mockClear();
    transactions.getDescriptionGroups.mockReturnValue(of(pageOf([taco, fuel, kroger], 30, 40)));

    fixture.nativeElement.querySelector('[data-testid=link-result-undo]').click();
    fixture.detectChanges();

    expect(merchants.undoDescriptionLinks).toHaveBeenCalledWith(result);
    expect(status()).toBe('Link undone');
    expect(linked).toBe(2);
    expect(transactions.getDescriptionGroups).toHaveBeenCalledTimes(1);
    expect(names()).toEqual(['TACO BELL', 'KROGER FUEL CTR', 'KROGER']);
    expect(counts.at(-1)).toBe(40);

    fixture.nativeElement.querySelector('[data-testid=link-result-dismiss]').click();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid=link-result]')).toBeNull();
  });

  it('should retry a partly failed undo from the status line', async () => {
    const result: DescriptionLinkResult = { ...RESULT, linkedCount: 3, transactionsFilled: 6 };
    merchants.addDescriptionLinks.mockReturnValue(of(result));
    await create();
    component.linkGroup(fuel, fuelCenter);
    fixture.detectChanges();
    merchants.undoDescriptionLinks.mockReturnValueOnce(throwError(() => new Error('down')));
    const undo = (): HTMLButtonElement =>
      fixture.nativeElement.querySelector('[data-testid=link-result-undo]');

    undo().click();
    fixture.detectChanges();
    const failed: string = status();
    undo().click();
    fixture.detectChanges();

    expect(failed).toBe("Couldn't undo the whole link. Some of it may still be in place.");
    expect(merchants.undoDescriptionLinks).toHaveBeenCalledTimes(2);
    expect(merchants.undoDescriptionLinks).toHaveBeenLastCalledWith(result);
    expect(status()).toBe('Link undone');
    expect(undo()).toBeNull();
  });

  it('should count what was linked this visit next to what is left, and take an undone link back off', async () => {
    const result: DescriptionLinkResult = { ...RESULT, linkedCount: 3 };
    merchants.addDescriptionLinks.mockReturnValue(of(result));
    await create();
    const progress = (): string =>
      fixture.nativeElement.querySelector('[data-testid=unlinked-progress]').textContent.trim();

    component.linkGroup(fuel, fuelCenter);
    fixture.detectChanges();
    const afterLink: string = progress();
    transactions.getDescriptionGroups.mockReturnValue(of(pageOf([taco, fuel, kroger], 30, 40)));
    merchants.undoDescriptionLinks.mockReturnValue(of(undoReply(3)));
    component.linkFlow.undo();
    fixture.detectChanges();

    expect(afterLink).toBe('2 of 29 groups shown · 37 not linked yet · 3 linked this visit');
    expect(progress()).toBe('3 of 30 groups shown · 40 not linked yet');
  });

  it('should take only the links an undo restored off the visit count, and the rest when it is retried', async () => {
    merchants.addDescriptionLinks.mockReturnValue(of({ ...RESULT, linkedCount: 3 }));
    await create();
    const visit = (): string =>
      fixture.nativeElement
        .querySelector('[data-testid=unlinked-progress]')
        .textContent.trim()
        .split(' · ')
        .slice(2)
        .join(' · ');
    component.linkGroup(fuel, fuelCenter);
    fixture.detectChanges();
    merchants.undoDescriptionLinks.mockReturnValueOnce(throwError(() => new Error('down')));

    component.linkFlow.undo();
    fixture.detectChanges();
    const afterFailure: string = visit();
    merchants.undoDescriptionLinks.mockReturnValueOnce(of({ ...undoReply(2), linksSkipped: 1 }));
    component.linkFlow.undo();
    fixture.detectChanges();

    expect(afterFailure).toBe('3 linked this visit');
    expect(visit()).toBe('1 linked this visit');
  });

  it('should list the keyboard shortcuts as keys', async () => {
    await create();

    const keys: string[] = Array.from(
      fixture.nativeElement.querySelectorAll(
        '[data-testid=unlinked-keys] kbd',
      ) as NodeListOf<HTMLElement>,
    ).map((k) => k.textContent!.trim());

    expect(keys).toEqual(['↑', '↓', '→', 'A–Z', 'Enter', '−word']);
  });

  it('should not start another link while an undo runs', async () => {
    await create();
    component.linkGroup(fuel, fuelCenter);
    fixture.detectChanges();
    merchants.undoDescriptionLinks.mockReturnValue(new Subject<never>());
    component.linkFlow.undo();
    merchants.checkDescriptionLinks.mockClear();

    component.linkGroup(taco, fuelCenter);

    expect(merchants.checkDescriptionLinks).not.toHaveBeenCalled();
  });

  it('should refuse to link a group with nothing ticked', async () => {
    await create();
    component.setExpanded(kroger, true);
    fixture.detectChanges();
    checkboxes()[0].click();

    component.linkGroup(kroger, fuelCenter);

    expect(merchants.addDescriptionLinks).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith('Tick at least one description to link.');
  });

  it('should ask the host to create a merchant, then offer the new one in that group', async () => {
    await create();

    component.onCreate(fuel, 'KROGER FUEL CTR');
    component.merchantCreated('kroger fuel ctr', fuelCenter);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(creates).toEqual([{ key: 'kroger fuel ctr', name: 'KROGER FUEL CTR' }]);
    expect(component.suggestionsFor(fuel)[0]).toEqual(fuelCenter);
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Merchant for KROGER FUEL CTR');
    expect((document.activeElement as HTMLInputElement).value).toBe('Kroger Fuel Center');
  });

  it("should refresh the other groups' suggestions so they can offer a new merchant", async () => {
    await create();
    merchants.suggestMerchants.mockClear();
    merchants.suggestMerchants.mockReturnValueOnce(
      of([
        { name: 'TACO BELL', merchants: [] },
        { name: 'KROGER', merchants: [merchant(1, 'Kroger'), fuelCenter] },
      ]),
    );

    component.merchantCreated('kroger fuel ctr', fuelCenter);

    expect(merchants.suggestMerchants).toHaveBeenCalledWith(['TACO BELL', 'KROGER'], 5);
    expect(component.suggestionsFor(kroger)).toContainEqual(fuelCenter);
    expect(component.suggestionsFor(fuel)[0]).toEqual(fuelCenter);
  });

  it('should keep a refreshed suggestion when an older answer arrives after it', async () => {
    const first = new Subject<MerchantSuggestion[]>();
    merchants.suggestMerchants.mockReturnValueOnce(first);
    await create();
    merchants.suggestMerchants.mockReturnValueOnce(
      of([{ name: 'KROGER', merchants: [merchant(1, 'Kroger'), fuelCenter] }]),
    );

    component.merchantCreated('kroger fuel ctr', fuelCenter);
    first.next([{ name: 'KROGER', merchants: [merchant(1, 'Kroger')] }]);
    first.complete();

    expect(component.suggestionsFor(kroger)).toContainEqual(fuelCenter);
  });

  it('should retry a failed suggestions batch', async () => {
    merchants.suggestMerchants.mockReturnValueOnce(throwError(() => new Error('down')));

    await create();

    expect(merchants.suggestMerchants).toHaveBeenCalledTimes(2);
    expect(component.suggestionsFor(kroger).map((m) => m.name)).toEqual(['Kroger']);
  });
});
