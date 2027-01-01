import { vi, Mocked } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { signal, Signal } from '@angular/core';
import { of, Subject, throwError } from 'rxjs';

import { MerchantFormDialogComponent } from './merchant-form-dialog.component';
import { MerchantApiService } from '../../services/merchant-api.service';
import { ToastService } from '@core/services/toast.service';
import { AuthService } from '@core/auth/auth.service';
import { Merchant } from '@models/merchant.model';
import { User } from '@models/auth.model';

describe('MerchantFormDialogComponent', () => {
  let component: MerchantFormDialogComponent;
  let fixture: ComponentFixture<MerchantFormDialogComponent>;
  let mockMerchantApi: Mocked<Pick<MerchantApiService, 'createMerchant' | 'updateMerchant'>>;
  let mockToast: Mocked<Pick<ToastService, 'success' | 'error'>>;
  let mockAuth: { user: Signal<User | null> };

  const mockMerchant: Merchant = {
    id: 7,
    userId: 1,
    name: 'Starbucks',
    city: 'Atlanta',
    state: 'GA',
    postalCode: '30301',
    country: 'USA',
  };
  const mockUser: User = { id: 1, username: 'jdoe', email: 'jdoe@test.com' };

  beforeEach(async () => {
    mockMerchantApi = {
      createMerchant: vi.fn().mockReturnValue(of(42)),
      updateMerchant: vi.fn().mockReturnValue(of(1)),
    };
    mockToast = { success: vi.fn(), error: vi.fn() };
    mockAuth = { user: signal<User | null>(mockUser) };

    await TestBed.configureTestingModule({
      imports: [MerchantFormDialogComponent, NoopAnimationsModule],
      providers: [
        { provide: MerchantApiService, useValue: mockMerchantApi },
        { provide: ToastService, useValue: mockToast },
        { provide: AuthService, useValue: mockAuth },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(MerchantFormDialogComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('merchant', mockMerchant);
    fixture.componentRef.setInput('visible', false);
  });

  it('should create', () => {
    fixture.detectChanges();

    expect(component).toBeTruthy();
  });

  describe('edit mode', () => {
    it('should pre-fill the form with the merchant when the dialog opens', () => {
      component.visible.set(true);
      fixture.detectChanges();

      expect(component.form.getRawValue()).toEqual({
        name: 'Starbucks',
        city: 'Atlanta',
        state: 'GA',
        postalCode: '30301',
        country: 'USA',
      });
      expect(component.isCreateMode()).toBe(false);
      expect(component.dialogHeader()).toBe('Edit merchant');
    });

    it('should call updateMerchant with the full field set and the merchant id on submit', () => {
      component.visible.set(true);
      fixture.detectChanges();
      component.form.controls.name.setValue('Starbucks Coffee');

      component.onSubmit();

      expect(mockMerchantApi.updateMerchant).toHaveBeenCalledWith({
        id: 7,
        userId: 1,
        name: 'Starbucks Coffee',
        city: 'Atlanta',
        state: 'GA',
        postalCode: '30301',
        country: 'USA',
      });
    });

    it('should toast "Merchant updated" on success', () => {
      component.visible.set(true);
      fixture.detectChanges();

      component.onSubmit();

      expect(mockToast.success).toHaveBeenCalledWith('Merchant updated');
    });

    it("should emit the target merchant id, not updateMerchant's rows-affected return value", () => {
      component.visible.set(true);
      fixture.detectChanges();
      const saveSpy = vi.fn();
      component.save.subscribe(saveSpy);

      component.onSubmit();

      expect(saveSpy).toHaveBeenCalledWith(expect.objectContaining({ id: 7, name: 'Starbucks' }));
    });

    it('should ignore initialName when editing an existing merchant', () => {
      fixture.componentRef.setInput('initialName', 'Some Other Name');

      component.visible.set(true);
      fixture.detectChanges();

      expect(component.form.controls.name.value).toBe('Starbucks');
    });
  });

  describe('create mode (merchant input is null)', () => {
    beforeEach(() => {
      fixture.componentRef.setInput('merchant', null);
    });

    it('should leave the form blank when the dialog opens', () => {
      component.visible.set(true);
      fixture.detectChanges();

      expect(component.form.getRawValue()).toEqual({
        name: '',
        city: '',
        state: '',
        postalCode: '',
        country: '',
      });
      expect(component.isCreateMode()).toBe(true);
      expect(component.dialogHeader()).toBe('Add merchant');
    });

    it('should call createMerchant with only the populated fields on submit', () => {
      component.visible.set(true);
      fixture.detectChanges();
      component.form.controls.name.setValue("Trader Joe's");

      component.onSubmit();

      expect(mockMerchantApi.createMerchant).toHaveBeenCalledWith({
        userId: 1,
        name: "Trader Joe's",
        city: undefined,
        state: undefined,
        postalCode: undefined,
        country: undefined,
      });
    });

    it('should toast "Merchant created" on success', () => {
      component.visible.set(true);
      fixture.detectChanges();
      component.form.controls.name.setValue("Trader Joe's");

      component.onSubmit();

      expect(mockToast.success).toHaveBeenCalledWith('Merchant created');
    });

    it('should include a populated optional field, trimmed', () => {
      component.visible.set(true);
      fixture.detectChanges();
      component.form.controls.name.setValue("Trader Joe's");
      component.form.controls.city.setValue('  Atlanta  ');

      component.onSubmit();

      expect(mockMerchantApi.createMerchant).toHaveBeenCalledWith(
        expect.objectContaining({ city: 'Atlanta' }),
      );
    });

    it("should emit the id returned by createMerchant, not the target's (there is none)", () => {
      component.visible.set(true);
      fixture.detectChanges();
      component.form.controls.name.setValue("Trader Joe's");
      const saveSpy = vi.fn();
      component.save.subscribe(saveSpy);

      component.onSubmit();

      expect(saveSpy).toHaveBeenCalledWith(
        expect.objectContaining({ id: 42, userId: 1, name: "Trader Joe's" }),
      );
    });

    it('should pre-fill the name field from initialName when the dialog opens', () => {
      fixture.componentRef.setInput('initialName', 'Costco');

      component.visible.set(true);
      fixture.detectChanges();

      expect(component.form.controls.name.value).toBe('Costco');
    });

    it('should leave the name field blank when initialName is not provided', () => {
      component.visible.set(true);
      fixture.detectChanges();

      expect(component.form.controls.name.value).toBe('');
    });
  });

  it('should mark the form invalid when name is blank', () => {
    component.visible.set(true);
    fixture.detectChanges();

    component.form.controls.name.setValue('');

    expect(component.form.invalid).toBe(true);
  });

  it('should emit the saved merchant and close the dialog once the save succeeds', () => {
    component.visible.set(true);
    fixture.detectChanges();
    const saveSpy = vi.fn();
    component.save.subscribe(saveSpy);

    component.onSubmit();

    expect(saveSpy).toHaveBeenCalledWith({
      id: 7,
      userId: 1,
      name: 'Starbucks',
      city: 'Atlanta',
      state: 'GA',
      postalCode: '30301',
      country: 'USA',
    });
    expect(component.visible()).toBe(false);
  });

  it('should show an error message and keep the dialog open when the save fails', () => {
    mockMerchantApi.updateMerchant.mockReturnValue(
      throwError(() => ({ error: { detail: 'Merchant not found.' } })),
    );
    component.visible.set(true);
    fixture.detectChanges();

    component.onSubmit();

    expect(component.errorMessage()).toBe('Merchant not found.');
    expect(component.visible()).toBe(true);
  });

  it("should show the server's reason as a message when the dialog is gone", () => {
    const pending = new Subject<number>();
    mockMerchantApi.updateMerchant.mockReturnValue(pending);
    component.visible.set(true);
    fixture.detectChanges();
    component.onSubmit();

    fixture.destroy();
    pending.error({ error: { detail: 'Refused' } });

    expect(mockToast.error).toHaveBeenCalledExactlyOnceWith('Refused');
  });

  it('should not call the API when the form is invalid', () => {
    component.visible.set(true);
    fixture.detectChanges();
    component.form.controls.name.setValue('');

    component.onSubmit();

    expect(mockMerchantApi.updateMerchant).not.toHaveBeenCalled();
    expect(mockMerchantApi.createMerchant).not.toHaveBeenCalled();
  });

  describe('a refused save', () => {
    it('should announce the name error, link it to the field and focus the field', () => {
      fixture.componentRef.setInput('merchant', null);
      component.visible.set(true);
      fixture.detectChanges();

      component.onSubmit();
      fixture.detectChanges();

      const input = document.getElementById('merchant-name') as HTMLInputElement;
      const error = document.getElementById('merchant-dialog-name-error') as HTMLElement;
      expect(mockMerchantApi.createMerchant).not.toHaveBeenCalled();
      expect(error.getAttribute('role')).toBe('alert');
      expect(input.getAttribute('aria-invalid')).toBe('true');
      expect(input.getAttribute('aria-describedby')).toBe('merchant-dialog-name-error');
      expect(document.activeElement).toBe(input);
      expect(error.querySelector('i')?.getAttribute('aria-hidden')).toBe('true');
    });

    it('should refuse a name of only spaces', () => {
      component.visible.set(true);
      fixture.detectChanges();
      component.form.controls.name.setValue('   ');

      component.onSubmit();
      fixture.detectChanges();

      expect(mockMerchantApi.updateMerchant).not.toHaveBeenCalled();
      expect(document.getElementById('merchant-dialog-name-error')?.textContent).toContain(
        'A name is required',
      );
    });

    it('should refuse a name over 255 characters and say so', () => {
      component.visible.set(true);
      fixture.detectChanges();
      component.form.controls.name.setValue('A'.repeat(256));

      component.onSubmit();
      fixture.detectChanges();

      expect(mockMerchantApi.updateMerchant).not.toHaveBeenCalled();
      expect(document.getElementById('merchant-dialog-name-error')?.textContent).toContain(
        'Name must be 255 characters or fewer',
      );
    });

    it('should switch the message as the name goes from too long to blank (PF-1000)', () => {
      component.visible.set(true);
      fixture.detectChanges();
      component.form.controls.name.setValue('A'.repeat(256));
      component.onSubmit();
      fixture.detectChanges();

      component.form.controls.name.setValue('  ');
      fixture.detectChanges();

      expect(document.getElementById('merchant-dialog-name-error')?.textContent).toContain(
        'A name is required',
      );
    });

    it('should announce a failed save through a region that was already on the page', () => {
      mockMerchantApi.updateMerchant.mockReturnValue(
        throwError(() => ({ error: { detail: 'Merchant not found.' } })),
      );
      component.visible.set(true);
      fixture.detectChanges();
      const status = document.querySelector('[data-testid="merchant-dialog-status"]');
      expect(status?.textContent?.trim()).toBe('');

      component.onSubmit();
      fixture.detectChanges();

      expect(document.querySelector('[data-testid="merchant-dialog-status"]')).toBe(status);
      expect(status?.textContent?.trim()).toBe('Merchant not found.');
    });
  });

  it('should count the name trimmed against the 255 limit', () => {
    component.form.controls.name.setValue('A'.repeat(255) + '  ');

    expect(component.form.controls.name.valid).toBe(true);
  });

  it('should save, trimmed, on Enter in a field', () => {
    component.visible.set(true);
    fixture.detectChanges();
    component.form.controls.name.setValue('  Whole Foods  ');
    const input = document.getElementById('merchant-city') as HTMLInputElement;

    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    expect(mockMerchantApi.updateMerchant).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Whole Foods' }),
    );
  });
});
