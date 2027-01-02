import { Mock, Mocked, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { TransactionBulkFormComponent } from './transaction-bulk-form.component';
import { ToastService } from '@core/services/toast.service';
import { CategoryApiService } from '@features/categories/services/category-api.service';
import { MerchantApiService } from '@features/merchants/services/merchant-api.service';
import { Category, CategoryGroup, CategoryType } from '@models/category.model';
import { Merchant } from '@models/merchant.model';
import { Transaction } from '@models/transaction.model';

describe('TransactionBulkFormComponent', () => {
  let component: TransactionBulkFormComponent;
  let fixture: ComponentFixture<TransactionBulkFormComponent>;
  let mockCategoryApi: Mocked<Pick<CategoryApiService, 'getGroupedCategories'>>;
  let toast: { error: Mock };
  let mockMerchantApi: Mocked<Pick<MerchantApiService, 'getMerchants'>>;

  const category = (id: number, name: string): Category =>
    ({
      id,
      userId: 1,
      name,
      type: CategoryType.EXPENSE,
      parent: null,
      icon: '',
      color: '',
    }) as Category;

  const rent = category(1, 'Rent');
  const mockGroups: CategoryGroup[] = [{ parent: rent, items: [rent] }];

  const costco: Merchant = {
    id: 1,
    userId: 1,
    name: 'Costco',
    city: null,
    state: null,
    postalCode: null,
    country: null,
  };
  const samsClub: Merchant = {
    id: 2,
    userId: 1,
    name: "Sam's Club",
    city: null,
    state: null,
    postalCode: null,
    country: null,
  };
  const mockMerchants: Merchant[] = [costco, samsClub];

  const mockTransactions: Transaction[] = [{ id: 1 } as Transaction];

  beforeEach(async () => {
    mockCategoryApi = { getGroupedCategories: vi.fn().mockReturnValue(of(mockGroups)) };
    toast = { error: vi.fn() };
    mockMerchantApi = {
      getMerchants: vi.fn().mockReturnValue(
        of({
          content: mockMerchants,
          page: { totalElements: mockMerchants.length, totalPages: 1, number: 0, size: 20 },
        }),
      ),
    };

    await TestBed.configureTestingModule({
      imports: [TransactionBulkFormComponent],
      providers: [
        { provide: CategoryApiService, useValue: mockCategoryApi },
        { provide: MerchantApiService, useValue: mockMerchantApi },
        { provide: ToastService, useValue: toast },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TransactionBulkFormComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('transactions', mockTransactions);
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('category loading (constructor-time, not gated behind dialog visibility)', () => {
    it('should load and reshape grouped categories into PrimeNG-default-compatible SelectItemGroups', () => {
      expect(mockCategoryApi.getGroupedCategories).toHaveBeenCalled();
      expect(component.categoryGroups()).toEqual([
        { label: 'Rent', items: [{ label: 'Rent', value: rent }] },
      ]);
    });
  });

  describe('merchant search (PF-320: server-side, triggered by the autocomplete, not preloaded)', () => {
    it('should not call getMerchants until a search is triggered', () => {
      expect(mockMerchantApi.getMerchants).not.toHaveBeenCalled();
    });

    it('should search by the typed query and reshape results into PrimeNG-default-compatible options', () => {
      component.filterMerchants({ query: 'cos' });

      expect(mockMerchantApi.getMerchants).toHaveBeenCalledWith('cos', { page: 0, size: 20 });
      expect(component.merchantOptions()).toEqual([
        { label: 'Costco', value: costco },
        { label: "Sam's Club", value: samsClub },
      ]);
    });

    it('should keep searching after a search fails (PF-1186)', () => {
      mockMerchantApi.getMerchants.mockReturnValueOnce(throwError(() => new Error('offline')));

      component.filterMerchants({ query: 'cos' });

      expect(toast.error).toHaveBeenCalledExactlyOnceWith('Failed to search merchants');
      expect(component.merchantOptions()).toEqual([]);

      component.filterMerchants({ query: 'costco' });

      expect(component.merchantOptions()).toHaveLength(2);
      expect(toast.error).toHaveBeenCalledTimes(1);
    });
  });

  describe("keeping the user's choices", () => {
    it('should keep a chosen category, merchant and description when the selection changes', () => {
      component.form.patchValue({
        updateCategory: true,
        category: rent,
        updateMerchant: true,
        merchant: costco,
        updateDescription: true,
        description: 'Monthly',
      });

      fixture.componentRef.setInput('transactions', [{ id: 1 }, { id: 2 }] as Transaction[]);
      fixture.detectChanges();

      expect(component.form.getRawValue()).toEqual({
        updateCategory: true,
        category: rent,
        updateMerchant: true,
        merchant: costco,
        updateDescription: true,
        description: 'Monthly',
      });
      expect(component.transactionCount()).toBe(2);
    });
  });

  describe('large batch warning', () => {
    it('should state the size of the batch and not claim it is queued for background work', () => {
      fixture.componentRef.setInput(
        'transactions',
        Array.from({ length: 51 }, (_, i) => ({ id: i }) as Transaction),
      );
      fixture.detectChanges();

      const text: string = fixture.nativeElement.textContent;
      expect(text).toContain('Large batch');
      expect(text).toContain('51 transactions');
      expect(text).not.toContain('background');
      expect(text).not.toContain('queued');
    });
  });

  describe('transactionCount / isLargeUpdate', () => {
    it('should count the current transaction batch', () => {
      fixture.componentRef.setInput('transactions', [
        { id: 1 } as Transaction,
        { id: 2 } as Transaction,
      ]);

      expect(component.transactionCount()).toBe(2);
    });

    it('should not be a large update at exactly 50', () => {
      fixture.componentRef.setInput(
        'transactions',
        Array.from({ length: 50 }, (_, i) => ({ id: i }) as Transaction),
      );

      expect(component.isLargeUpdate()).toBe(false);
    });

    it('should be a large update just above 50', () => {
      fixture.componentRef.setInput(
        'transactions',
        Array.from({ length: 51 }, (_, i) => ({ id: i }) as Transaction),
      );

      expect(component.isLargeUpdate()).toBe(true);
    });
  });

  describe('isValid', () => {
    it('should be falsy when no field is toggled on', () => {
      expect(component.isValid()).toBeFalsy();
    });

    it('should be false when category is toggled on but nothing is selected', () => {
      component.form.controls.updateCategory.setValue(true);

      expect(component.isValid()).toBe(false);
    });

    it('should be true when category is toggled on and selected', () => {
      component.form.controls.updateCategory.setValue(true);
      component.form.controls.category.setValue(rent);

      expect(component.isValid()).toBe(true);
    });

    it('should be false when the merchant override is toggled on but nothing is selected', () => {
      component.form.controls.updateMerchant.setValue(true);

      expect(component.isValid()).toBe(false);
    });

    it('should be true when the merchant override is toggled on and a merchant is selected', () => {
      component.form.controls.updateMerchant.setValue(true);
      component.form.controls.merchant.setValue(costco);

      expect(component.isValid()).toBe(true);
    });

    it('should be false when the description override is toggled on but blank', () => {
      component.form.controls.updateDescription.setValue(true);
      component.form.controls.description.setValue('   ');

      expect(component.isValid()).toBe(false);
    });

    it('should be true when the description override is toggled on and non-blank', () => {
      component.form.controls.updateDescription.setValue(true);
      component.form.controls.description.setValue('Business trip');

      expect(component.isValid()).toBe(true);
    });

    it('should require every toggled-on field to be filled, not just one of them', () => {
      component.form.controls.updateCategory.setValue(true);
      component.form.controls.category.setValue(rent);
      component.form.controls.updateMerchant.setValue(true);

      expect(component.isValid()).toBe(false);
    });

    it('should be true when every toggled-on field across all three is filled', () => {
      component.form.controls.updateCategory.setValue(true);
      component.form.controls.category.setValue(rent);
      component.form.controls.updateMerchant.setValue(true);
      component.form.controls.merchant.setValue(costco);
      component.form.controls.updateDescription.setValue(true);
      component.form.controls.description.setValue('Business trip');

      expect(component.isValid()).toBe(true);
    });
  });

  describe('onSave', () => {
    it('should not emit when the form is invalid', () => {
      const saveSpy = vi.fn();
      component.apply.subscribe(saveSpy);

      component.onSave();

      expect(saveSpy).not.toHaveBeenCalled();
    });

    it('should emit only the toggled-on fields', () => {
      const saveSpy = vi.fn();
      component.apply.subscribe(saveSpy);
      component.form.controls.updateCategory.setValue(true);
      component.form.controls.category.setValue(rent);

      component.onSave();

      expect(saveSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          updateCategory: true,
          category: rent,
          updateMerchant: false,
          updateDescription: false,
        }),
      );
    });

    it('should emit the real, selected Merchant object -- no more unsafe cast around a typed name', () => {
      const saveSpy = vi.fn();
      component.apply.subscribe(saveSpy);
      component.form.controls.updateMerchant.setValue(true);
      component.form.controls.merchant.setValue(costco);

      component.onSave();

      expect(saveSpy).toHaveBeenCalledWith(
        expect.objectContaining({ updateMerchant: true, merchant: costco }),
      );
    });

    it('should trim the emitted description override', () => {
      component.form.controls.updateDescription.setValue(true);
      component.form.controls.description.setValue('  Business trip  ');
      const saveSpy = vi.fn();
      component.apply.subscribe(saveSpy);

      component.onSave();

      expect(saveSpy).toHaveBeenCalledWith(
        expect.objectContaining({ description: 'Business trip' }),
      );
    });

    it("bug-adjacent characterization: a field's value is emitted even if its own toggle is off, as long as the form overall is valid", () => {
      component.form.controls.updateCategory.setValue(true);
      component.form.controls.category.setValue(rent);
      component.form.controls.updateMerchant.setValue(true);
      component.form.controls.merchant.setValue(costco);
      component.form.controls.updateMerchant.setValue(false);
      const saveSpy = vi.fn();
      component.apply.subscribe(saveSpy);

      component.onSave();

      expect(saveSpy).toHaveBeenCalledWith(
        expect.objectContaining({ updateMerchant: false, merchant: costco }),
      );
    });
  });

  describe('rendering', () => {
    it('should render the description field disabled until its switch is on (PF-955)', () => {
      const descriptionInput = fixture.nativeElement.querySelector(
        'input[formcontrolname="description"]',
      );

      expect(descriptionInput.disabled).toBe(true);
    });

    const findMerchantAutoComplete = (): HTMLElement =>
      fixture.nativeElement.querySelector('p-autocomplete');
    const findMerchantInput = (): HTMLInputElement =>
      findMerchantAutoComplete().querySelector('input')!;

    it('should correctly disable the merchant picker until its own toggle is switched on', () => {
      expect(findMerchantInput().readOnly).toBe(true);
      expect(findMerchantAutoComplete().classList).toContain('pointer-events-none');
    });

    it('should enable the merchant picker once its toggle is switched on', () => {
      component.form.controls.updateMerchant.setValue(true);
      fixture.detectChanges();

      expect(findMerchantInput().readOnly).toBe(false);
      expect(findMerchantAutoComplete().classList).not.toContain('pointer-events-none');
    });

    it('should show the combined validation error only once a toggle is on and the form is still invalid', () => {
      expect(fixture.nativeElement.textContent).not.toContain(
        'Fill in every field you switched on',
      );

      component.form.controls.updateDescription.setValue(true);
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('Fill in every field you switched on');

      component.form.controls.description.setValue('Business trip');
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).not.toContain(
        'Fill in every field you switched on',
      );
    });

    it('should say how many transactions the fields will change', () => {
      expect(fixture.nativeElement.textContent).toContain('1 selected transactions');
    });
  });

  describe('accessibility (PF-805)', () => {
    it.each([
      ['bulk-edit-merchant', 'Reassign Merchant'],
      ['bulk-edit-description', 'Override Memo'],
    ])('label "%s" resolves to its control via for/id (%s)', (id) => {
      const label: HTMLLabelElement | null = fixture.nativeElement.querySelector(
        `label[for="${id}"]`,
      );
      expect(label).not.toBeNull();
      expect(label!.control).not.toBeNull();
      expect(label!.control!.id).toBe(id);
    });

    it(
      'p-select renders as a role="combobox" span (not a native labelable element) -- ' +
        'aria-labelledby, not for/id, is the correct mechanism, and must win over the ' +
        'placeholder-derived aria-label PrimeNG sets automatically',
      () => {
        const combo: HTMLElement | null = fixture.nativeElement.querySelector('[role="combobox"]');
        expect(combo).not.toBeNull();
        expect(combo!.getAttribute('aria-labelledby')).toBe('bulk-edit-category-label');
        const label = fixture.nativeElement.querySelector('#bulk-edit-category-label');
        expect(label).not.toBeNull();
        expect(label!.textContent!.trim()).toBe('Category');
      },
    );
  });

  describe('keep as is, valid and submit', () => {
    it('should describe a field that is the same across the selection', () => {
      fixture.componentRef.setInput('transactions', [
        { id: 1, category: { id: 5, name: 'Groceries' } },
        { id: 2, category: { id: 5, name: 'Groceries' } },
      ]);
      fixture.detectChanges();

      expect(component.categorySummary()).toBe('Keep as is (Groceries)');
    });

    it('should say how many different values a field has across the selection', () => {
      fixture.componentRef.setInput('transactions', [
        { id: 1, category: { id: 5, name: 'Groceries' } },
        { id: 2, category: null },
        { id: 3, category: { id: 6, name: 'Dining' } },
      ]);
      fixture.detectChanges();

      expect(component.categorySummary()).toBe('Keep as is, 3 different');
    });

    it('should not be valid, and emit nothing, until at least one field is changed', () => {
      fixture.componentRef.setInput('transactions', [{ id: 1 }, { id: 2 }]);
      fixture.detectChanges();
      const applied = vi.fn();
      component.apply.subscribe(applied);

      component.submit();

      expect(component.valid()).toBe(false);
      expect(applied).not.toHaveBeenCalled();
    });

    it('should send only the fields the user changed', () => {
      fixture.componentRef.setInput('transactions', [{ id: 1 }, { id: 2 }]);
      fixture.detectChanges();
      const applied = vi.fn();
      component.apply.subscribe(applied);

      component.setCategory({ id: 9, name: 'Fuel' } as never);
      component.submit();

      expect(applied).toHaveBeenCalledWith(
        expect.objectContaining({
          updateCategory: true,
          updateMerchant: false,
          updateDescription: false,
        }),
      );
    });
  });

  describe('PF-955: Apply without a field switched on', () => {
    it('should say what to do instead of failing silently', () => {
      fixture.detectChanges();
      const applied = vi.fn();
      component.apply.subscribe(applied);

      component.submit();
      fixture.detectChanges();

      expect(applied).not.toHaveBeenCalled();
      const hint = fixture.nativeElement.querySelector('[data-testid="apply-hint"]');
      expect(hint.textContent).toContain('Switch on');
    });

    it('should really disable the description field until its switch is on', () => {
      fixture.detectChanges();
      const input = fixture.nativeElement.querySelector(
        '#bulk-edit-description',
      ) as HTMLInputElement;
      expect(input.disabled).toBe(true);

      component.form.patchValue({ updateDescription: true });
      fixture.detectChanges();

      expect(input.disabled).toBe(false);
    });

    it('should keep a switched-off merchant field out of the tab order', () => {
      fixture.detectChanges();

      const input = fixture.nativeElement.querySelector('#bulk-edit-merchant') as HTMLElement;

      expect(input.getAttribute('tabindex')).toBe('-1');
    });

    it('should give the change checkboxes and fields a 44px phone target', () => {
      fixture.detectChanges();

      const labels = fixture.nativeElement.querySelectorAll('[data-testid="change-toggle"]');

      expect(labels.length).toBe(3);
      for (const label of Array.from(labels) as HTMLElement[]) {
        expect(label.className).toContain('max-lg:size-11');
      }
      expect(fixture.nativeElement.querySelector('#bulk-edit-description').className).toContain(
        'max-lg:min-h-11',
      );
    });
  });

  it('should say once that the categories could not be loaded', () => {
    mockCategoryApi.getGroupedCategories.mockReturnValue(throwError(() => new Error('offline')));

    TestBed.createComponent(TransactionBulkFormComponent);

    expect(toast.error).toHaveBeenCalledExactlyOnceWith('Failed to load categories.');
  });
});
