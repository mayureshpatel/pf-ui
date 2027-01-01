import { vi, Mocked } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of, Subject, throwError } from 'rxjs';
import { Merchant } from '@models/merchant.model';
import {
  MerchantRuleCoverage,
  MerchantRuleMatchPreview,
  MerchantRuleOverlap,
} from '@models/merchant-rule.model';
import { ToastService } from '@core/services/toast.service';
import { MerchantRuleApiService } from '@features/settings/merchant-rules/merchant-rule-api.service';
import { overlapSentence, RuleOfferComponent, RuleOfferMemory } from './rule-offer.component';

const KROGER: Merchant = {
  id: 10,
  userId: 1,
  name: 'Kroger',
  city: null,
  state: null,
  postalCode: null,
  country: null,
};
const STORE = 'KROGER #431';
const STORE_2 = 'KROGER #12';
const NOT_COVERED: MerchantRuleCoverage = { merchantId: 10, coveredDescriptions: [], rules: [] };

const fuelWins: MerchantRuleOverlap = {
  outcome: 'OTHER_WINS',
  reason: 'LONGER_KEYWORDS',
  merchantId: 11,
  merchantName: 'Kroger Fuel Center',
  rule: { id: 3, keywords: ['kroger fuel'], merchantName: 'Kroger Fuel Center', priority: 0 },
  descriptionCount: 6,
  transactionCount: 14,
  descriptions: ['KROGER FUEL #1'],
};

const previewOf = (over: Partial<MerchantRuleMatchPreview> = {}): MerchantRuleMatchPreview => ({
  targetMerchantName: 'Kroger',
  totalMatches: 12,
  willAssignCount: 3,
  losesToOtherRuleCount: 0,
  alreadyHasMerchantCount: 9,
  linkedCount: 0,
  truncated: false,
  rows: [],
  willAssignIds: [101, 102, 103],
  overlaps: [],
  ...over,
});

describe('RuleOfferComponent', () => {
  let fixture: ComponentFixture<RuleOfferComponent>;
  let component: RuleOfferComponent;
  let ruleApi: Mocked<
    Pick<MerchantRuleApiService, 'coverage' | 'previewMatches' | 'createRule' | 'createAndApply'>
  >;
  let toast: Mocked<Pick<ToastService, 'success' | 'error'>>;
  let created: number;
  let skipped: number;

  const el = (testId: string): HTMLElement | null =>
    fixture.nativeElement.querySelector(`[data-testid=${testId}]`);
  const all = (testId: string): string[] =>
    Array.from(
      fixture.nativeElement.querySelectorAll(`[data-testid=${testId}]`) as NodeListOf<HTMLElement>,
    ).map((e) => e.textContent!.replace(/\s+/g, ' ').trim());
  const title = (): string =>
    (fixture.nativeElement.querySelector('#rule-offer-title')?.textContent ?? '')
      .replace(/\s+/g, ' ')
      .trim();
  const settle = (): void => {
    vi.advanceTimersByTime(300);
    fixture.detectChanges();
  };
  const press = (target: HTMLElement, key: string): void => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    fixture.detectChanges();
  };
  const create = (
    descriptions: string[] = [STORE, STORE_2],
    memory: RuleOfferMemory | null = null,
  ): void => {
    fixture = TestBed.createComponent(RuleOfferComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('merchant', KROGER);
    fixture.componentRef.setInput('descriptions', descriptions);
    fixture.componentRef.setInput('memory', memory);
    fixture.componentRef.setInput('initialKeyword', 'kroger');
    created = 0;
    skipped = 0;
    component.created.subscribe(() => created++);
    component.skip.subscribe(() => skipped++);
    fixture.detectChanges();
  };

  beforeEach(() => {
    vi.useFakeTimers();
    ruleApi = {
      coverage: vi.fn().mockReturnValue(of(NOT_COVERED)),
      previewMatches: vi.fn().mockReturnValue(of(previewOf())),
      createRule: vi.fn().mockReturnValue(of(9)),
      createAndApply: vi.fn().mockReturnValue(of({ ruleId: 9, merchantId: 10, changes: [] })),
    };
    toast = { success: vi.fn(), error: vi.fn() };
    TestBed.configureTestingModule({
      imports: [RuleOfferComponent],
      providers: [
        { provide: MerchantRuleApiService, useValue: ruleApi },
        { provide: ToastService, useValue: toast },
      ],
    });
  });

  afterEach(() => vi.useRealTimers());

  it('should offer the group key as the keyword and preview what the rule matches', () => {
    create();
    settle();

    expect(ruleApi.coverage).toHaveBeenCalledWith(10, [STORE, STORE_2]);
    expect(title()).toBe('Also create rule: `kroger` → Kroger');
    expect(ruleApi.previewMatches).toHaveBeenCalledWith(
      expect.objectContaining({ keywords: ['kroger'], merchantId: 10, ruleId: null }),
    );
    expect(el('rule-offer-matches')?.textContent?.trim()).toBe(
      'Matches 12 transactions; would fill 3 blank ones.',
    );
    expect(ruleApi.createRule).not.toHaveBeenCalled();
    expect(ruleApi.createAndApply).not.toHaveBeenCalled();
  });

  it('PF-996: should count only changes made after opening the editor as unsaved', () => {
    create();
    settle();

    component.form.markAsDirty();
    expect(component.dirty()).toBe(false);

    component.edit();
    expect(component.dirty()).toBe(true);

    component.form.markAsPristine();
    expect(component.dirty()).toBe(false);
  });

  it('should name the merchant that wins shared descriptions, and why', () => {
    ruleApi.previewMatches.mockReturnValue(of(previewOf({ overlaps: [fuelWins] })));

    create();
    settle();

    expect(all('rule-offer-overlap')).toEqual([
      'Kroger Fuel Center wins on 6 descriptions: longer keywords',
    ]);
  });

  it('should word each overlap outcome and reason', () => {
    expect(overlapSentence({ ...fuelWins, reason: 'LINK', descriptionCount: 1 })).toBe(
      'Kroger Fuel Center wins on 1 description: linked descriptions',
    );
    expect(
      overlapSentence({ ...fuelWins, outcome: 'THIS_RULE_WINS', reason: 'HIGHER_PRIORITY' }),
    ).toBe('This rule takes 6 descriptions from Kroger Fuel Center: higher priority');
  });

  it('should say a rule already covers the group, and offer none', () => {
    ruleApi.coverage.mockReturnValue(
      of({
        merchantId: 10,
        coveredDescriptions: [STORE, STORE_2],
        rules: [{ id: 4, keywords: ['kroger'], merchantName: 'Kroger', priority: 0 }],
      }),
    );

    create();
    settle();

    expect(el('rule-offer-covered')?.textContent?.trim()).toBe('A rule already covers this');
    expect(fixture.nativeElement.textContent).toContain('`kroger` → Kroger');
    expect(el('rule-offer-create')).toBeNull();
    el('rule-offer-ok')!.click();
    expect(skipped).toBe(1);
  });

  it('should still offer the rule when only some descriptions are covered', () => {
    ruleApi.coverage.mockReturnValue(
      of({ merchantId: 10, coveredDescriptions: [STORE], rules: [] }),
    );

    create();
    settle();

    expect(el('rule-offer-covered')).toBeNull();
    expect(el('rule-offer-create')).not.toBeNull();
  });

  it('should still offer the rule when the coverage check fails', () => {
    ruleApi.coverage.mockReturnValue(throwError(() => new Error('down')));

    create();
    settle();

    expect(el('rule-offer-create')).not.toBeNull();
  });

  it('should check coverage again when the card is rebuilt after the check failed', () => {
    const memory: RuleOfferMemory = {};
    ruleApi.coverage.mockReturnValue(throwError(() => new Error('down')));
    create([STORE, STORE_2], memory);
    settle();
    fixture.destroy();
    ruleApi.coverage.mockReturnValue(of(NOT_COVERED));

    create([STORE, STORE_2], memory);
    settle();

    expect(ruleApi.coverage).toHaveBeenCalledTimes(2);
    expect(memory.coverage).toEqual(NOT_COVERED);
  });

  it('should create nothing on Enter while the coverage check is still running', () => {
    const reply = new Subject<MerchantRuleCoverage>();
    ruleApi.coverage.mockReturnValue(reply);
    create();
    settle();

    press(el('rule-offer')!, 'Enter');
    component.submit();

    expect(fixture.nativeElement.textContent).toContain('Checking the rules for Kroger…');
    expect(ruleApi.createRule).not.toHaveBeenCalled();
    expect(skipped).toBe(0);
  });

  it('should announce the coverage check, then a failed create, from the same status region', () => {
    const reply = new Subject<MerchantRuleCoverage>();
    ruleApi.coverage.mockReturnValue(reply);
    const failure = throwError(
      () => new HttpErrorResponse({ status: 400, error: { detail: 'Keyword too long.' } }),
    );
    ruleApi.createRule.mockReturnValue(failure);
    ruleApi.createAndApply.mockReturnValue(failure);
    create();
    settle();
    const region: HTMLElement = el('rule-offer-status')!;
    const checking: string = (region.textContent ?? '').trim();

    reply.next({ merchantId: 10, coveredDescriptions: [], rules: [] });
    reply.complete();
    settle();
    component.submit();
    settle();

    expect(checking).toBe('Checking the rules for Kroger…');
    expect(el('rule-offer-status')).toBe(region);
    expect((region.textContent ?? '').trim()).toBe('Keyword too long.');
    expect(el('rule-offer-error')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('should dismiss on Enter when a rule already covers the group', () => {
    ruleApi.coverage.mockReturnValue(
      of({ merchantId: 10, coveredDescriptions: [STORE, STORE_2], rules: [] }),
    );
    create();

    press(el('rule-offer')!, 'Enter');

    expect(skipped).toBe(1);
    expect(ruleApi.createRule).not.toHaveBeenCalled();
  });

  it('should wait for the new preview before creating while "Also fill" is ticked', () => {
    create();
    settle();
    (el('rule-offer-fill') as HTMLInputElement).click();
    fixture.detectChanges();

    component.form.controls.priority.setValue(3);
    fixture.detectChanges();
    const waiting: boolean = (el('rule-offer-create') as HTMLButtonElement).disabled;
    component.submit();
    const sentWhileWaiting: number = ruleApi.createRule.mock.calls.length;
    settle();
    el('rule-offer-create')!.click();
    fixture.detectChanges();

    expect(waiting).toBe(true);
    expect(sentWhileWaiting).toBe(0);
    expect(ruleApi.createRule).not.toHaveBeenCalled();
    expect(ruleApi.createAndApply).toHaveBeenCalledWith({
      rule: expect.objectContaining({ priority: 3 }),
      transactionIds: [101, 102, 103],
    });
  });

  it('should still say the rule was created when the card closed while it was saving', () => {
    const reply = new Subject<number>();
    ruleApi.createRule.mockReturnValue(reply);
    create();
    settle();
    el('rule-offer-create')!.click();

    fixture.destroy();
    reply.next(9);
    reply.complete();

    expect(toast.success).toHaveBeenCalledWith('Rule created', '`kroger` → Kroger');
    expect(created).toBe(0);
  });

  it('should say why the rule was not created when the card closed while it was saving', () => {
    const reply = new Subject<number>();
    ruleApi.createRule.mockReturnValue(reply);
    create();
    settle();
    el('rule-offer-create')!.click();

    fixture.destroy();
    reply.error({ error: { detail: 'Refused' } });

    expect(toast.error).toHaveBeenCalledExactlyOnceWith('Refused');
  });

  it('should create the rule for the merchant, toast it, and say it is done', () => {
    create();
    settle();

    el('rule-offer-create')!.click();
    fixture.detectChanges();

    expect(ruleApi.createRule).toHaveBeenCalledWith({
      keywords: ['kroger'],
      matchType: 'OR',
      priority: 0,
      minAmount: null,
      maxAmount: null,
      merchantId: 10,
    });
    expect(toast.success).toHaveBeenCalledWith('Rule created', '`kroger` → Kroger');
    expect(created).toBe(1);
  });

  it('should fill the blank matches through create-and-apply when asked', () => {
    create();
    settle();

    const fill = el('rule-offer-fill') as HTMLInputElement;
    const label: string = fill.parentElement!.textContent!.trim();
    fill.click();
    fixture.detectChanges();
    el('rule-offer-create')!.click();
    fixture.detectChanges();

    expect(label).toBe('Also fill 3 blank transactions');
    expect(ruleApi.createAndApply).toHaveBeenCalledWith({
      rule: expect.objectContaining({ keywords: ['kroger'], merchantId: 10 }),
      transactionIds: [101, 102, 103],
    });
    expect(ruleApi.createRule).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith(
      'Rule created',
      '`kroger` → Kroger, filled 3 transactions',
    );
  });

  it('should not offer filling when the preview does not list every blank match', () => {
    ruleApi.previewMatches.mockReturnValue(
      of(previewOf({ willAssignCount: 2500, willAssignIds: [101, 102] })),
    );

    create();
    settle();

    expect(el('rule-offer-fill')).toBeNull();
  });

  it('should open the rule fields on Edit and preview the edited keywords', () => {
    create();
    settle();

    el('rule-offer-edit')!.click();
    fixture.detectChanges();
    const keywords: HTMLInputElement = fixture.nativeElement.querySelector('#rule-keywords');
    keywords.value = 'kroger, kroger mkt';
    keywords.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    settle();

    expect(keywords.value).toBe('kroger, kroger mkt');
    expect(fixture.nativeElement.querySelector('#rule-match')).not.toBeNull();
    expect(title()).toBe('Also create rule: `kroger` + `kroger mkt` → Kroger');
    expect(ruleApi.previewMatches).toHaveBeenLastCalledWith(
      expect.objectContaining({ keywords: ['kroger', 'kroger mkt'] }),
    );
  });

  it('should not create a rule without a keyword, and open the fields to say so', () => {
    create();
    settle();
    component.form.controls.keywordsInput.setValue('');
    fixture.detectChanges();

    el('rule-offer-create')!.click();
    fixture.detectChanges();

    expect(ruleApi.createRule).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Enter at least one keyword.');
  });

  it('should skip on Skip or Escape, and create nothing', () => {
    create();

    el('rule-offer-skip')!.click();
    press(el('rule-offer')!, 'Escape');

    expect(skipped).toBe(2);
    expect(ruleApi.createRule).not.toHaveBeenCalled();
  });

  it('should create on Enter on the card, and show the refusal when the server says no', () => {
    ruleApi.createRule.mockReturnValue(
      throwError(
        () => new HttpErrorResponse({ status: 400, error: { detail: 'Keyword too short.' } }),
      ),
    );
    create();
    settle();

    press(el('rule-offer')!, 'Enter');

    expect(ruleApi.createRule).toHaveBeenCalledTimes(1);
    expect(
      fixture.nativeElement.querySelector('[data-testid=rule-offer-error]')?.textContent?.trim(),
    ).toBe('Keyword too short.');
    expect(created).toBe(0);
  });

  it('should say the preview is on its way, and when it fails', () => {
    const reply = new Subject<MerchantRuleMatchPreview>();
    ruleApi.previewMatches.mockReturnValue(reply);
    create();
    settle();
    const waiting: string = fixture.nativeElement.textContent;

    reply.error(new Error('down'));
    fixture.detectChanges();

    expect(waiting).toContain('Checking what it matches…');
    expect(fixture.nativeElement.textContent).toContain("Couldn't check what it matches.");
  });
});
