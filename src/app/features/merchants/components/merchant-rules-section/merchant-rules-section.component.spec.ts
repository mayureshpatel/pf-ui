import { vi, Mock, Mocked } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of, Subject, throwError } from 'rxjs';
import { Confirmation, ConfirmationService } from 'primeng/api';
import { Merchant } from '@models/merchant.model';
import {
  MerchantRule,
  MerchantRuleMatchPreview,
  MerchantRuleOverlap,
} from '@models/merchant-rule.model';
import { ToastService } from '@core/services/toast.service';
import { MerchantRuleApiService } from '@features/settings/merchant-rules/merchant-rule-api.service';
import { MerchantRulesSectionComponent } from './merchant-rules-section.component';
import { timesRead } from '../../../../testing/read-aloud';

const KROGER: Merchant = {
  id: 10,
  userId: 1,
  name: 'Kroger',
  city: null,
  state: null,
  postalCode: null,
  country: null,
};
const FUEL: Merchant = { ...KROGER, id: 11, name: 'Kroger Fuel Center' };

const fuelWins: MerchantRuleOverlap = {
  outcome: 'OTHER_WINS',
  reason: 'LONGER_KEYWORDS',
  merchantId: 11,
  merchantName: 'Kroger Fuel Center',
  rule: { id: 3, keywords: ['kroger fuel'], merchantName: 'Kroger Fuel Center', priority: 0 },
  descriptionCount: 3,
  transactionCount: 14,
  descriptions: ['KROGER FUEL #1', 'KROGER FUEL #2'],
};

const rule = (over: Partial<MerchantRule> = {}): MerchantRule => ({
  id: 7,
  userId: 1,
  keywords: ['kroger'],
  matchType: 'OR',
  priority: 0,
  merchant: KROGER,
  minAmount: null,
  maxAmount: null,
  matchedDescriptionCount: 4,
  matchedTransactionCount: 30,
  losses: [],
  ...over,
});

const PREVIEW: MerchantRuleMatchPreview = {
  targetMerchantName: 'Kroger',
  totalMatches: 0,
  willAssignCount: 0,
  losesToOtherRuleCount: 0,
  alreadyHasMerchantCount: 0,
  linkedCount: 0,
  truncated: false,
  rows: [],
  willAssignIds: [],
  overlaps: [],
};

describe('MerchantRulesSectionComponent', () => {
  let fixture: ComponentFixture<MerchantRulesSectionComponent>;
  let component: MerchantRulesSectionComponent;
  let api: Mocked<
    Pick<
      MerchantRuleApiService,
      'getRulesForMerchant' | 'createRule' | 'updateRule' | 'deleteRule' | 'previewMatches'
    >
  >;
  let toast: Mocked<Pick<ToastService, 'success' | 'error'>>;
  let confirmation: { confirm: Mock<(c: Confirmation) => void> };
  let opened: number;

  const el = (testId: string): HTMLElement | null =>
    fixture.nativeElement.querySelector(`[data-testid=${testId}]`);
  const all = (testId: string): HTMLElement[] =>
    Array.from(fixture.nativeElement.querySelectorAll(`[data-testid=${testId}]`));
  const text = (e: Element | null): string => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const rowButton = (index = 0): HTMLElement =>
    all('merchant-rule')[index].querySelector('[data-rule-row]') as HTMLElement;
  const keywords = (): HTMLInputElement => fixture.nativeElement.querySelector('#rule-keywords');
  const type = (value: string): void => {
    keywords().value = value;
    keywords().dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const render = (): void => {
    fixture.detectChanges();
    vi.advanceTimersByTime(0);
    fixture.detectChanges();
  };

  function create(merchant: Merchant = KROGER): void {
    fixture = TestBed.createComponent(MerchantRulesSectionComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('merchant', merchant);
    opened = 0;
    component.formOpened.subscribe(() => opened++);
    render();
  }

  beforeEach(() => {
    vi.useFakeTimers();
    api = {
      getRulesForMerchant: vi.fn().mockReturnValue(of([rule()])),
      createRule: vi.fn().mockReturnValue(of(9)),
      updateRule: vi.fn().mockReturnValue(of(1)),
      deleteRule: vi.fn().mockReturnValue(of(undefined)),
      previewMatches: vi.fn().mockReturnValue(of(PREVIEW)),
    };
    toast = { success: vi.fn(), error: vi.fn() };
    confirmation = { confirm: vi.fn() };
    TestBed.configureTestingModule({
      imports: [MerchantRulesSectionComponent],
      providers: [
        { provide: MerchantRuleApiService, useValue: api },
        { provide: ToastService, useValue: toast },
        { provide: ConfirmationService, useValue: confirmation },
      ],
    });
  });

  afterEach(() => vi.useRealTimers());

  it("should list the merchant's rules with their match counts, without naming the merchant again", () => {
    api.getRulesForMerchant.mockReturnValue(
      of([rule(), rule({ id: 8, keywords: ['kroger mkt', 'krgr'], priority: 3 })]),
    );

    create();

    expect(api.getRulesForMerchant).toHaveBeenCalledWith(10);
    expect(all('merchant-rule')).toHaveLength(2);
    expect(text(all('rule-match-count')[0])).toBe('Matches 4 descriptions · 30 transactions');
    expect(text(all('merchant-rule')[1])).toContain('Priority 3');
    expect(text(all('merchant-rule')[0])).not.toContain('Merchant:');
    expect(el('rules-empty')).toBeNull();
  });

  it('should say how to start when the merchant has no rules', () => {
    api.getRulesForMerchant.mockReturnValue(of([]));

    create();

    expect(text(el('rules-empty'))).toBe(
      'No rules yet. Add one so new stores match automatically.',
    );
    expect(el('rules-add')).not.toBeNull();
  });

  it('should show a failed load with a Retry that loads again', () => {
    api.getRulesForMerchant.mockReturnValueOnce(throwError(() => new Error('down')));
    create();
    expect(text(el('rules-failed'))).toContain("Couldn't load the rules.");
    expect(timesRead(fixture.nativeElement, "Couldn't load the rules.")).toBe(1);

    el('rules-retry')!.click();
    render();

    expect(api.getRulesForMerchant).toHaveBeenCalledTimes(2);
    expect(el('rules-failed')).toBeNull();
    expect(all('merchant-rule')).toHaveLength(1);
  });

  it('should announce a failed load from the always-present status region, then go quiet', () => {
    api.getRulesForMerchant.mockReturnValueOnce(throwError(() => new Error('down')));
    create();
    const region: HTMLElement = el('rules-status')!;
    const failed: string = text(region);

    el('rules-retry')!.click();
    render();

    expect(failed).toBe("Couldn't load the rules.");
    expect(el('rules-status')).toBe(region);
    expect(region.getAttribute('role')).toBe('status');
    expect(text(region)).toBe('');
  });

  it('should move focus to the Rules heading when Retry is pressed', () => {
    api.getRulesForMerchant.mockReturnValueOnce(throwError(() => new Error('down')));
    create();
    document.body.appendChild(fixture.nativeElement);
    el('rules-retry')!.focus();

    el('rules-retry')!.click();
    render();

    expect(document.activeElement?.id).toBe('merchant-rules-heading');
    fixture.nativeElement.remove();
  });

  it('should warn about the merchant that wins some matches, and why, with its descriptions on request', () => {
    api.getRulesForMerchant.mockReturnValue(of([rule({ losses: [fuelWins] })]));
    create();
    const warning: HTMLElement = el('rule-loss')!;
    expect(text(warning)).toContain('Kroger Fuel Center');
    expect(el('rule-loss-descriptions')).toBeNull();
    const toggle: HTMLElement = el('rule-loss-toggle')!;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');

    toggle.click();
    fixture.detectChanges();

    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(text(toggle)).toBe('Hide descriptions');
    const list: HTMLElement = el('rule-loss-descriptions')!;
    expect(list.id).toBe(toggle.getAttribute('aria-controls'));
    expect(text(list)).toContain('KROGER FUEL #1');
    expect(text(list)).toContain('and 1 more');
  });

  it('should add a rule in place, then show it in the list', () => {
    api.getRulesForMerchant.mockReturnValueOnce(of([]));
    create();
    el('rules-add')!.click();
    render();
    expect(opened).toBe(1);
    expect(el('rules-empty')).toBeNull();
    type('kroger');
    api.getRulesForMerchant.mockReturnValue(of([rule({ id: 9 })]));

    el('rule-inline-save')!.click();
    render();

    expect(api.createRule).toHaveBeenCalledWith(
      expect.objectContaining({ keywords: ['kroger'], merchantId: 10 }),
    );
    expect(toast.success).toHaveBeenCalledWith('Rule added');
    expect(el('rule-inline-form')).toBeNull();
    expect(all('merchant-rule')).toHaveLength(1);
    expect(document.activeElement).toBe(rowButton());
  });

  it('should edit a rule in place and save it as an update', () => {
    create();
    fixture.nativeElement.ownerDocument.body.appendChild(fixture.nativeElement);
    rowButton().click();
    render();
    expect(document.activeElement).toBe(keywords());
    type('kroger #');

    el('rule-inline-save')!.click();
    render();

    expect(api.updateRule).toHaveBeenCalledWith(
      expect.objectContaining({ id: 7, keywords: ['kroger #'], merchantId: 10 }),
    );
    expect(toast.success).toHaveBeenCalledWith('Rule saved');
    expect(el('rule-inline-form')).toBeNull();
  });

  it("should keep the form open with the server's reason when a save fails", () => {
    api.updateRule.mockReturnValue(
      throwError(
        () => new HttpErrorResponse({ status: 400, error: { detail: 'Keyword too long.' } }),
      ),
    );
    create();
    rowButton().click();
    render();

    el('rule-inline-save')!.click();
    render();

    expect(text(el('rule-inline-error'))).toBe('Keyword too long.');
    expect(text(el('rule-inline-status'))).toBe('Keyword too long.');
    expect(el('rule-inline-status')!.getAttribute('role')).toBe('alert');
    expect(el('rule-inline-error')!.getAttribute('aria-hidden')).toBe('true');
    expect(el('rule-inline-form')).not.toBeNull();
  });

  it('should ask before deleting a rule, then drop it from the list', () => {
    create();
    rowButton().click();
    render();
    el('rule-inline-delete')!.click();
    expect(confirmation.confirm.mock.calls[0][0].header).toBe('Delete rule?');
    expect(api.deleteRule).not.toHaveBeenCalled();
    api.getRulesForMerchant.mockReturnValue(of([]));

    confirmation.confirm.mock.calls[0][0].accept!();
    render();

    expect(api.deleteRule).toHaveBeenCalledWith(7);
    expect(toast.success).toHaveBeenCalledWith('Rule deleted');
    expect(el('rules-empty')).not.toBeNull();
  });

  it('should close the form on Cancel and hand focus back to the row', () => {
    create();
    fixture.nativeElement.ownerDocument.body.appendChild(fixture.nativeElement);
    rowButton().click();
    render();

    el('rule-inline-cancel')!.click();
    render();

    expect(el('rule-inline-form')).toBeNull();
    expect(document.activeElement).toBe(rowButton());
  });

  it('should keep one rule open at a time and ask before dropping unsaved changes', () => {
    api.getRulesForMerchant.mockReturnValue(of([rule(), rule({ id: 8, keywords: ['krgr'] })]));
    create();
    rowButton(0).click();
    render();
    type('kroger changed');
    expect(component.dirty()).toBe(true);

    rowButton(1).click();
    render();

    expect(confirmation.confirm.mock.calls[0][0].header).toBe('Discard changes?');
    expect(keywords().value).toBe('kroger changed');
    confirmation.confirm.mock.calls[0][0].accept!();
    render();
    expect(all('rule-inline-form')).toHaveLength(1);
    expect(keywords().value).toBe('krgr');
  });

  it('PF-996: should open a form only once the host lets it', () => {
    create();
    let release: (() => void) | undefined;
    fixture.componentRef.setInput('beforeOpen', (proceed: () => void): void => {
      release = proceed;
    });
    render();

    rowButton().click();
    render();

    expect(el('rule-inline-form')).toBeNull();
    expect(opened).toBe(0);
    release!();
    render();
    expect(el('rule-inline-form')).not.toBeNull();
    expect(opened).toBe(1);
  });

  it('should not count an untouched open form as unsaved work', () => {
    create();

    rowButton().click();
    render();

    expect(component.dirty()).toBe(false);
  });

  it('should load the next merchant and close any open form when the merchant changes', () => {
    create();
    rowButton().click();
    render();

    fixture.componentRef.setInput('merchant', FUEL);
    render();

    expect(api.getRulesForMerchant).toHaveBeenLastCalledWith(11);
    expect(el('rule-inline-form')).toBeNull();
  });

  it('should show Retry instead of a stale list when the reload after a change fails', () => {
    create();
    rowButton().click();
    render();
    el('rule-inline-delete')!.click();
    api.getRulesForMerchant.mockReturnValue(throwError(() => new Error('down')));

    confirmation.confirm.mock.calls[0][0].accept!();
    render();

    expect(toast.success).toHaveBeenCalledWith('Rule deleted');
    expect(all('merchant-rule')).toHaveLength(0);
    expect(el('rules-retry')).not.toBeNull();
  });

  it('should close the form of a rule that a reload no longer lists', () => {
    create();
    rowButton().click();
    render();
    api.getRulesForMerchant.mockReturnValue(of([]));

    component.reload();
    render();

    expect(el('rule-inline-form')).toBeNull();
    expect(component.editing()).toBeNull();
    expect(toast.error).toHaveBeenCalledWith('That rule no longer exists.');
  });

  it('should finish a save when the merchant changes, without touching the next one', () => {
    for (const fails of [false, true]) {
      const pending = new Subject<number>();
      api.updateRule.mockReturnValue(pending);
      create();
      rowButton().click();
      render();
      el('rule-inline-save')!.click();
      expect(component.saving()).toBe(true);
      api.getRulesForMerchant.mockClear();

      fixture.componentRef.setInput('merchant', FUEL);
      render();
      if (fails) pending.error({ status: 400, error: { detail: 'Refused' } });
      else pending.next(1);
      pending.complete();
      render();

      expect(component.saving()).toBe(false);
      expect(api.getRulesForMerchant.mock.calls).toEqual([[11]]);
    }
    expect(toast.success).toHaveBeenCalledExactlyOnceWith('Rule saved');
    expect(toast.error).toHaveBeenCalledExactlyOnceWith('Refused');
  });

  it('should finish a save or delete after the section closes and say how it went', () => {
    const outcomes: [object | null, string][] = [
      [null, ''],
      [{ status: 400, error: { detail: 'Refused' } }, 'Refused'],
      [{ status: 404 }, 'That rule no longer exists.'],
    ];
    for (const [request, button, done] of [
      [api.updateRule, 'rule-inline-save', 'Rule saved'],
      [api.deleteRule, 'rule-inline-delete', 'Rule deleted'],
    ] as const) {
      for (const [error, message] of outcomes) {
        const pending = new Subject<unknown>();
        request.mockReturnValue(pending as never);
        create();
        rowButton().click();
        render();
        el(button)!.click();
        if (button === 'rule-inline-delete') confirmation.confirm.mock.calls.at(-1)![0].accept!();
        toast.success.mockClear();
        toast.error.mockClear();

        fixture.destroy();
        if (error) pending.error(error);
        else pending.next(1);

        expect(toast.success.mock.calls, done).toEqual(error ? [] : [[done]]);
        expect(toast.error.mock.calls, done).toEqual(error ? [[message]] : []);
      }
    }
  });
});
