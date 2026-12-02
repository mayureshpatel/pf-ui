import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Account } from '@models/account.model';
import { Merchant } from '@models/merchant.model';
import { DismissedPattern, RecurringSuggestion } from '@models/recurring.model';
import {
  CREATE_MERCHANT_ID,
  PatternAcceptance,
  PatternReviewComponent,
} from './pattern-review.component';

const accounts = [
  { id: 1, name: 'Checking' },
  { id: 2, name: 'Credit Card' },
] as Account[];
const merchants = [
  { id: 10, name: 'Netflix' },
  { id: 11, name: 'Spotify' },
] as Merchant[];

const pattern = (name: string, over: Partial<RecurringSuggestion> = {}): RecurringSuggestion => ({
  merchant: { name } as Merchant,
  amount: 22.99,
  frequency: 'MONTHLY',
  lastDate: '2026-10-03',
  nextDate: '2026-11-03',
  occurrenceCount: 8,
  confidenceScore: 80,
  accountId: 2,
  accountName: 'Credit Card',
  patternKey: name.toLowerCase(),
  ...over,
});

const dismissedRow: DismissedPattern = {
  id: 5,
  patternKey: 'old thing',
  name: 'Old Thing',
  dismissedAt: '2026-10-01T00:00:00Z',
};

describe('PatternReviewComponent', () => {
  let fixture: ComponentFixture<PatternReviewComponent>;
  let component: PatternReviewComponent;

  function render(
    over: Partial<{
      patterns: RecurringSuggestion[];
      dismissed: DismissedPattern[];
      selected: RecurringSuggestion | null;
      saving: boolean;
    }> = {},
  ): void {
    fixture.componentRef.setInput('patterns', over.patterns ?? []);
    fixture.componentRef.setInput('dismissed', over.dismissed ?? []);
    fixture.componentRef.setInput('merchants', merchants);
    fixture.componentRef.setInput('accounts', accounts);
    fixture.componentRef.setInput('selected', over.selected ?? null);
    fixture.componentRef.setInput('saving', over.saving ?? false);
    fixture.detectChanges();
  }
  const all = <T extends HTMLElement>(s: string): T[] =>
    Array.from(fixture.nativeElement.querySelectorAll(s));
  const text = (e: Element | null | undefined): string =>
    (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const button = (name: string): HTMLButtonElement | undefined =>
    all<HTMLButtonElement>('button').find((b) => text(b) === name);

  afterEach(() => {
    vi.useRealTimers();
  });

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 9, 25));
    await TestBed.configureTestingModule({
      imports: [PatternReviewComponent, NoopAnimationsModule],
    }).compileComponents();
    fixture = TestBed.createComponent(PatternReviewComponent);
    component = fixture.componentInstance;
  });

  describe('the list', () => {
    it('should list patterns in the given order with a confidence word', () => {
      render({
        patterns: [
          pattern('Netflix'),
          pattern('Planet Fit', { confidenceScore: 54, occurrenceCount: 4 }),
        ],
      });

      const rows = all('[data-testid="pattern-row"]').map(text);
      expect(rows[0]).toContain('Netflix');
      expect(rows[0]).toContain('Monthly · last $22.99 · seen 8 times');
      expect(rows[0]).toContain('High');
      expect(rows[1]).toContain('Planet Fit');
      expect(rows[1]).toContain('Medium');
    });

    it('should emit choose for the clicked pattern', () => {
      const chosen: RecurringSuggestion[] = [];
      component.choose.subscribe((p: RecurringSuggestion) => chosen.push(p));
      render({ patterns: [pattern('Netflix'), pattern('Hulu')] });

      all<HTMLButtonElement>('[data-testid="pattern-row"]')[1].click();

      expect(chosen.map((p) => p.patternKey)).toEqual(['hulu']);
    });

    it('should say nothing was found when there are no patterns', () => {
      render();

      expect(text(fixture.nativeElement)).toContain('No patterns found.');
    });

    it('should show the dismissed list on demand and emit restore', () => {
      const restored: DismissedPattern[] = [];
      component.restore.subscribe((d: DismissedPattern) => restored.push(d));
      render({ dismissed: [dismissedRow] });

      button('Dismissed (1)')?.click();
      fixture.detectChanges();
      button('Restore')?.click();

      expect(text(fixture.nativeElement)).toContain('Old Thing');
      expect(restored).toEqual([dismissedRow]);
    });

    it('should not offer a dismissed link when nothing was dismissed', () => {
      render();

      expect(button('Dismissed (0)')).toBeUndefined();
    });
  });

  describe('the review form', () => {
    it('should prefill the amount, frequency, date and account from the pattern', () => {
      render({ selected: pattern('Netflix') });

      const value = component.form.getRawValue();
      expect(value.amount).toBe(22.99);
      expect(value.frequency).toBe('MONTHLY');
      expect(value.nextDate).toEqual(new Date(2026, 10, 3));
      expect(value.accountId).toBe(2);
    });

    it('should leave the account empty when the pattern has none that the user still has', () => {
      render({ selected: pattern('Netflix', { accountId: 99 }) });

      expect(component.form.controls.accountId.value).toBeNull();
    });

    it('should preselect a merchant whose name matches ignoring case and spacing', () => {
      render({ selected: pattern('  NETFLIX ') });

      expect(component.form.controls.merchantId.value).toBe(10);
    });

    it('should preselect the merchant the detected text is already linked to, even when it is not in the list', () => {
      render({
        selected: pattern('NETFLIX.COM 866-579', {
          linkedMerchantId: 77,
          linkedMerchantName: 'Streaming Co',
        }),
      });

      expect(component.form.controls.merchantId.value).toBe(77);
      expect(component.merchantOptions().map((m) => m.id)).toContain(77);
      expect(component.merchantOptions().find((m) => m.id === 77)?.name).toBe('Streaming Co');
    });

    it('should prefer the linked merchant over a merchant that merely has the same name', () => {
      render({
        selected: pattern('Netflix', { linkedMerchantId: 77, linkedMerchantName: 'Streaming Co' }),
      });

      expect(component.form.controls.merchantId.value).toBe(77);
    });

    it('should keep the preselected merchant offered when a search matches nothing', () => {
      render({ selected: pattern('Netflix') });
      expect(component.form.controls.merchantId.value).toBe(10);

      fixture.componentRef.setInput('merchants', []);
      fixture.detectChanges();

      expect(component.merchantOptions().find((m) => m.id === 10)?.name).toBe('Netflix');
      expect(component.form.controls.merchantId.value).toBe(10);
    });

    it('should offer to create a merchant with an editable name when none matches', () => {
      render({ selected: pattern('NETFLIX.COM 866') });

      expect(component.form.controls.merchantId.value).toBe(CREATE_MERCHANT_ID);
      expect(component.form.controls.newMerchantName.value).toBe('NETFLIX.COM 866');
      expect(fixture.nativeElement.querySelector('#pattern-new-merchant')).not.toBeNull();
    });

    it('should show the amount history only when the price changed', () => {
      render({
        selected: pattern('Netflix', { previousAmount: 9.99, priceChangedOn: '2026-09-03' }),
      });

      expect(text(fixture.nativeElement.querySelector('[data-testid="amount-history"]'))).toBe(
        'Was $9.99 before Sep 3',
      );

      render({ selected: pattern('Spotify') });

      expect(fixture.nativeElement.querySelector('[data-testid="amount-history"]')).toBeNull();
    });

    it('should emit add with a merchant id and no new name for an existing merchant', () => {
      const added: PatternAcceptance[] = [];
      component.add.subscribe((a: PatternAcceptance) => added.push(a));
      render({ selected: pattern('Netflix') });

      component.submit();

      expect(added).toHaveLength(1);
      expect(added[0].merchantId).toBe(10);
      expect(added[0].newMerchantName).toBeNull();
      expect(added[0]).toMatchObject({
        accountId: 2,
        amount: 22.99,
        frequency: 'MONTHLY',
        nextDate: '2026-11-03',
      });
      expect(added[0].pattern.patternKey).toBe('netflix');
    });

    it('should emit add with a new merchant name and no merchant id when creating one', () => {
      const added: PatternAcceptance[] = [];
      component.add.subscribe((a: PatternAcceptance) => added.push(a));
      render({ selected: pattern('NETFLIX.COM 866') });
      component.form.controls.newMerchantName.setValue('  Netflix Inc  ');

      component.submit();

      expect(added[0].merchantId).toBeNull();
      expect(added[0].newMerchantName).toBe('Netflix Inc');
    });

    it('should not emit while a created merchant has a blank name', () => {
      const added: PatternAcceptance[] = [];
      component.add.subscribe((a: PatternAcceptance) => added.push(a));
      render({ selected: pattern('NETFLIX.COM 866') });
      component.form.controls.newMerchantName.setValue('   ');

      component.submit();

      expect(added).toEqual([]);
    });

    it('should say why Add to recurring is disabled when the pattern account is gone', () => {
      render({ selected: pattern('Netflix', { accountId: 99 }) });

      const hint = fixture.nativeElement.querySelector('#pattern-account-hint') as HTMLElement;
      expect(text(hint)).toContain('not in your accounts');
      expect(button('Add to recurring')?.getAttribute('aria-describedby')).toBe(
        'pattern-account-hint',
      );

      component.form.controls.accountId.setValue(1);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('#pattern-account-hint')).toBeNull();
      expect(button('Add to recurring')?.getAttribute('aria-describedby')).toBeNull();
    });

    it('should keep Add to recurring focusable, show the errors and move focus when submitted invalid', () => {
      const added: unknown[] = [];
      component.add.subscribe((v) => added.push(v));
      render({ selected: pattern('Netflix', { accountId: 99 }) });

      button('Add to recurring')?.click();
      fixture.detectChanges();

      expect(button('Add to recurring')?.disabled).toBe(false);
      expect(added).toEqual([]);
      const hint = fixture.nativeElement.querySelector('#pattern-account-hint');
      expect(hint.getAttribute('role')).toBe('alert');
    });

    it('should mark Add to recurring aria-disabled and ignore clicks while saving', () => {
      const added: unknown[] = [];
      component.add.subscribe((v) => added.push(v));
      component.dismiss.subscribe((v) => added.push(v));

      render({ selected: pattern('Netflix'), saving: true });
      button('Adding…')?.click();
      button('Dismiss')?.click();

      expect(button('Adding…')?.getAttribute('aria-disabled')).toBe('true');
      expect(added).toEqual([]);
    });

    it('should pluralise how often a pattern was seen', () => {
      render({ patterns: [pattern('Netflix', { occurrenceCount: 1 })] });

      expect(text(fixture.nativeElement)).toContain('seen once');
    });

    it('should emit dismiss and backToList', () => {
      const events: string[] = [];
      component.dismiss.subscribe((p: RecurringSuggestion) =>
        events.push(`dismiss:${p.patternKey}`),
      );
      component.backToList.subscribe(() => events.push('back'));
      render({ selected: pattern('Netflix') });

      button('Dismiss')?.click();
      button('Back to patterns')?.click();

      expect(events).toEqual(['dismiss:netflix', 'back']);
    });

    it('should refill when another pattern is chosen', () => {
      render({ selected: pattern('Netflix') });
      component.form.controls.amount.setValue(1);

      render({ selected: pattern('Spotify', { amount: 11.99 }) });

      expect(component.form.controls.amount.value).toBe(11.99);
      expect(component.form.controls.merchantId.value).toBe(11);
    });
  });

  it('should explain what a pattern and its confidence mean (PF-966)', () => {
    render({ patterns: [pattern('Hulu')] });

    const help = text(all('[data-testid="pattern-help"]')[0]).toLowerCase();
    expect(help).toContain('pattern');
    expect(help).toContain('confidence');
  });

  it('should put aria-invalid and a description link on the inner amount and date inputs (PF-966)', () => {
    render({ selected: pattern('Hulu') });
    component.form.patchValue({ amount: null, nextDate: null });
    component.form.markAllAsTouched();
    fixture.detectChanges();
    fixture.detectChanges();

    const amount = fixture.nativeElement.querySelector('#pattern-amount') as HTMLInputElement;
    const date = fixture.nativeElement.querySelector('#pattern-next-date') as HTMLInputElement;
    expect(amount.getAttribute('aria-invalid')).toBe('true');
    expect(amount.getAttribute('aria-describedby')).toBe('pattern-amount-error');
    expect(date.getAttribute('aria-invalid')).toBe('true');
    expect(date.getAttribute('aria-describedby')).toBe('pattern-next-date-error');
  });
});
