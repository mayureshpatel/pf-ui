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
    // arrange
    api.getRulesForMerchant.mockReturnValue(
      of([rule(), rule({ id: 8, keywords: ['kroger mkt', 'krgr'], priority: 3 })]),
    );

    // act
    create();

    // assert & verify
    expect(api.getRulesForMerchant).toHaveBeenCalledWith(10);
    expect(all('merchant-rule')).toHaveLength(2);
    expect(text(all('rule-match-count')[0])).toBe('Matches 4 descriptions · 30 transactions');
    expect(text(all('merchant-rule')[1])).toContain('Priority 3');
    expect(text(all('merchant-rule')[0])).not.toContain('Merchant:');
    expect(el('rules-empty')).toBeNull();
  });

  it('should say how to start when the merchant has no rules', () => {
    // arrange
    api.getRulesForMerchant.mockReturnValue(of([]));

    // act
    create();

    // assert & verify
    expect(text(el('rules-empty'))).toBe(
      'No rules yet. Add one so new stores match automatically.',
    );
    expect(el('rules-add')).not.toBeNull();
  });

  it('should show a failed load with a Retry that loads again', () => {
    // arrange
    api.getRulesForMerchant.mockReturnValueOnce(throwError(() => new Error('down')));
    create();
    expect(text(el('rules-failed'))).toContain("Couldn't load the rules.");
    expect(timesRead(fixture.nativeElement, "Couldn't load the rules.")).toBe(1);

    // act
    el('rules-retry')!.click();
    render();

    // assert & verify
    expect(api.getRulesForMerchant).toHaveBeenCalledTimes(2);
    expect(el('rules-failed')).toBeNull();
    expect(all('merchant-rule')).toHaveLength(1);
  });

  // PF-987: the load and its failure are announced from a region that is always there
  it('should announce a failed load from the always-present status region, then go quiet', () => {
    // arrange
    api.getRulesForMerchant.mockReturnValueOnce(throwError(() => new Error('down')));
    create();
    const region: HTMLElement = el('rules-status')!;
    const failed: string = text(region);

    // act
    el('rules-retry')!.click();
    render();

    // assert & verify
    expect(failed).toBe("Couldn't load the rules.");
    expect(el('rules-status')).toBe(region);
    expect(region.getAttribute('role')).toBe('status');
    expect(text(region)).toBe('');
  });

  it('should move focus to the Rules heading when Retry is pressed', () => {
    // arrange
    api.getRulesForMerchant.mockReturnValueOnce(throwError(() => new Error('down')));
    create();
    document.body.appendChild(fixture.nativeElement);
    el('rules-retry')!.focus();

    // act
    el('rules-retry')!.click();
    render();

    // assert & verify
    expect(document.activeElement?.id).toBe('merchant-rules-heading');
    fixture.nativeElement.remove();
  });

  it('should warn about the merchant that wins some matches, and why, with its descriptions on request', () => {
    // arrange
    api.getRulesForMerchant.mockReturnValue(of([rule({ losses: [fuelWins] })]));
    create();
    const warning: HTMLElement = el('rule-loss')!;
    expect(text(warning)).toContain('Kroger Fuel Center');
    expect(el('rule-loss-descriptions')).toBeNull();
    const toggle: HTMLElement = el('rule-loss-toggle')!;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');

    // act
    toggle.click();
    fixture.detectChanges();

    // assert & verify
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(text(toggle)).toBe('Hide descriptions');
    const list: HTMLElement = el('rule-loss-descriptions')!;
    expect(list.id).toBe(toggle.getAttribute('aria-controls'));
    expect(text(list)).toContain('KROGER FUEL #1');
    expect(text(list)).toContain('and 1 more');
  });

  it('should add a rule in place, then show it in the list', () => {
    // arrange
    api.getRulesForMerchant.mockReturnValueOnce(of([]));
    create();
    el('rules-add')!.click();
    render();
    expect(opened).toBe(1);
    expect(el('rules-empty')).toBeNull();
    type('kroger');
    api.getRulesForMerchant.mockReturnValue(of([rule({ id: 9 })]));

    // act
    el('rule-inline-save')!.click();
    render();

    // assert & verify
    expect(api.createRule).toHaveBeenCalledWith(
      expect.objectContaining({ keywords: ['kroger'], merchantId: 10 }),
    );
    expect(toast.success).toHaveBeenCalledWith('Rule added');
    expect(el('rule-inline-form')).toBeNull();
    expect(all('merchant-rule')).toHaveLength(1);
    expect(document.activeElement).toBe(rowButton());
  });

  it('should edit a rule in place and save it as an update', () => {
    // arrange
    create();
    fixture.nativeElement.ownerDocument.body.appendChild(fixture.nativeElement);
    rowButton().click();
    render();
    expect(document.activeElement).toBe(keywords());
    type('kroger #');

    // act
    el('rule-inline-save')!.click();
    render();

    // assert & verify
    expect(api.updateRule).toHaveBeenCalledWith(
      expect.objectContaining({ id: 7, keywords: ['kroger #'], merchantId: 10 }),
    );
    expect(toast.success).toHaveBeenCalledWith('Rule saved');
    expect(el('rule-inline-form')).toBeNull();
  });

  it("should keep the form open with the server's reason when a save fails", () => {
    // arrange
    api.updateRule.mockReturnValue(
      throwError(
        () => new HttpErrorResponse({ status: 400, error: { detail: 'Keyword too long.' } }),
      ),
    );
    create();
    rowButton().click();
    render();

    // act
    el('rule-inline-save')!.click();
    render();

    // assert & verify
    expect(text(el('rule-inline-error'))).toBe('Keyword too long.');
    expect(text(el('rule-inline-status'))).toBe('Keyword too long.');
    expect(el('rule-inline-status')!.getAttribute('role')).toBe('alert');
    expect(el('rule-inline-error')!.getAttribute('aria-hidden')).toBe('true');
    expect(el('rule-inline-form')).not.toBeNull();
  });

  it('should ask before deleting a rule, then drop it from the list', () => {
    // arrange
    create();
    rowButton().click();
    render();
    el('rule-inline-delete')!.click();
    expect(confirmation.confirm.mock.calls[0][0].header).toBe('Delete rule?');
    expect(api.deleteRule).not.toHaveBeenCalled();
    api.getRulesForMerchant.mockReturnValue(of([]));

    // act
    confirmation.confirm.mock.calls[0][0].accept!();
    render();

    // assert & verify
    expect(api.deleteRule).toHaveBeenCalledWith(7);
    expect(toast.success).toHaveBeenCalledWith('Rule deleted');
    expect(el('rules-empty')).not.toBeNull();
  });

  it('should close the form on Cancel and hand focus back to the row', () => {
    // arrange
    create();
    fixture.nativeElement.ownerDocument.body.appendChild(fixture.nativeElement);
    rowButton().click();
    render();

    // act
    el('rule-inline-cancel')!.click();
    render();

    // assert & verify
    expect(el('rule-inline-form')).toBeNull();
    expect(document.activeElement).toBe(rowButton());
  });

  it('should keep one rule open at a time and ask before dropping unsaved changes', () => {
    // arrange
    api.getRulesForMerchant.mockReturnValue(of([rule(), rule({ id: 8, keywords: ['krgr'] })]));
    create();
    rowButton(0).click();
    render();
    type('kroger changed');
    expect(component.dirty()).toBe(true);

    // act -- open the other rule
    rowButton(1).click();
    render();

    // assert & verify -- nothing switched until the discard is accepted
    expect(confirmation.confirm.mock.calls[0][0].header).toBe('Discard changes?');
    expect(keywords().value).toBe('kroger changed');
    confirmation.confirm.mock.calls[0][0].accept!();
    render();
    expect(all('rule-inline-form')).toHaveLength(1);
    expect(keywords().value).toBe('krgr');
  });

  it('should not count an untouched open form as unsaved work', () => {
    // arrange
    create();

    // act
    rowButton().click();
    render();

    // assert & verify
    expect(component.dirty()).toBe(false);
  });

  it('should load the next merchant and close any open form when the merchant changes', () => {
    // arrange
    create();
    rowButton().click();
    render();

    // act
    fixture.componentRef.setInput('merchant', FUEL);
    render();

    // assert & verify
    expect(api.getRulesForMerchant).toHaveBeenLastCalledWith(11);
    expect(el('rule-inline-form')).toBeNull();
  });

  it('should show Retry instead of a stale list when the reload after a change fails', () => {
    // arrange
    create();
    rowButton().click();
    render();
    el('rule-inline-delete')!.click();
    api.getRulesForMerchant.mockReturnValue(throwError(() => new Error('down')));

    // act
    confirmation.confirm.mock.calls[0][0].accept!();
    render();

    // assert & verify
    expect(toast.success).toHaveBeenCalledWith('Rule deleted');
    expect(all('merchant-rule')).toHaveLength(0);
    expect(el('rules-retry')).not.toBeNull();
  });

  it('should close the form of a rule that a reload no longer lists', () => {
    // arrange
    create();
    rowButton().click();
    render();
    api.getRulesForMerchant.mockReturnValue(of([]));

    // act
    component.reload();
    render();

    // assert & verify
    expect(el('rule-inline-form')).toBeNull();
    expect(component.editing()).toBeNull();
    expect(toast.error).toHaveBeenCalledWith('That rule no longer exists.');
  });

  it('should drop a save still in flight when the merchant changes, so it never lands on the next one', () => {
    // arrange
    const pending = new Subject<number>();
    api.updateRule.mockReturnValue(pending);
    create();
    rowButton().click();
    render();
    el('rule-inline-save')!.click();
    expect(component.saving()).toBe(true);

    // act
    fixture.componentRef.setInput('merchant', FUEL);
    render();
    pending.next(1);
    render();

    // assert & verify
    expect(component.saving()).toBe(false);
    expect(toast.success).not.toHaveBeenCalled();
    expect(api.getRulesForMerchant).toHaveBeenLastCalledWith(11);
    expect(api.getRulesForMerchant).toHaveBeenCalledTimes(2);
  });
});
