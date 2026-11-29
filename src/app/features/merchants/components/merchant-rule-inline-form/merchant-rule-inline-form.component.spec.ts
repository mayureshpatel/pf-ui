import { vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { Merchant } from '@models/merchant.model';
import {
  MerchantRule,
  MerchantRuleCreateRequest,
  MerchantRuleMatchPreview,
  MerchantRuleUpdateRequest,
} from '@models/merchant-rule.model';
import { MerchantRuleApiService } from '@features/settings/merchant-rules/merchant-rule-api.service';
import { MerchantRuleInlineFormComponent } from './merchant-rule-inline-form.component';

const KROGER: Merchant = {
  id: 10,
  userId: 1,
  name: 'Kroger',
  city: null,
  state: null,
  postalCode: null,
  country: null,
};

const SAVED: MerchantRule = {
  id: 7,
  userId: 1,
  keywords: ['kroger'],
  matchType: 'OR',
  priority: 2,
  merchant: KROGER,
  minAmount: null,
  maxAmount: null,
};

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

describe('MerchantRuleInlineFormComponent', () => {
  let fixture: ComponentFixture<MerchantRuleInlineFormComponent>;
  let component: MerchantRuleInlineFormComponent;
  let saved: (MerchantRuleCreateRequest | MerchantRuleUpdateRequest)[];
  let cancelled: number;
  let removed: number;

  const el = (testId: string): HTMLElement | null =>
    fixture.nativeElement.querySelector(`[data-testid=${testId}]`);
  const keywords = (): HTMLInputElement => fixture.nativeElement.querySelector('#rule-keywords');
  const type = (input: HTMLInputElement, value: string): void => {
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };

  function create(rule: MerchantRule | null): void {
    fixture = TestBed.createComponent(MerchantRuleInlineFormComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('merchant', KROGER);
    fixture.componentRef.setInput('rule', rule);
    saved = [];
    cancelled = 0;
    removed = 0;
    component.save.subscribe((request) => saved.push(request));
    component.cancelled.subscribe(() => cancelled++);
    component.remove.subscribe(() => removed++);
    fixture.detectChanges();
  }

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      imports: [MerchantRuleInlineFormComponent],
      providers: [
        {
          provide: MerchantRuleApiService,
          useValue: { previewMatches: vi.fn().mockReturnValue(of(PREVIEW)) },
        },
      ],
    });
  });

  afterEach(() => vi.useRealTimers());

  it('should emit a new rule for this merchant', () => {
    // arrange
    create(null);
    type(keywords(), 'kroger, kroger mkt');

    // act
    el('rule-inline-save')!.click();
    fixture.detectChanges();

    // assert & verify
    expect(el('rule-inline-save')?.textContent?.trim()).toBe('Add rule');
    expect(saved).toEqual([
      expect.objectContaining({ keywords: ['kroger', 'kroger mkt'], merchantId: 10 }),
    ]);
    expect('id' in saved[0]).toBe(false);
    expect(el('rule-inline-delete')).toBeNull();
  });

  it("should emit an update carrying the saved rule's id", () => {
    // arrange
    create(SAVED);
    expect(keywords().value).toBe('kroger');
    type(keywords(), 'kroger #');

    // act
    el('rule-inline-save')!.click();

    // assert & verify
    expect(saved).toEqual([
      expect.objectContaining({ id: 7, keywords: ['kroger #'], merchantId: 10, priority: 2 }),
    ]);
  });

  it('should not emit while the keywords are empty, and say why', () => {
    // arrange
    create(null);

    // act
    el('rule-inline-save')!.click();
    fixture.detectChanges();

    // assert & verify
    expect(saved).toEqual([]);
    expect(
      fixture.nativeElement.querySelector('#rule-keywords-error')?.textContent?.trim(),
    ).not.toBe('');
  });

  it('should cancel on Escape without letting the key reach the panel', () => {
    // arrange
    create(SAVED);
    const panelKeys: KeyboardEvent[] = [];
    fixture.nativeElement.addEventListener('keydown', (e: KeyboardEvent) => panelKeys.push(e));

    // act
    keywords().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    // assert & verify
    expect(cancelled).toBe(1);
    expect(panelKeys).toEqual([]);
  });

  it('should cancel and ask to delete from its own buttons', () => {
    // arrange
    create(SAVED);

    // act
    el('rule-inline-cancel')!.click();
    el('rule-inline-delete')!.click();

    // assert & verify
    expect(cancelled).toBe(1);
    expect(removed).toBe(1);
    expect(saved).toEqual([]);
  });

  it('should show Saving and block a second save while one is in flight', () => {
    // arrange
    create(SAVED);

    // act
    fixture.componentRef.setInput('saving', true);
    fixture.detectChanges();

    // assert & verify
    const save = el('rule-inline-save') as HTMLButtonElement;
    expect(save.textContent?.trim()).toBe('Saving…');
    expect(save.disabled).toBe(true);
  });
});
