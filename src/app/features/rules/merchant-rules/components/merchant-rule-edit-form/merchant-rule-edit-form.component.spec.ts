import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Merchant } from '@models/merchant.model';
import { MerchantRule, MerchantRuleDraft } from '@models/merchant-rule.model';
import {
  MerchantRuleEditFormComponent,
  NEW_MERCHANT_ID,
} from './merchant-rule-edit-form.component';

const kroger = { id: 5, userId: 1, name: 'Kroger' } as Merchant;
const shell = { id: 8, userId: 1, name: 'Shell' } as Merchant;
const merchants: Merchant[] = [kroger, shell];
const rule: MerchantRule = {
  id: 9,
  userId: 1,
  keywords: ['kroger', '431'],
  matchType: 'AND',
  priority: 3,
  merchant: kroger,
  minAmount: 10,
  maxAmount: 200,
};

describe('MerchantRuleEditFormComponent', () => {
  let fixture: ComponentFixture<MerchantRuleEditFormComponent>;
  let component: MerchantRuleEditFormComponent;
  let saved: unknown[];
  let removed: number;
  let drafts: (MerchantRuleDraft | null)[];

  const el = (): HTMLElement => fixture.nativeElement;

  function render(current: MerchantRule | null = null, saving = false, initial = ''): void {
    fixture = TestBed.createComponent(MerchantRuleEditFormComponent);
    component = fixture.componentInstance;
    saved = [];
    removed = 0;
    drafts = [];
    component.draftChange.subscribe((d) => drafts.push(d));
    component.save.subscribe((v) => saved.push(v));
    component.remove.subscribe(() => removed++);
    fixture.componentRef.setInput('rule', current);
    fixture.componentRef.setInput('merchants', merchants);
    fixture.componentRef.setInput('saving', saving);
    fixture.componentRef.setInput('initialKeyword', initial);
    fixture.detectChanges();
  }

  const fill = (over: Record<string, unknown>): void =>
    component.form.patchValue({ keywordsInput: 'kroger', merchant: kroger, ...over } as never);

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [MerchantRuleEditFormComponent, NoopAnimationsModule],
    });
  });

  it('should default to match any keyword, priority 0, no merchant and no limits', () => {
    render();

    expect(component.form.getRawValue()).toEqual({
      keywordsInput: '',
      matchType: 'OR',
      merchant: null,
      priority: 0,
      minAmount: null,
      maxAmount: null,
    });
  });

  it('should show the shared fields and the merchant select, labelled', () => {
    render();

    for (const id of ['rule-keywords', 'rule-match', 'rule-merchant', 'rule-priority']) {
      expect(el().querySelector(`#${id}`), id).not.toBeNull();
    }
    expect(el().querySelector('label[for="rule-merchant"]')!.textContent).toContain('Merchant');
    expect(el().querySelector('#rule-category')).toBeNull();
    expect(el().querySelectorAll('input[role="spinbutton"]').length).toBe(3);
  });

  it('should prefill an existing rule, matching its merchant by id', () => {
    render({ ...rule, merchant: { ...kroger } });

    const value = component.form.getRawValue();
    expect(value.keywordsInput).toBe('kroger, 431');
    expect(value.matchType).toBe('AND');
    expect(value.priority).toBe(3);
    expect(value.minAmount).toBe(10);
    expect(value.maxAmount).toBe(200);
    expect(value.merchant).toBe(kroger);
    expect(component.form.pristine).toBe(true);
  });

  it("should offer the rule's own merchant when the list does not hold it, without duplicating one it does", () => {
    render({ ...rule, merchant: { id: 99, userId: 1, name: 'Elsewhere' } as Merchant });
    const withOwn = component['choices']().map((m: Merchant) => m.id);
    render(rule);

    expect(withOwn).toEqual([5, 8, 99]);
    expect(component['choices']()).toHaveLength(2);
  });

  it('should be invalid without a keyword and without a merchant', () => {
    render();

    expect(component.form.controls.keywordsInput.valid).toBe(false);
    fill({ keywordsInput: ' , ' });
    expect(component.form.controls.keywordsInput.valid).toBe(false);
    fill({ keywordsInput: 'kroger', merchant: null });
    expect(component.form.controls.merchant.valid).toBe(false);
  });

  it('should ask for a merchant once the form is submitted without one', () => {
    render();
    fill({ merchant: null });

    component.submit();
    fixture.detectChanges();

    expect(saved).toEqual([]);
    expect(component.merchantError()).toBe('Choose a merchant.');
    expect(el().textContent).toContain('Choose a merchant.');
  });

  it('should emit the create shape with no user id', () => {
    render();
    fill({ keywordsInput: ' kroger, ,431,kroger ', priority: 2, minAmount: 5 });

    component.submit();

    expect(saved).toEqual([
      {
        keywords: ['kroger', '431'],
        matchType: 'OR',
        merchantId: 5,
        priority: 2,
        minAmount: 5,
        maxAmount: null,
      },
    ]);
  });

  it('should emit the update shape with the id in edit mode', () => {
    render(rule);
    fill({ merchant: shell });

    component.submit();

    expect(saved).toEqual([
      {
        id: 9,
        keywords: ['kroger'],
        matchType: 'AND',
        merchantId: 8,
        priority: 3,
        minAmount: 10,
        maxAmount: 200,
      },
    ]);
  });

  it('should not emit while saving or when invalid', () => {
    render(null, true);
    fill({});

    component.submit();
    fixture.componentRef.setInput('saving', false);
    fill({ keywordsInput: '' });
    component.submit();

    expect(saved).toEqual([]);
  });

  it('should hold the same keyword limits as category rules', () => {
    render();
    const many = Array.from({ length: 21 }, (_, i) => `k${i}`).join(', ');

    fill({ keywordsInput: many });
    const tooMany = component.keywordsError();
    fill({ keywordsInput: 'a'.repeat(256) });
    const tooLong = component.keywordsError();
    fill({ keywordsInput: Array.from({ length: 20 }, (_, i) => `k${i}`).join(', ') });

    expect(tooMany).toBe('Use at most 20 keywords.');
    expect(tooLong).toBe('Each keyword must be 255 characters or fewer.');
    expect(component.form.controls.keywordsInput.valid).toBe(true);
  });

  it('should reject a minimum above the maximum and negative amounts', () => {
    render();
    fill({});

    fill({ minAmount: 50, maxAmount: 10 });
    component.form.markAllAsTouched();
    const range = component.amountError();
    const invalidRange = component.form.invalid;
    fill({ minAmount: 10, maxAmount: 10 });
    fill({ minAmount: -1, maxAmount: null });
    component.form.markAllAsTouched();

    expect(invalidRange).toBe(true);
    expect(range).toBe("The minimum can't be more than the maximum.");
    expect(component.amountError()).toBe('Amounts must be 0 or more.');
  });

  it('should move focus to the keywords field on request', () => {
    render();
    document.body.appendChild(fixture.nativeElement);

    component.focusKeywords();

    expect(document.activeElement).toBe(el().querySelector('#rule-keywords'));
    fixture.nativeElement.remove();
  });

  it('should show the server message', () => {
    render();

    component.errorMessage.set('Nope');
    fixture.detectChanges();

    expect(el().querySelector('[role="alert"]')!.textContent).toContain('Nope');
  });

  it('should only offer Delete in edit mode, and not while saving', () => {
    render();
    const adding = el().textContent;
    render(rule);
    const editing = Array.from(el().querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Delete rule'),
    )!;
    editing.click();
    fixture.componentRef.setInput('saving', true);
    fixture.detectChanges();

    expect(adding).not.toContain('Delete rule');
    expect(removed).toBe(1);
    expect(editing.disabled).toBe(true);
  });

  describe('reloaded copies of the open rule', () => {
    it('should refill a pristine form when the same rule comes back changed', () => {
      render(rule);

      fixture.componentRef.setInput('rule', { ...rule, keywords: ['kroger', '431', 'fuel'] });
      fixture.detectChanges();

      expect(component.form.getRawValue().keywordsInput).toBe('kroger, 431, fuel');
    });

    it('should not overwrite what the user is typing when a changed copy arrives', () => {
      render(rule);
      component.form.controls.keywordsInput.setValue('typing');
      component.form.markAsDirty();

      fixture.componentRef.setInput('rule', { ...rule, keywords: ['other'] });
      fixture.detectChanges();

      expect(component.form.getRawValue().keywordsInput).toBe('typing');
    });
  });

  describe('draft', () => {
    it('should emit a draft carrying the chosen merchant, and null merchant until one is chosen', () => {
      render();

      fill({ keywordsInput: 'kroger', merchant: null });
      fill({ merchant: shell });

      expect(drafts.at(-2)).toEqual({
        ruleId: null,
        keywords: ['kroger'],
        matchType: 'OR',
        priority: 0,
        minAmount: null,
        maxAmount: null,
        merchantId: null,
      });
      expect(drafts.at(-1)).toEqual(expect.objectContaining({ merchantId: 8 }));
    });

    it("should emit the existing rule's id and merchant when editing", () => {
      render(rule);

      expect(drafts.at(-1)).toEqual(expect.objectContaining({ ruleId: 9, merchantId: 5 }));
    });

    it('should emit null for no keywords and for keywords the server would refuse, flagging the latter', () => {
      render();

      const empty = drafts.at(-1);
      const emptyInvalid = component.keywordsInvalid();
      fill({ keywordsInput: Array.from({ length: 21 }, (_, i) => `k${i}`).join(', ') });

      expect(empty).toBeNull();
      expect(emptyInvalid).toBe(false);
      expect(drafts.at(-1)).toBeNull();
      expect(component.keywordsInvalid()).toBe(true);
    });

    it('should not emit duplicate consecutive drafts', () => {
      render();
      fill({ keywordsInput: 'kroger' });
      const count = drafts.length;

      fill({ keywordsInput: 'kroger,  kroger' });

      expect(drafts.length).toBe(count);
    });

    it('should prefill the keyword field for a new rule without making the form dirty', () => {
      render(null, false, 'KROGER #431');

      expect(component.form.getRawValue().keywordsInput).toBe('KROGER #431');
      expect(component.form.pristine).toBe(true);
    });
  });

  it('should tell the host which merchant is chosen, so the preview can say what rows would become (PF-932)', () => {
    render();
    const names: (string | null)[] = [];
    component.merchantChange.subscribe((name) => names.push(name));

    component.form.patchValue({ merchant: kroger });
    component.form.patchValue({ merchant: null });

    expect(names).toEqual(['Kroger', null]);
  });

  describe('creating a merchant on the spot (PF-933)', () => {
    const typed = (text: string): void => component.onMerchantFilter({ filter: text });
    const createOption = (): Merchant | undefined =>
      component.options().find((m: Merchant): boolean => m.id === NEW_MERCHANT_ID);

    it('should not offer to create a merchant unless the host asks for it', () => {
      render();

      typed('Brand New');

      expect(createOption()).toBeUndefined();
      expect(component.options()).toEqual(merchants);
    });

    it('should offer a Create option for a name that matches no merchant', () => {
      render();
      fixture.componentRef.setInput('allowCreate', true);
      fixture.detectChanges();

      typed('  Brand New ');

      expect(createOption()?.name).toBe('Brand New');
      expect(component.options().slice(0, merchants.length)).toEqual(merchants);
    });

    it('should not offer Create for a name that matches an existing merchant, ignoring case', () => {
      render();
      fixture.componentRef.setInput('allowCreate', true);
      fixture.detectChanges();

      typed('KROGER');

      expect(createOption()).toBeUndefined();
    });

    it('should offer nothing to create for an empty search', () => {
      render();
      fixture.componentRef.setInput('allowCreate', true);
      fixture.detectChanges();

      typed('   ');

      expect(createOption()).toBeUndefined();
    });

    it('should save the new name, with no merchant id, when the Create option is chosen', () => {
      render();
      fixture.componentRef.setInput('allowCreate', true);
      fixture.detectChanges();
      typed('Brand New');
      fill({ merchant: createOption() });

      component.submit();

      expect(saved).toEqual([
        {
          keywords: ['kroger'],
          matchType: 'OR',
          priority: 0,
          minAmount: null,
          maxAmount: null,
          newMerchantName: 'Brand New',
        },
      ]);
    });

    it('should preview a new merchant without a target merchant id', () => {
      render();
      fixture.componentRef.setInput('allowCreate', true);
      fixture.detectChanges();
      typed('Brand New');

      fill({ merchant: createOption() });

      expect(drafts[drafts.length - 1]?.merchantId).toBeNull();
    });
  });
});
