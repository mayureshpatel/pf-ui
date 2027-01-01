import { vi, Mocked } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AccountReconcileFormComponent } from './account-reconcile-form.component';
import { AccountApiService } from '@features/accounts/services/account-api.service';
import { ToastService } from '@core/services/toast.service';
import { Account } from '@models/account.model';
import { of, Subject, throwError } from 'rxjs';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';

describe('AccountReconcileFormComponent', () => {
  let component: AccountReconcileFormComponent;
  let fixture: ComponentFixture<AccountReconcileFormComponent>;
  let mockAccountApiService: Mocked<Pick<AccountApiService, 'reconcile'>>;
  let mockToastService: Mocked<Pick<ToastService, 'success' | 'error'>>;

  const mockAccount = {
    id: 1,
    name: 'Checking',
    currentBalance: 100,
    currency: { code: 'USD', name: 'US Dollar', symbol: '$', isActive: true },
    version: 1,
  } as Account;

  beforeEach(async () => {
    mockAccountApiService = { reconcile: vi.fn() };
    mockToastService = { success: vi.fn(), error: vi.fn() };

    await TestBed.configureTestingModule({
      imports: [AccountReconcileFormComponent, NoopAnimationsModule],
      providers: [
        { provide: AccountApiService, useValue: mockAccountApiService },
        { provide: ToastService, useValue: mockToastService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AccountReconcileFormComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('account', mockAccount);
  });

  it('should create', () => {
    fixture.detectChanges();
    expect(component).toBeTruthy();
  });

  it('should link the statement balance error to its field once touched', () => {
    fixture.detectChanges();
    component.form.controls.targetBalance.markAsTouched();
    fixture.detectChanges();

    const error: HTMLElement = fixture.nativeElement.querySelector('#target-error');
    expect(error.getAttribute('role')).toBe('alert');
    expect(
      fixture.nativeElement.querySelector('input#targetBalance')?.getAttribute('aria-describedby'),
    ).toContain('target-error');
  });

  describe('for a card or loan (stored negative)', () => {
    const card = {
      ...mockAccount,
      name: 'Discover It',
      currentBalance: -1750.76,
      type: { code: 'CREDIT_CARD', isAsset: false },
    } as Account;

    beforeEach(() => {
      fixture.componentRef.setInput('account', card);
      fixture.detectChanges();
    });

    it('should read the typed statement figure as an amount owed, so the same figure balances', () => {
      component.form.controls.targetBalance.setValue(1750.76);
      fixture.detectChanges();

      expect(component.difference()).toBe(0);
      expect(component.balanced()).toBe(true);
    });

    it('should post the negative balance and a payment-sized adjustment', () => {
      mockAccountApiService.reconcile.mockReturnValue(of(5));
      component.form.controls.targetBalance.setValue(1500);
      fixture.detectChanges();

      component.submit();

      expect(component.difference()).toBe(250.76);
      expect(mockAccountApiService.reconcile).toHaveBeenCalledWith(
        expect.objectContaining({ newBalance: -1500 }),
      );
    });

    it('should word the field as an amount owed', () => {
      expect(
        fixture.nativeElement.querySelector('label[for="targetBalance"]').textContent,
      ).toContain('owed');
    });
  });

  it('should calculate difference correctly', () => {
    fixture.detectChanges();

    expect(component.difference()).toBe(0);

    component.form.controls.targetBalance.setValue(150);
    fixture.detectChanges();

    expect(component.difference()).toBe(50);

    component.form.controls.targetBalance.setValue(80);
    fixture.detectChanges();

    expect(component.difference()).toBe(-20);
  });

  it('should not submit if form is invalid', () => {
    fixture.detectChanges();
    vi.spyOn(component.form, 'markAllAsTouched');

    component.form.controls.targetBalance.setValue(null);
    component.submit();

    expect(component.form.markAllAsTouched).toHaveBeenCalled();
    expect(mockAccountApiService.reconcile).not.toHaveBeenCalled();
  });

  it('should not submit if already saving', () => {
    fixture.detectChanges();
    component.form.patchValue({ targetBalance: 150 });
    mockAccountApiService.reconcile.mockReturnValue(new Subject<number>());

    component.submit();
    component.submit();

    expect(mockAccountApiService.reconcile).toHaveBeenCalledTimes(1);
    expect(component.saving()).toBe(true);
  });

  it('should finish after the form closes and say how it went', () => {
    for (const fails of [false, true]) {
      fixture = TestBed.createComponent(AccountReconcileFormComponent);
      component = fixture.componentInstance;
      fixture.componentRef.setInput('account', mockAccount);
      fixture.detectChanges();
      component.form.patchValue({ targetBalance: 150 });
      const pending = new Subject<number>();
      mockAccountApiService.reconcile.mockReturnValue(pending);
      component.submit();

      fixture.destroy();
      if (fails) pending.error({ status: 400, error: { detail: 'Refused' } });
      else pending.next(1);
    }

    expect(mockToastService.success).toHaveBeenCalledExactlyOnceWith(
      'Account reconciled successfully',
    );
    expect(mockToastService.error).toHaveBeenCalledExactlyOnceWith('Refused');
  });

  it('should submit successfully', () => {
    fixture.detectChanges();
    vi.spyOn(component.reconciled, 'emit');
    mockAccountApiService.reconcile.mockReturnValue(of(1));

    component.form.controls.targetBalance.setValue(150);
    component.submit();

    expect(component.saving()).toBe(false);
    expect(mockAccountApiService.reconcile).toHaveBeenCalledWith({
      accountId: mockAccount.id,
      newBalance: 150,
      version: mockAccount.version,
    });
    expect(mockToastService.success).toHaveBeenCalledWith('Account reconciled successfully');
    expect(component.reconciled.emit).toHaveBeenCalledWith({ adjustment: 50 });
  });

  describe('onBalanceKeyDown', () => {
    it('should submit on Enter', () => {
      fixture.detectChanges();
      mockAccountApiService.reconcile.mockReturnValue(of(1));
      component.form.controls.targetBalance.setValue(150);

      component.onBalanceKeyDown({ key: 'Enter' } as KeyboardEvent);

      expect(mockAccountApiService.reconcile).toHaveBeenCalled();
    });

    it('should not submit on other keys, e.g. a digit being typed', () => {
      fixture.detectChanges();
      component.form.controls.targetBalance.setValue(150);

      component.onBalanceKeyDown({ key: '1' } as KeyboardEvent);

      expect(mockAccountApiService.reconcile).not.toHaveBeenCalled();
    });
  });

  it('should handle submit error', () => {
    fixture.detectChanges();
    const errorResponse = { error: { detail: 'Backend error' } };
    mockAccountApiService.reconcile.mockReturnValue(throwError(() => errorResponse));

    component.form.controls.targetBalance.setValue(150);
    component.submit();

    expect(component.saving()).toBe(false);
    expect(component.errorMessage()).toBe('Backend error');
    expect(mockToastService.success).not.toHaveBeenCalled();
  });

  it('should handle submit error with fallback message', () => {
    fixture.detectChanges();
    mockAccountApiService.reconcile.mockReturnValue(throwError(() => ({})));

    component.form.controls.targetBalance.setValue(150);
    component.submit();

    expect(component.saving()).toBe(false);
    expect(component.errorMessage()).toBe('Failed to reconcile account');
  });

  it('should treat float noise as balanced and never post', () => {
    fixture.componentRef.setInput('account', { ...mockAccount, currentBalance: 0.3 });
    fixture.detectChanges();
    component.form.controls.targetBalance.setValue(0.1 + 0.2);

    component.submit();

    expect(component.difference()).toBe(0);
    expect(component.balanced()).toBe(true);
    expect(mockAccountApiService.reconcile).not.toHaveBeenCalled();
  });

  it('should compute the adjustment in cents', () => {
    fixture.componentRef.setInput('account', { ...mockAccount, currentBalance: 4820.15 });
    fixture.detectChanges();

    component.form.controls.targetBalance.setValue(4832.55);

    expect(component.difference()).toBe(12.4);
  });

  it('should show a version conflict inline, stay on the step and ask the host to reload', () => {
    fixture.detectChanges();
    mockAccountApiService.reconcile.mockReturnValue(
      throwError(() => ({ error: { detail: 'Account was changed by someone else' } })),
    );
    const reload = vi.fn();
    component.reloadRequested.subscribe(reload);
    component.form.controls.targetBalance.setValue(150);

    component.submit();
    fixture.detectChanges();

    expect(
      fixture.nativeElement.querySelector('[data-testid="reconcile-error"]').textContent,
    ).toContain('changed by someone else');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('should keep what was typed when the same account is refreshed, and reset for another account', () => {
    fixture.detectChanges();
    component.form.controls.targetBalance.setValue(1200);

    fixture.componentRef.setInput('account', { ...mockAccount, version: 2 });
    fixture.detectChanges();
    expect(component.form.value.targetBalance).toBe(1200);

    fixture.componentRef.setInput('account', { ...mockAccount, id: 2 });
    fixture.detectChanges();
    expect(component.form.value.targetBalance).toBeNull();
  });

  describe('init and the first render', () => {
    it('should not reset again on the first render (typing survives it)', () => {
      component.ngOnInit();
      component.form.controls.targetBalance.setValue(150);

      fixture.detectChanges();

      expect(component.form.controls.targetBalance.value).toBe(150);
    });

    it('should start empty at init', () => {
      component.ngOnInit();

      expect(component.form.controls.targetBalance.value).toBeNull();
      expect(component.errorMessage()).toBeNull();
    });

    it('should still reset when another account is shown', () => {
      fixture.detectChanges();
      component.form.controls.targetBalance.setValue(150);

      fixture.componentRef.setInput('account', { ...mockAccount, id: 2 });
      fixture.detectChanges();

      expect(component.form.controls.targetBalance.value).toBeNull();
    });
  });
});
