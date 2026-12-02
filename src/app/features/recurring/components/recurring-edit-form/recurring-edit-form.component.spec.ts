import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Account } from '@models/account.model';
import { Merchant } from '@models/merchant.model';
import { RecurringTransaction } from '@models/recurring.model';
import { RecurringEditFormComponent, RecurringFormValue } from './recurring-edit-form.component';

const accounts = [
  { id: 1, name: 'Checking' },
  { id: 2, name: 'Credit Card' },
] as Account[];
const merchants = [
  { id: 10, name: 'Netflix' },
  { id: 11, name: 'Spotify' },
] as Merchant[];

const netflix: RecurringTransaction = {
  id: 7,
  userId: 1,
  account: accounts[0],
  merchant: merchants[0],
  amount: 10,
  frequency: 'MONTHLY',
  nextDate: '2026-11-03',
  active: true,
};

describe('RecurringEditFormComponent', () => {
  let fixture: ComponentFixture<RecurringEditFormComponent>;
  let component: RecurringEditFormComponent;

  function render(item: RecurringTransaction | null, merchantList: Merchant[] = merchants): void {
    fixture.componentRef.setInput('item', item);
    fixture.componentRef.setInput('accounts', accounts);
    fixture.componentRef.setInput('merchants', merchantList);
    fixture.detectChanges();
  }
  const all = <T extends HTMLElement>(s: string): T[] =>
    Array.from(fixture.nativeElement.querySelectorAll(s));
  const text = (e: Element | null | undefined): string =>
    (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const button = (name: string): HTMLButtonElement | undefined =>
    all<HTMLButtonElement>('button').find((b) => text(b) === name);
  const fillValid = (): void =>
    component.form.patchValue({
      merchantId: 10,
      accountId: 1,
      amount: 22.99,
      frequency: 'MONTHLY',
      nextDate: new Date(2026, 10, 3),
    });

  afterEach(() => {
    vi.useRealTimers();
  });

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 9, 25));
    await TestBed.configureTestingModule({
      imports: [RecurringEditFormComponent, NoopAnimationsModule],
    }).compileComponents();
    fixture = TestBed.createComponent(RecurringEditFormComponent);
    component = fixture.componentInstance;
  });

  it('should fill every field from the item', () => {
    render(netflix);

    const value = component.form.getRawValue();
    expect(value.merchantId).toBe(10);
    expect(value.accountId).toBe(1);
    expect(value.amount).toBe(10);
    expect(value.frequency).toBe('MONTHLY');
    expect(value.nextDate).toEqual(new Date(2026, 10, 3));
  });

  it('should start an empty add form as monthly and invalid', () => {
    render(null);

    expect(component.form.controls.frequency.value).toBe('MONTHLY');
    expect(component.form.valid).toBe(false);
  });

  it('should require merchant, account, amount, frequency and date and emit nothing while invalid', () => {
    render(null);
    const saved: RecurringFormValue[] = [];
    component.save.subscribe((v: RecurringFormValue) => saved.push(v));
    component.form.controls.frequency.setValue(null);

    component.submit();

    expect(saved).toEqual([]);
    for (const control of Object.values(component.form.controls)) {
      expect(control.touched).toBe(true);
    }
    expect(component.form.controls.merchantId.errors?.['required']).toBe(true);
    expect(component.form.controls.accountId.errors?.['required']).toBe(true);
    expect(component.form.controls.amount.errors?.['required']).toBe(true);
    expect(component.form.controls.frequency.errors?.['required']).toBe(true);
    expect(component.form.controls.nextDate.errors?.['required']).toBe(true);
  });

  it('should announce each error, link it to its field and focus the first invalid one', () => {
    render(null);

    component.submit();
    fixture.detectChanges();

    const error: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="merchant-error"]',
    );
    expect(error.getAttribute('role')).toBe('alert');
    expect(error.id).toBe('recurring-merchant-error');
    fixture.detectChanges();
    const select: HTMLElement = fixture.nativeElement.querySelector('#recurring-merchant');
    expect(select.getAttribute('aria-invalid')).toBe('true');
    expect(select.getAttribute('aria-describedby')).toBe('recurring-merchant-error');
    expect(fixture.nativeElement.contains(document.activeElement)).toBe(true);
  });

  it('should ignore Pause, Update price and Delete while busy', () => {
    render(netflix);
    fixture.componentRef.setInput('busy', true);
    fixture.detectChanges();
    const events: string[] = [];
    component.togglePaused.subscribe(() => events.push('pause'));
    component.deleteItem.subscribe(() => events.push('delete'));

    for (const b of Array.from(
      fixture.nativeElement.querySelectorAll('button'),
    ) as HTMLButtonElement[]) {
      b.click();
    }

    expect(events).toEqual([]);
  });

  it('should reject zero and negative amounts', () => {
    render(null);
    fillValid();

    component.form.controls.amount.setValue(0);
    expect(component.form.controls.amount.valid).toBe(false);
    component.form.controls.amount.setValue(-5);
    expect(component.form.controls.amount.valid).toBe(false);
    component.form.controls.amount.setValue(0.01);
    expect(component.form.controls.amount.valid).toBe(true);
  });

  it('should emit the value without an id in add mode and with the id in edit mode', () => {
    const saved: RecurringFormValue[] = [];
    component.save.subscribe((v: RecurringFormValue) => saved.push(v));
    render(null);
    fillValid();

    component.submit();
    render(netflix);
    component.submit();

    expect(saved[0]).toEqual({
      merchantId: 10,
      accountId: 1,
      amount: 22.99,
      frequency: 'MONTHLY',
      nextDate: '2026-11-03',
      active: true,
    });
    expect(saved[1].id).toBe(7);
    expect(saved[1].amount).toBe(10);
  });

  it('should submit the next date from local getters, not a UTC-shifted string', () => {
    render(null);
    fillValid();
    const lateEvening = new Date(2026, 10, 3, 23, 30);
    component.form.controls.nextDate.setValue(lateEvening);
    const saved: RecurringFormValue[] = [];
    component.save.subscribe((v: RecurringFormValue) => saved.push(v));

    component.submit();

    expect(saved[0].nextDate).toBe('2026-11-03');
  });

  it('should keep the paused state of the item when saving', () => {
    render({ ...netflix, active: false });
    const saved: RecurringFormValue[] = [];
    component.save.subscribe((v: RecurringFormValue) => saved.push(v));

    component.submit();

    expect(saved[0].active).toBe(false);
  });

  it('should show the last charge line', () => {
    render({ ...netflix, lastChargeDate: '2026-10-03', lastChargeAmount: 12 });

    expect(text(fixture.nativeElement.querySelector('[data-testid="last-charge"]'))).toBe(
      'Last charged Oct 3, $12.00',
    );
  });

  it('should show the price-change note and emit updatePrice', () => {
    let updated = 0;
    component.updatePrice.subscribe(() => updated++);
    render({ ...netflix, priceChange: { previousAmount: 10, newAmount: 12, since: '2026-09-03' } });

    button('Update price')?.click();

    expect(text(fixture.nativeElement.querySelector('[data-testid="price-change"]'))).toBe(
      'Was $10.00, now $12.00 since Sep 3',
    );
    expect(updated).toBe(1);
  });

  it('should offer Pause for an active item and Resume for a paused one', () => {
    let toggled = 0;
    component.togglePaused.subscribe(() => toggled++);

    render(netflix);

    expect(button('Pause')).toBeDefined();
    expect(button('Resume')).toBeUndefined();
    button('Pause')?.click();
    expect(toggled).toBe(1);

    render({ ...netflix, active: false });

    expect(button('Resume')).toBeDefined();
  });

  it('should emit deleteItem and hide the item actions in add mode', () => {
    let deleted = 0;
    component.deleteItem.subscribe(() => deleted++);
    render(netflix);

    button('Delete')?.click();

    expect(deleted).toBe(1);

    render(null);

    expect(button('Delete')).toBeUndefined();
    expect(button('Pause')).toBeUndefined();
  });

  it('should refill when a different item is shown and keep typing when only the lists change', () => {
    render(netflix);
    component.form.controls.amount.setValue(11);
    component.form.controls.amount.markAsDirty();

    render(netflix, [merchants[0]]);

    expect(component.form.controls.amount.value).toBe(11);

    render({ ...netflix, id: 8, amount: 40 });

    expect(component.form.controls.amount.value).toBe(40);
    expect(component.form.dirty).toBe(false);
  });

  it('should show the saved values again when the same item reloads and the form is untouched', () => {
    render(netflix);

    render({ ...netflix, amount: 12, priceChange: null });

    expect(component.form.controls.amount.value).toBe(12);
    expect(component.form.dirty).toBe(false);
  });

  it('should keep what the user typed when the same item reloads under unsaved edits', () => {
    render(netflix);
    component.form.controls.amount.setValue(11);
    component.form.controls.amount.markAsDirty();

    render({ ...netflix, amount: 12 });

    expect(component.form.controls.amount.value).toBe(11);
  });

  it('should include the item merchant in the choices even when the search no longer lists it', () => {
    render(netflix, [merchants[1]]);

    expect(component.merchantChoices().map((m) => m.id)).toEqual([11, 10]);
  });

  it('should emit what is typed into the merchant search', () => {
    const filters: string[] = [];
    component.merchantFilter.subscribe((term: string) => filters.push(term));
    render(netflix);

    component.onMerchantFilter('spo');

    expect(filters).toEqual(['spo']);
  });

  describe('leftovers (PF-966)', () => {
    const inner = (id: string): HTMLInputElement =>
      fixture.nativeElement.querySelector('#' + id) as HTMLInputElement;

    it('should put aria-invalid and a description link on the inner amount and date inputs', () => {
      render(null);
      component.submit();
      fixture.detectChanges();
      fixture.detectChanges();

      expect(inner('recurring-amount').getAttribute('aria-invalid')).toBe('true');
      expect(inner('recurring-amount').getAttribute('aria-describedby')).toBe(
        'recurring-amount-error',
      );
      expect(inner('recurring-next-date').getAttribute('aria-invalid')).toBe('true');
      expect(inner('recurring-next-date').getAttribute('aria-describedby')).toBe(
        'recurring-next-date-error',
      );
    });

    it('should clear them once the fields are valid', () => {
      render(null);
      component.submit();
      fixture.detectChanges();
      fillValid();
      fixture.detectChanges();
      fixture.detectChanges();

      expect(inner('recurring-amount').hasAttribute('aria-invalid')).toBe(false);
      expect(inner('recurring-next-date').hasAttribute('aria-invalid')).toBe(false);
    });

    it('should make the amount, date, selects and calendar button 44px on phones', () => {
      render(null);

      expect(inner('recurring-amount').className).toContain('max-lg:min-h-11');
      expect(inner('recurring-next-date').className).toContain('max-lg:min-h-11');
      for (const select of all('p-select')) expect(select.className).toContain('max-lg:min-h-11');
      expect(all('.p-datepicker-dropdown')[0].className).toContain('max-lg:min-w-11');
    });

    it('should submit on Enter in the date field instead of opening the calendar', () => {
      render(null);
      fillValid();
      const saved: RecurringFormValue[] = [];
      component.save.subscribe((v) => saved.push(v));

      inner('recurring-next-date').dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      );

      expect(saved.length).toBe(1);
    });

    it('should commit a typed date as it is typed', () => {
      render(null);
      const field = inner('recurring-next-date');

      field.dispatchEvent(new KeyboardEvent('keydown', { key: '5', bubbles: true }));
      field.value = '2026-12-05';
      field.dispatchEvent(new Event('input', { bubbles: true }));
      fixture.detectChanges();

      const value = component.form.controls.nextDate.value as Date;
      expect(value.getFullYear()).toBe(2026);
      expect(value.getMonth()).toBe(11);
      expect(value.getDate()).toBe(5);
    });

    it('should show that an item is paused, not only through the Resume label', () => {
      render({ ...netflix, active: false });

      expect(text(all('[data-testid="paused-status"]')[0])).toContain('Paused');
      expect(button('Resume')).toBeTruthy();
    });

    it('should not show a paused status for an active item', () => {
      render(netflix);

      expect(all('[data-testid="paused-status"]').length).toBe(0);
    });

    it('should show error text at 14px or larger', () => {
      render(null);
      component.submit();
      fixture.detectChanges();

      const errors = all('[data-testid$="-error"]');
      expect(errors.length).toBeGreaterThan(0);
      for (const e of errors)
        expect(parseFloat(getComputedStyle(e).fontSize)).toBeGreaterThanOrEqual(14);
    });
  });

  it('should leave Enter on the calendar button to open the calendar (PF-966)', () => {
    render(null);
    fillValid();
    const saved: RecurringFormValue[] = [];
    component.save.subscribe((v) => saved.push(v));
    const icon = fixture.nativeElement.querySelector('.p-datepicker-dropdown') as HTMLElement;

    const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    icon.dispatchEvent(event);

    expect(saved.length).toBe(0);
    expect(event.defaultPrevented).toBe(false);
  });
});
