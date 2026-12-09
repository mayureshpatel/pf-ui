import { vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AccountEditFormComponent } from './account-edit-form.component';
import { Account, AccountType, BankName } from '@models/account.model';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';

describe('AccountEditFormComponent', () => {
  let component: AccountEditFormComponent;
  let fixture: ComponentFixture<AccountEditFormComponent>;

  const mockAccountTypes: AccountType[] = [
    {
      code: 'CHECKING',
      label: 'Checking',
      isAsset: true,
      sortOrder: 1,
      isActive: true,
      icon: 'pi-money-bill',
      color: 'green',
    },
  ];

  const mockAccount = {
    id: 1,
    name: 'Existing Account',
    type: mockAccountTypes[0],
    currentBalance: 500,
    currency: { code: 'USD', name: 'US Dollar', symbol: '$', isActive: true },
    bank: BankName.STANDARD,
    version: 1,
    user: { id: 1 },
  } as Account;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AccountEditFormComponent, NoopAnimationsModule],
    }).compileComponents();

    fixture = TestBed.createComponent(AccountEditFormComponent);
    component = fixture.componentInstance;

    fixture.componentRef.setInput('accountTypes', mockAccountTypes);
    fixture.componentRef.setInput('account', null);
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('bankOptions', () => {
    it('offers the savings and investment import formats', () => {
      const options = component.bankOptions.map((o) => [o.label, o.value]);
      expect(options).toEqual(
        expect.arrayContaining([
          ['Ally savings', BankName.ALLY],
          ['Fidelity 401(k)', BankName.FIDELITY_RETIREMENT],
          ['Fidelity brokerage', BankName.FIDELITY_BROKERAGE],
        ]),
      );
    });
  });

  describe('isEditMode', () => {
    it('should be false when account is null and true when an account is provided', () => {
      fixture.componentRef.setInput('account', null);
      fixture.detectChanges();
      expect(component.isEditMode()).toBe(false);

      fixture.componentRef.setInput('account', mockAccount);
      fixture.detectChanges();
      expect(component.isEditMode()).toBe(true);
    });
  });

  describe('onShow', () => {
    it('should patch form for creation when account is null', () => {
      fixture.componentRef.setInput('account', null);

      component.form.controls.name.setValue('Dirty Name');
      component.errorMessage.set('Error');

      component.onShow();

      expect(component.errorMessage()).toBeNull();
      expect(component.form.controls.id.value).toBeNull();
      expect(component.form.controls.name.value).toBe('');
      expect(component.form.controls.type.value).toBeNull();
      expect(component.form.controls.currentBalance.value).toBe(0);
      expect(component.form.controls.bankName.value).toBeNull();
      expect(component.form.controls.currentBalance.enabled).toBe(true);
    });

    it('should patch form with account data when account is provided', () => {
      fixture.componentRef.setInput('account', mockAccount);

      component.onShow();

      expect(component.form.controls.id.value).toBe(mockAccount.id);
      expect(component.form.controls.name.value).toBe(mockAccount.name);
      expect(component.form.controls.type.value).toEqual(mockAccount.type);
      expect(component.form.controls.currencyCode.value).toBe(mockAccount.currency.code);
      expect(component.form.controls.currentBalance.value).toBe(mockAccount.currentBalance);
      expect(component.form.controls.bankName.value).toBe(mockAccount.bank);
      expect(component.form.controls.currentBalance.disabled).toBe(true);
    });
  });

  describe('onSubmit', () => {
    it('should not emit save event if form is invalid', () => {
      vi.spyOn(component.save, 'emit');
      vi.spyOn(component.form, 'markAllAsTouched');

      component.onSubmit();

      expect(component.form.markAllAsTouched).toHaveBeenCalled();
      expect(component.save.emit).not.toHaveBeenCalled();
    });

    it('should emit create request when account is null', () => {
      vi.spyOn(component.save, 'emit');
      fixture.componentRef.setInput('account', null);

      component.form.patchValue({
        name: 'New Account',
        type: mockAccountTypes[0],
        currencyCode: 'USD',
        currentBalance: 100,
        bankName: BankName.STANDARD,
      });

      component.onSubmit();

      expect(component.save.emit).toHaveBeenCalledWith({
        name: 'New Account',
        type: 'CHECKING',
        startingBalance: 100,
        currencyCode: 'USD',
        bankName: 'STANDARD',
      });
    });

    it(
      'bug regression: should keep a null bankName as null on create, not fall back to an empty ' +
        "string -- the empty string used to slip past the backend's null-only guard in " +
        "AccountDtoMapper and throw when the row was later read back (BankName.fromString('')), " +
        'breaking GET /accounts for the whole user, not just the account with no bank',
      () => {
        vi.spyOn(component.save, 'emit');
        fixture.componentRef.setInput('account', null);

        component.form.patchValue({
          name: 'New Account',
          type: mockAccountTypes[0],
          currencyCode: 'USD',
          currentBalance: 100,
          bankName: null,
        });

        component.onSubmit();

        expect(component.save.emit).toHaveBeenCalledWith(
          expect.objectContaining({
            bankName: null,
          }),
        );
      },
    );

    it('should emit update request when account is provided', () => {
      vi.spyOn(component.save, 'emit');
      fixture.componentRef.setInput('account', mockAccount);

      component.onShow();

      component.form.patchValue({
        name: 'Updated Name',
        bankName: BankName.CAPITAL_ONE,
      });

      component.onSubmit();

      expect(component.save.emit).toHaveBeenCalledWith({
        id: mockAccount.id,
        name: 'Updated Name',
        type: 'CHECKING',
        currencyCode: 'USD',
        bankName: 'CAPITAL_ONE',
        version: mockAccount.version,
      });
    });

    it('bug regression: should keep a null bankName as null on update too, not fall back to an empty string', () => {
      vi.spyOn(component.save, 'emit');
      fixture.componentRef.setInput('account', mockAccount);

      component.onShow();

      component.form.patchValue({
        bankName: null,
      });

      component.onSubmit();

      expect(component.save.emit).toHaveBeenCalledWith(
        expect.objectContaining({
          bankName: null,
        }),
      );
    });
  });

  describe('as a panel body', () => {
    it("should show the account's current type selected even when the account's type object differs from the option list entry", () => {
      const accountWithLooseType = {
        ...mockAccount,
        type: { ...mockAccountTypes[0], sortOrder: null as unknown as number, isActive: false },
      } as Account;

      fixture.componentRef.setInput('account', accountWithLooseType);
      fixture.detectChanges();

      const label: HTMLElement = fixture.nativeElement.querySelector(
        '#type-label ~ p-select .p-select-label',
      );
      expect(label.textContent?.trim()).toBe('Checking');
    });

    it('should keep what the user typed when the same account is refreshed in the background', () => {
      fixture.componentRef.setInput('account', mockAccount);
      fixture.detectChanges();
      component.form.patchValue({ name: 'TYPED' });

      fixture.componentRef.setInput('account', { ...mockAccount });
      fixture.detectChanges();

      expect(component.form.getRawValue().name).toBe('TYPED');
    });

    it('should reset when a different account is shown, and when switching to add', () => {
      fixture.componentRef.setInput('account', mockAccount);
      fixture.detectChanges();

      fixture.componentRef.setInput('account', { ...mockAccount, id: 99, name: 'OTHER' });
      fixture.detectChanges();
      expect(component.form.getRawValue().name).toBe('OTHER');

      fixture.componentRef.setInput('account', null);
      fixture.detectChanges();
      expect(component.form.getRawValue().name).toBe('');
      expect(component.isEditMode()).toBe(false);
    });

    it('should say what is missing, in words, after saving an incomplete form, and send nothing', () => {
      const saved = vi.fn();
      component.save.subscribe(saved);
      expect(fixture.nativeElement.querySelector('[data-testid="name-error"]')).toBeNull();

      component.submit();
      fixture.detectChanges();

      expect(saved).not.toHaveBeenCalled();
      expect(
        fixture.nativeElement.querySelector('[data-testid="name-error"]').textContent,
      ).toContain('Name is required.');
      expect(
        fixture.nativeElement.querySelector('[data-testid="type-error"]').textContent,
      ).toContain('Choose an account type.');
    });

    it('should label the balance Initial when adding and show the reconcile note when editing', () => {
      expect(fixture.nativeElement.textContent).toContain('Initial balance');
      expect(fixture.nativeElement.textContent).not.toContain('Change the balance by reconciling.');

      fixture.componentRef.setInput('account', mockAccount);
      fixture.detectChanges();

      expect(fixture.nativeElement.textContent).toContain('Current balance');
      expect(fixture.nativeElement.textContent).toContain('Change the balance by reconciling.');
    });
  });

  describe('init and the first render', () => {
    const fresh = (account: Account | null): AccountEditFormComponent => {
      const f = TestBed.createComponent(AccountEditFormComponent);
      f.componentRef.setInput('accountTypes', mockAccountTypes);
      f.componentRef.setInput('account', account);
      fixture = f;
      return f.componentInstance;
    };

    it('should fill its fields at init, before any effect or render', () => {
      const c = fresh(mockAccount);

      c.ngOnInit();

      expect(c.form.getRawValue().name).toBe('Existing Account');
      expect(c.form.getRawValue().currencyCode).toBe('USD');
    });

    it('should not reset again on the first render (typing survives it)', () => {
      const c = fresh(null);
      c.ngOnInit();
      c.form.patchValue({ name: 'Typed early' });

      fixture.detectChanges();

      expect(c.form.getRawValue().name).toBe('Typed early');
    });

    it('should still reset when another account is shown', () => {
      const c = fresh(null);
      fixture.detectChanges();
      c.form.patchValue({ name: 'Typed' });

      fixture.componentRef.setInput('account', mockAccount);
      fixture.detectChanges();

      expect(c.form.getRawValue().name).toBe('Existing Account');
    });
  });

  describe('Balance is entered by hand', () => {
    const toggle = (): HTMLInputElement =>
      fixture.nativeElement.querySelector('[data-testid="manual-toggle"]');

    it('should show the toggle with its label', () => {
      expect(toggle()).not.toBeNull();
      expect(fixture.nativeElement.textContent).toContain('Balance is entered by hand');
    });

    it('should send balanceMode MANUAL on create when switched on', () => {
      vi.spyOn(component.save, 'emit');
      component.form.patchValue({
        name: 'Roth IRA',
        type: mockAccountTypes[0],
        currentBalance: 100,
        manualBalance: true,
      });

      component.onSubmit();

      expect(component.save.emit).toHaveBeenCalledWith(
        expect.objectContaining({ balanceMode: 'MANUAL' }),
      );
    });

    it('should omit balanceMode on create when left off', () => {
      vi.spyOn(component.save, 'emit');
      component.form.patchValue({ name: 'A', type: mockAccountTypes[0] });

      component.onSubmit();

      const request = (component.save.emit as ReturnType<typeof vi.fn>).mock.calls[0][0];
      expect('balanceMode' in request).toBe(false);
    });

    it('should start on for a hand-entered account and send DERIVED when switched off', () => {
      vi.spyOn(component.save, 'emit');
      fixture.componentRef.setInput('account', { ...mockAccount, balanceMode: 'MANUAL' });
      fixture.detectChanges();
      expect(component.form.controls.manualBalance.value).toBe(true);

      component.form.controls.manualBalance.setValue(false);
      component.onSubmit();

      expect(component.save.emit).toHaveBeenCalledWith(
        expect.objectContaining({ id: mockAccount.id, balanceMode: 'DERIVED' }),
      );
    });

    it('should send balanceMode MANUAL on update when switched on for a derived account', () => {
      vi.spyOn(component.save, 'emit');
      fixture.componentRef.setInput('account', { ...mockAccount, balanceMode: 'DERIVED' });
      fixture.detectChanges();
      expect(component.form.controls.manualBalance.value).toBe(false);

      component.form.controls.manualBalance.setValue(true);
      component.onSubmit();

      expect(component.save.emit).toHaveBeenCalledWith(
        expect.objectContaining({ id: mockAccount.id, balanceMode: 'MANUAL' }),
      );
    });

    it('should hint that transactions change the balance again only when a manual account is switched off', () => {
      const hint = (): HTMLElement | null =>
        fixture.nativeElement.querySelector('[data-testid="manual-off-hint"]');

      fixture.componentRef.setInput('account', { ...mockAccount, balanceMode: 'DERIVED' });
      fixture.detectChanges();
      component.form.controls.manualBalance.setValue(true);
      fixture.detectChanges();
      expect(hint()).toBeNull();

      fixture.componentRef.setInput('account', { ...mockAccount, id: 2, balanceMode: 'MANUAL' });
      fixture.detectChanges();
      expect(hint()).toBeNull();

      component.form.controls.manualBalance.setValue(false);
      fixture.detectChanges();
      expect(hint()?.textContent).toContain('Transactions will change this balance again.');

      fixture.componentRef.setInput('account', null);
      fixture.detectChanges();
      expect(hint()).toBeNull();
    });

    describe('loan default', () => {
      const loan: AccountType = {
        ...mockAccountTypes[0],
        code: 'LOAN',
        label: 'Loan',
        isAsset: false,
      };

      it('should switch the toggle on when the type is changed to Loan while creating', () => {
        fixture.componentRef.setInput('account', null);
        fixture.detectChanges();
        expect(component.form.controls.manualBalance.value).toBe(false);

        component.form.controls.type.setValue(loan);

        expect(component.form.controls.manualBalance.value).toBe(true);
      });

      it('should leave the toggle alone for other types while creating', () => {
        fixture.componentRef.setInput('account', null);
        fixture.detectChanges();

        component.form.controls.type.setValue(mockAccountTypes[0]);

        expect(component.form.controls.manualBalance.value).toBe(false);
      });

      it('should not force the toggle on an existing derived account whose type is changed to Loan', () => {
        fixture.componentRef.setInput('account', { ...mockAccount, balanceMode: 'DERIVED' });
        fixture.detectChanges();

        component.form.controls.type.setValue(loan);

        expect(component.form.controls.manualBalance.value).toBe(false);
      });
    });

    it('should offer the Loan type when the account types include it', () => {
      const loan: AccountType = {
        ...mockAccountTypes[0],
        code: 'LOAN',
        label: 'Loan',
        isAsset: false,
      };
      fixture.componentRef.setInput('accountTypes', [...mockAccountTypes, loan]);
      fixture.detectChanges();

      expect(component.accountTypes().map((t) => t.code)).toContain('LOAN');
    });
  });

  describe('required name', () => {
    it('should stay quiet after a bare Tab-through of the Name field', () => {
      const input: HTMLInputElement = fixture.nativeElement.querySelector('#name');

      input.dispatchEvent(new Event('blur'));
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('[data-testid="name-error"]')).toBeNull();
      expect(input.getAttribute('aria-invalid')).toBeNull();
    });

    it('should complain once the Name was edited and emptied', () => {
      const input: HTMLInputElement = fixture.nativeElement.querySelector('#name');

      input.value = 'x';
      input.dispatchEvent(new Event('input'));
      input.value = '';
      input.dispatchEvent(new Event('input'));
      input.dispatchEvent(new Event('blur'));
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('[data-testid="name-error"]')).not.toBeNull();
    });

    it('should forget an earlier save attempt when another account is shown', () => {
      component.submit();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('[data-testid="name-error"]')).not.toBeNull();

      fixture.componentRef.setInput('account', mockAccount);
      fixture.detectChanges();
      fixture.componentRef.setInput('account', null);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('[data-testid="name-error"]')).toBeNull();
    });
  });

  describe('manual balance hint', () => {
    it('should be linked to the checkbox that it explains', () => {
      const toggle: HTMLElement = fixture.nativeElement.querySelector(
        '[data-testid="manual-toggle"]',
      );

      expect(toggle.getAttribute('aria-describedby')).toBe('manual-hint');
      expect(fixture.nativeElement.querySelector('#manual-hint')).not.toBeNull();
    });
  });

  describe('locked fields', () => {
    it('should show Currency and Current balance as plain text, not inputs, when editing', () => {
      fixture.componentRef.setInput('account', mockAccount);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('input#currency')).toBeNull();
      expect(fixture.nativeElement.querySelector('#balance')).toBeNull();
      expect(
        fixture.nativeElement.querySelector('[data-testid="currency-value"]').textContent,
      ).toContain('USD');
      expect(
        fixture.nativeElement.querySelector('[data-testid="balance-value"]').textContent,
      ).toContain('$500.00');
    });

    it('should keep only the currency hint, and the initial balance input, when creating', () => {
      expect(fixture.nativeElement.querySelector('input#currency')).toBeNull();
      expect(fixture.nativeElement.querySelector('#currency-hint').textContent).toContain(
        'US dollars',
      );
      expect(fixture.nativeElement.querySelector('#balance')).not.toBeNull();
    });
  });

  describe('accessibility', () => {
    it('should link the name error to its field and focus the field on a failed submit', () => {
      document.body.appendChild(fixture.nativeElement);

      component.onSubmit();
      fixture.detectChanges();

      const input: HTMLInputElement = fixture.nativeElement.querySelector('#name');
      const error: HTMLElement = fixture.nativeElement.querySelector('#name-error');
      expect(input.getAttribute('aria-invalid')).toBe('true');
      expect(input.getAttribute('aria-describedby')).toBe('name-error');
      expect(error.getAttribute('role')).toBe('alert');
      expect(document.activeElement).toBe(input);
      fixture.nativeElement.remove();
    });

    it('should explain the locked Currency in both modes', () => {
      expect(fixture.nativeElement.querySelector('#currency-hint')?.textContent).toContain(
        'US dollars',
      );

      fixture.componentRef.setInput('account', mockAccount);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('#currency-hint')?.textContent).toContain(
        'cannot change',
      );
    });

    it('should point a hand-entered account at Update balance, and others at reconciling', () => {
      fixture.componentRef.setInput('account', { ...mockAccount, balanceMode: 'MANUAL' });
      fixture.detectChanges();

      const hint = (): string =>
        fixture.nativeElement.querySelector('[data-testid="balance-hint"]')?.textContent ?? '';
      expect(hint()).toContain('Update balance');

      component.form.controls.manualBalance.setValue(false);
      fixture.detectChanges();

      expect(hint()).toContain('reconciling');
    });

    it('should link an unchosen type to its alert once touched', () => {
      component.form.controls.type.markAsTouched();
      fixture.detectChanges();

      const select: HTMLElement = fixture.nativeElement.querySelector('#type');
      expect(select.getAttribute('aria-invalid')).toBe('true');
      expect(select.getAttribute('aria-describedby')).toBe('type-error');
    });

    it('should give the inputs and the toggle row a 44px phone size', () => {
      expect(fixture.nativeElement.querySelector('#name').className).toContain('max-lg:min-h-11');
      expect(
        fixture.nativeElement.querySelector('[data-testid="manual-toggle"]').closest('label')
          .className,
      ).toContain('max-lg:min-h-11');
    });
  });

  describe('opening date', () => {
    const create = (openedOn: Date | null) => {
      const emitted = vi.spyOn(component.save, 'emit');
      component.form.patchValue({ name: 'Loan', type: mockAccountTypes[0], openedOn });
      component.onSubmit();
      return emitted.mock.calls[0][0];
    };

    it('sends the picked calendar day', () => {
      expect(create(new Date(2015, 0, 1)).openedOn).toBe('2015-01-01');
    });

    it('sends no opening date when the field is empty', () => {
      expect(create(null).openedOn).toBeUndefined();
    });

    it('fills the saved date when editing and keeps it on save', () => {
      fixture.componentRef.setInput('account', { ...mockAccount, openedOn: '2015-01-01' });
      fixture.detectChanges();
      const emitted = vi.spyOn(component.save, 'emit');

      expect(component.form.controls.openedOn.value).toEqual(new Date(2015, 0, 1));
      component.onSubmit();

      expect(emitted.mock.calls[0][0].openedOn).toBe('2015-01-01');
    });

    it('offers an optional field that does not allow future days', () => {
      const field: HTMLElement = fixture.nativeElement;

      expect(field.querySelector('label[for="opened-on"]')?.textContent).toContain('Opened on');
      expect(component.today.getTime()).toBeLessThanOrEqual(Date.now());
    });
  });
});
