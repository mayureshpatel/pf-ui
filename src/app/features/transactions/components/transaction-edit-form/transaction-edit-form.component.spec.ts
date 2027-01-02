import { vi, Mock, Mocked } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { signal } from '@angular/core';
import { By } from '@angular/platform-browser';
import { AutoComplete } from 'primeng/autocomplete';
import { Observable, of, Subject, throwError } from 'rxjs';

import { TransactionEditFormComponent } from './transaction-edit-form.component';
import { CategoryApiService } from '@features/categories/services/category-api.service';
import { AccountApiService } from '@features/accounts/services/account-api.service';
import { MerchantApiService } from '@features/merchants/services/merchant-api.service';
import { TagApiService } from '@features/tags/services/tag-api.service';
import { ToastService } from '@core/services/toast.service';
import { AuthService } from '@core/auth/auth.service';
import { SKIP_TOAST_OPTIONS } from '@core/auth/error-toast';
import { Category } from '@models/category.model';
import { Merchant } from '@models/merchant.model';
import { User } from '@models/auth.model';
import { Account } from '@models/account.model';
import { TransactionType } from '@models/transaction.model';

describe('TransactionEditFormComponent', () => {
  let component: TransactionEditFormComponent;
  let fixture: ComponentFixture<TransactionEditFormComponent>;
  let mockMerchantApi: Mocked<
    Pick<MerchantApiService, 'getMerchants' | 'createMerchant' | 'updateMerchant'>
  >;

  let mockCategoryApi: { getCategories: Mock };
  let mockAccountApi: { getAccounts: Mock };
  let mockTagApi: { getTags: Mock };
  let mockToast: { success: Mock; error: Mock };

  beforeEach(async () => {
    mockCategoryApi = { getCategories: vi.fn().mockReturnValue(of([])) };
    mockAccountApi = { getAccounts: vi.fn().mockReturnValue(of([])) };
    mockMerchantApi = {
      getMerchants: vi
        .fn()
        .mockReturnValue(
          of({ content: [], page: { totalElements: 0, totalPages: 0, number: 0, size: 20 } }),
        ),
      createMerchant: vi.fn().mockReturnValue(of(1)),
      updateMerchant: vi.fn().mockReturnValue(of(1)),
    };
    mockTagApi = { getTags: vi.fn().mockReturnValue(of([])) };
    mockToast = { success: vi.fn(), error: vi.fn() };
    const mockUser: User = { id: 1, username: 'jdoe', email: 'jdoe@test.com' };
    const mockAuth = { user: signal<User | null>(mockUser) };

    await TestBed.configureTestingModule({
      imports: [TransactionEditFormComponent, NoopAnimationsModule],
      providers: [
        { provide: CategoryApiService, useValue: mockCategoryApi },
        { provide: AccountApiService, useValue: mockAccountApi },
        { provide: MerchantApiService, useValue: mockMerchantApi },
        { provide: TagApiService, useValue: mockTagApi },
        { provide: ToastService, useValue: mockToast },
        { provide: AuthService, useValue: mockAuth },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TransactionEditFormComponent);
    component = fixture.componentInstance;
  });

  it("should default a new transaction's date to the local calendar date, not a UTC-shifted one, for a positive-UTC-offset user (PF-199)", () => {
    const getFullYearSpy = vi.spyOn(Date.prototype, 'getFullYear').mockReturnValue(2026);
    const getMonthSpy = vi.spyOn(Date.prototype, 'getMonth').mockReturnValue(2);
    const getDateSpy = vi.spyOn(Date.prototype, 'getDate').mockReturnValue(15);

    try {
      fixture.detectChanges();

      component.onShow();

      expect(component.form.get('transactionDate')?.value).toBe('2026-03-15');
    } finally {
      getFullYearSpy.mockRestore();
      getMonthSpy.mockRestore();
      getDateSpy.mockRestore();
    }
  });

  it("should preload an edited transaction's date as its own plain YYYY-MM-DD portion (PF-213)", () => {
    fixture.componentRef.setInput('transaction', {
      id: 1,
      account: { id: 1, name: 'Checking' },
      category: null,
      amount: 42.5,
      date: '2026-03-15T00:00:00Z',
      description: 'Test',
      type: 'EXPENSE',
      merchant: null,
    });
    fixture.detectChanges();

    component.onShow();

    expect(component.form.get('transactionDate')?.value).toBe('2026-03-15');
  });

  it("PF-308: should preload the tags form control with the edited transaction's existing tags", () => {
    const tags = [{ id: 1, userId: 1, name: 'Travel', color: '#123456' }];
    fixture.componentRef.setInput('transaction', {
      id: 1,
      account: { id: 1, name: 'Checking' },
      category: null,
      amount: 42.5,
      date: '2026-03-15T00:00:00Z',
      description: 'Test',
      type: 'EXPENSE',
      merchant: null,
      tags,
    });
    fixture.detectChanges();

    component.onShow();

    expect(component.form.get('tags')?.value).toEqual(tags);
  });

  it('PF-308: should default the tags form control to empty for a new transaction', () => {
    fixture.detectChanges();
    component.onShow();

    expect(component.form.get('tags')?.value).toEqual([]);
  });

  it('PF-308: should emit the selected tag ids alongside the request on submit', () => {
    fixture.detectChanges();
    component.onShow();
    component.form.patchValue({
      accountId: 1,
      amount: 10,
      transactionDate: '2026-03-15',
      category: { id: 5 } as unknown as Category,
      tags: [
        { id: 1, userId: 1, name: 'Travel', color: null },
        { id: 2, userId: 1, name: 'Work', color: null },
      ],
    });
    const saveSpy = vi.fn();
    component.save.subscribe(saveSpy);

    component.onSubmit();

    expect(saveSpy).toHaveBeenCalledWith(expect.objectContaining({ tagIds: [1, 2] }));
  });

  it('PF-317: should emit merchantId and postDate as undefined (not throw, not a stale non-null assertion) when creating a transaction with no merchant selected', () => {
    fixture.detectChanges();
    component.onShow();
    component.form.patchValue({
      accountId: 1,
      amount: 10,
      transactionDate: '2026-03-15',
      category: { id: 5 } as unknown as Category,
    });
    const saveSpy = vi.fn();
    component.save.subscribe(saveSpy);

    component.onSubmit();

    expect(saveSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        request: expect.objectContaining({ merchantId: undefined, postDate: undefined }),
      }),
    );
  });

  it('PF-1038: should save a new transaction with neither a category nor a merchant', () => {
    fixture.detectChanges();
    component.onShow();
    component.form.patchValue({ accountId: 1, amount: 10, transactionDate: '2026-03-15' });
    const saveSpy = vi.fn();
    component.save.subscribe(saveSpy);

    component.onSubmit();

    expect(saveSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        request: expect.objectContaining({ categoryId: undefined, merchantId: undefined }),
      }),
    );
  });

  it('PF-317: should emit merchantId and postDate as undefined when updating a transaction with no merchant selected', () => {
    fixture.componentRef.setInput('transaction', {
      id: 1,
      account: { id: 1, name: 'Checking' },
      category: null,
      amount: 42.5,
      date: '2026-03-15T00:00:00Z',
      description: 'Test',
      type: 'EXPENSE',
      merchant: null,
    });
    fixture.detectChanges();
    component.onShow();
    component.form.patchValue({
      accountId: 1,
      amount: 10,
      transactionDate: '2026-03-15',
      category: { id: 5 } as unknown as Category,
    });
    const saveSpy = vi.fn();
    component.save.subscribe(saveSpy);

    component.onSubmit();

    expect(saveSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        request: expect.objectContaining({ merchantId: undefined, postDate: undefined }),
      }),
    );
  });

  describe('PF-935: a date changed in the date picker', () => {
    const pickedDate = (): string => new Date(2025, 11, 8, 23, 30) as unknown as string;

    it('should emit a plain yyyy-MM-dd date, not the Date itself, when creating a transaction', () => {
      fixture.detectChanges();
      component.onShow();
      component.form.patchValue({
        accountId: 1,
        amount: 10,
        transactionDate: pickedDate(),
        category: { id: 5 } as unknown as Category,
      });
      const saveSpy = vi.fn();
      component.save.subscribe(saveSpy);

      component.onSubmit();

      expect(saveSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          request: expect.objectContaining({ transactionDate: '2025-12-08' }),
        }),
      );
    });

    it('should emit a plain yyyy-MM-dd date, not the Date itself, when updating a transaction', () => {
      fixture.componentRef.setInput('transaction', {
        id: 1,
        account: { id: 1, name: 'Checking' },
        category: null,
        amount: 42.5,
        date: '2026-03-15T00:00:00Z',
        description: 'Test',
        type: 'EXPENSE',
        merchant: null,
      });
      fixture.detectChanges();
      component.onShow();
      component.form.patchValue({
        accountId: 1,
        amount: 10,
        transactionDate: pickedDate(),
        category: { id: 5 } as unknown as Category,
      });
      const saveSpy = vi.fn();
      component.save.subscribe(saveSpy);

      component.onSubmit();

      expect(saveSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          request: expect.objectContaining({ transactionDate: '2025-12-08' }),
        }),
      );
    });

    it('should leave a date that was never changed (already a plain string) as it is', () => {
      fixture.detectChanges();
      component.onShow();
      component.form.patchValue({
        accountId: 1,
        amount: 10,
        transactionDate: '2026-03-15',
        category: { id: 5 } as unknown as Category,
      });
      const saveSpy = vi.fn();
      component.save.subscribe(saveSpy);

      component.onSubmit();

      expect(saveSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          request: expect.objectContaining({ transactionDate: '2026-03-15' }),
        }),
      );
    });
  });

  describe('PF-847: inline "+ Create" merchant suggestion', () => {
    const costco: Merchant = {
      id: 1,
      userId: 1,
      name: 'Costco',
      city: null,
      state: null,
      postalCode: null,
      country: null,
    };

    function searchMerchants(query: string, results: Merchant[] = []): void {
      mockMerchantApi.getMerchants.mockReturnValue(
        of({
          content: results,
          page: { totalElements: results.length, totalPages: 1, number: 0, size: 20 },
        }),
      );
      component.filterMerchants({ originalEvent: new Event('input'), query });
    }

    it('should append a "+ Create" suggestion when no result exactly matches the typed query', () => {
      fixture.detectChanges();

      searchMerchants('Cost Co', [costco]);

      const suggestions = component.filteredMerchants();
      expect(suggestions).toHaveLength(2);
      expect(component.isCreateSuggestion(suggestions[1])).toBe(true);
      expect(suggestions[1].name).toBe('+ Create "Cost Co"');
    });

    it('should not append a "+ Create" suggestion when a result matches the query case-insensitively', () => {
      fixture.detectChanges();

      searchMerchants('costco', [costco]);

      expect(component.filteredMerchants()).toEqual([costco]);
    });

    it('should not append a "+ Create" suggestion for a blank query', () => {
      fixture.detectChanges();

      searchMerchants('   ', []);

      expect(component.filteredMerchants()).toEqual([]);
    });

    it('should leave a real merchant selection untouched', () => {
      fixture.detectChanges();

      component.onMerchantSelect(costco);

      expect(component.showCreateMerchantDialog()).toBe(false);
    });

    it('should clear the merchant control and open the create dialog, seeded with the typed query, when the "+ Create" option is selected', () => {
      fixture.detectChanges();
      component.form.controls.merchant.setValue(costco);
      searchMerchants('Trader Joes', []);
      const suggestions = component.filteredMerchants();
      const createSuggestion = suggestions[suggestions.length - 1];

      component.onMerchantSelect(createSuggestion);

      expect(component.form.controls.merchant.value).toBeNull();
      expect(component.createMerchantSeedName()).toBe('Trader Joes');
      expect(component.showCreateMerchantDialog()).toBe(true);
    });

    it('should patch the merchant control with the merchant just created inline', () => {
      fixture.detectChanges();
      const newMerchant: Merchant = {
        id: 99,
        userId: 1,
        name: 'Trader Joes',
        city: null,
        state: null,
        postalCode: null,
        country: null,
      };

      component.onMerchantCreated(newMerchant);

      expect(component.form.controls.merchant.value).toEqual(newMerchant);
    });
  });

  describe('failed requests (PF-1186)', () => {
    const offline = () => throwError(() => new Error('offline'));
    const search = (query: string): void =>
      component.filterMerchants({ originalEvent: new Event('input'), query });

    it('should keep searching after a merchant search fails', () => {
      const found = { id: 1, name: 'Costco' } as Merchant;
      mockMerchantApi.getMerchants.mockReturnValueOnce(offline());

      search('cos');

      expect(mockToast.error).toHaveBeenCalledExactlyOnceWith('Failed to search merchants');
      expect(component.filteredMerchants()).toEqual([]);

      mockMerchantApi.getMerchants.mockReturnValue(
        of({
          content: [found],
          page: { totalElements: 1, totalPages: 1, number: 0, size: 20 },
        }),
      );
      search('costco');

      expect(component.filteredMerchants()).toEqual([found]);
      expect(mockToast.error).toHaveBeenCalledTimes(1);
    });

    it('should name every list that could not be loaded in one message and keep the others', () => {
      const account = { id: 1, name: 'Checking' } as Account;
      mockCategoryApi.getCategories.mockReturnValue(offline());
      mockTagApi.getTags.mockReturnValue(offline());
      mockAccountApi.getAccounts.mockReturnValue(of([account]));
      mockToast.error.mockClear();

      const form = TestBed.createComponent(TransactionEditFormComponent).componentInstance;

      expect(mockToast.error).toHaveBeenCalledExactlyOnceWith(
        'Failed to load categories and tags',
        undefined,
        { label: 'Retry', run: expect.any(Function) },
      );
      expect(form.accounts()).toEqual([account]);
      expect(form.loading()).toBe(false);
    });

    it('should load the lists again on Retry', () => {
      const tag = { id: 1, userId: 1, name: 'Trip', color: '#123456' };
      mockTagApi.getTags.mockReturnValueOnce(offline());
      const form = TestBed.createComponent(TransactionEditFormComponent).componentInstance;
      mockTagApi.getTags.mockReturnValue(of([tag]));

      mockToast.error.mock.calls[0][2].run();

      expect(form.tags()).toEqual([tag]);
      expect(mockToast.error).toHaveBeenCalledTimes(1);
    });

    it('should turn off the general message, so a failure is only shown once', () => {
      expect(mockCategoryApi.getCategories).toHaveBeenCalledWith(SKIP_TOAST_OPTIONS);
      expect(mockAccountApi.getAccounts).toHaveBeenCalledWith(SKIP_TOAST_OPTIONS);
      expect(mockTagApi.getTags).toHaveBeenCalledWith(SKIP_TOAST_OPTIONS);
    });
  });

  describe('PF-1005: focus after the inline create-merchant dialog closes', () => {
    async function openCreateDialogFromVanishingOption(): Promise<void> {
      fixture.detectChanges();
      mockMerchantApi.getMerchants.mockReturnValue(
        of({ content: [], page: { totalElements: 0, totalPages: 0, number: 0, size: 20 } }),
      );
      component.filterMerchants({ originalEvent: new Event('input'), query: 'Trader Joes' });
      const suggestions = component.filteredMerchants();
      const createOption = document.createElement('li');
      createOption.tabIndex = 0;
      document.body.appendChild(createOption);
      createOption.focus();

      component.onMerchantSelect(suggestions[suggestions.length - 1]);
      fixture.detectChanges();
      await fixture.whenStable();
      createOption.remove();
      fixture.detectChanges();
    }

    function dialogButton(label: string): HTMLButtonElement {
      const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('.p-dialog button'));
      const match = buttons.find((b) => b.textContent?.trim() === label);
      if (!match) throw new Error(`No dialog button labelled ${label}`);
      return match;
    }

    async function settle(): Promise<void> {
      fixture.detectChanges();
      await fixture.whenStable();
      await vi.waitFor(() => expect(document.querySelector('.p-dialog')).toBeNull());
      fixture.detectChanges();
    }

    it('should return focus to the Merchant field after Save', async () => {
      await openCreateDialogFromVanishingOption();

      dialogButton('Save').click();
      await settle();

      expect(component.form.controls.merchant.value?.name).toBe('Trader Joes');
      expect(document.activeElement?.id).toBe('merchant');
    });

    it('should return focus to the Merchant field after Cancel', async () => {
      await openCreateDialogFromVanishingOption();

      dialogButton('Cancel').click();
      await settle();

      expect(component.showCreateMerchantDialog()).toBe(false);
      expect(document.activeElement?.id).toBe('merchant');
    });

    it('should return focus to the Merchant field after Esc', async () => {
      await openCreateDialogFromVanishingOption();

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await settle();

      expect(component.showCreateMerchantDialog()).toBe(false);
      expect(document.activeElement?.id).toBe('merchant');
    });
  });

  describe('as a panel body', () => {
    const existing = {
      id: 1,
      account: { id: 1, name: 'Checking' },
      category: { id: 5, name: 'Groceries' },
      amount: 42.5,
      date: '2026-03-15T00:00:00Z',
      description: 'FIRST',
      type: 'EXPENSE',
      merchant: null,
      tags: [],
    };

    it('should reset the form when a different transaction is shown', () => {
      fixture.componentRef.setInput('transaction', existing);
      fixture.detectChanges();
      expect(component.form.getRawValue().description).toBe('FIRST');

      fixture.componentRef.setInput('transaction', { ...existing, id: 99, description: 'OTHER' });
      fixture.detectChanges();

      expect(component.form.getRawValue().description).toBe('OTHER');
    });

    it('should report validity and submit through submit()', () => {
      fixture.componentRef.setInput('transaction', existing);
      fixture.detectChanges();
      const saved = vi.fn();
      component.save.subscribe(saved);

      component.submit();

      expect(component.valid()).toBe(true);
      expect(saved).toHaveBeenCalledTimes(1);
    });

    it('should not be valid for an empty new transaction', () => {
      fixture.detectChanges();

      expect(component.valid()).toBe(false);
    });
  });

  describe('Create rule from this transaction', () => {
    const existing = {
      id: 1,
      account: { id: 1, name: 'Checking' },
      category: null,
      amount: 42.5,
      date: '2026-03-15T00:00:00Z',
      description: 'NETFLIX.COM',
      type: 'EXPENSE',
      merchant: null,
      tags: [],
    };
    const ruleButton = (): HTMLButtonElement | undefined =>
      Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Create rule from this transaction',
      );

    it('should offer the action for a saved transaction and emit it without saving', () => {
      fixture.componentRef.setInput('transaction', existing);
      fixture.detectChanges();
      const created = vi.fn();
      const saved = vi.fn();
      component.createRule.subscribe(created);
      component.save.subscribe(saved);

      ruleButton()!.click();

      expect(created).toHaveBeenCalledTimes(1);
      expect(saved).not.toHaveBeenCalled();
    });

    it('should not offer it for a new transaction, which has no description yet', () => {
      fixture.detectChanges();

      expect(ruleButton()).toBeUndefined();
    });
  });

  describe('category of an opened transaction (PF-1188)', () => {
    const food = { id: 5, name: 'Food' };
    const categories = [food, { id: 6, name: 'Coffee', parent: food }] as unknown as Category[];
    const inSubcategory = {
      id: 1,
      account: { id: 1, name: 'Checking' },
      category: { id: 6, name: 'Coffee', parent: { id: 5 } },
      amount: 42.5,
      date: '2026-03-15T00:00:00Z',
      description: 'FIRST',
      type: 'EXPENSE',
      merchant: null,
      tags: [],
    };
    const shown = (): string =>
      (fixture.nativeElement as HTMLElement)
        .querySelector('[aria-labelledby="category-label"]')!
        .textContent!.trim();

    const openWith = async (response: Observable<Category[]>): Promise<void> => {
      mockCategoryApi.getCategories.mockReturnValue(response);
      fixture = TestBed.createComponent(TransactionEditFormComponent);
      component = fixture.componentInstance;
      fixture.componentRef.setInput('transaction', inSubcategory);
      fixture.detectChanges();
      await fixture.whenStable();
    };

    it('should show a subcategory although the list sends its parent with only an id', async () => {
      await openWith(of(categories));

      expect(shown()).toBe('Coffee');
      expect(component.form.dirty).toBe(false);
    });

    it('should show it once the categories arrive late, and keep it when saved', async () => {
      const late = new Subject<Category[]>();
      await openWith(late);
      const saved = vi.fn();
      component.save.subscribe(saved);
      expect(shown()).toBe('Select a category...');

      late.next(categories);
      late.complete();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(shown()).toBe('Coffee');
      component.submit();
      expect(saved).toHaveBeenCalledWith(
        expect.objectContaining({ request: expect.objectContaining({ categoryId: 6 }) }),
      );
    });
  });

  describe('background refreshes while editing', () => {
    const existing = {
      id: 1,
      account: { id: 1, name: 'Checking' },
      category: { id: 5, name: 'Groceries' },
      amount: 42.5,
      date: '2026-03-15T00:00:00Z',
      description: 'FIRST',
      type: 'EXPENSE',
      merchant: null,
      tags: [],
    };

    it('should keep what the user typed when the same transaction is refreshed in the background', () => {
      fixture.componentRef.setInput('transaction', existing);
      fixture.detectChanges();
      component.form.patchValue({ description: 'TYPED' });

      fixture.componentRef.setInput('transaction', { ...existing });
      fixture.detectChanges();

      expect(component.form.getRawValue().description).toBe('TYPED');
    });
  });

  describe('validation messages', () => {
    const existing = {
      id: 1,
      account: { id: 1, name: 'Checking' },
      category: null,
      amount: 0,
      date: '2026-03-15T00:00:00Z',
      description: 'FIRST',
      type: 'EXPENSE',
      merchant: null,
      tags: [],
    };

    it('should say what is missing, in words, after saving an incomplete form', () => {
      fixture.componentRef.setInput('transaction', existing);
      fixture.detectChanges();
      const saved = vi.fn();
      component.save.subscribe(saved);

      component.submit();
      fixture.detectChanges();

      expect(saved).not.toHaveBeenCalled();
      expect(fixture.nativeElement.querySelector('#amount-error').textContent).toContain('amount');
    });

    it('should not show the message before the user has tried to save', () => {
      fixture.componentRef.setInput('transaction', existing);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('#amount-error')).toBeNull();
    });
  });

  describe('PF-891: accessible emerald text', () => {
    it('should colour the selected type label with the accessible emerald pair', () => {
      fixture.detectChanges();

      const labels = Array.from(
        fixture.nativeElement.querySelectorAll('span.text-xs.font-semibold'),
      ) as HTMLElement[];
      const selected = labels.filter((el) => el.classList.contains('text-primary-700'));

      expect(selected).toHaveLength(1);
      expect(selected[0].classList).toContain('dark:text-primary-400');
      expect(selected[0].classList).not.toContain('text-primary');
    });

    it('should colour the "+ Create" merchant row with the accessible emerald pair', () => {
      fixture.detectChanges();
      mockMerchantApi.getMerchants.mockReturnValue(
        of({ content: [], page: { totalElements: 0, totalPages: 1, number: 0, size: 20 } }),
      );
      component.filterMerchants({ originalEvent: new Event('input'), query: 'Brand New' });
      fixture.detectChanges();

      fixture.debugElement.query(By.directive(AutoComplete)).componentInstance.show();
      fixture.detectChanges();
      const row = Array.from(document.querySelectorAll('.pi-plus'))
        .map((icon) => icon.parentElement as HTMLElement)
        .find((el) => el.textContent?.includes('+ Create'));

      expect(row).toBeTruthy();
      expect(row!.classList).toContain('text-primary-700');
      expect(row!.classList).toContain('dark:text-primary-400');
      expect(row!.classList).not.toContain('text-primary');
    });
  });

  describe('PF-936: the type selector', () => {
    it('should offer Expense, Income and Refund, because a stored transfer needs a direction', () => {
      fixture.detectChanges();

      const buttons = Array.from(
        fixture.nativeElement.querySelectorAll('#type-options button'),
      ) as HTMLElement[];

      expect(buttons.map((b) => b.id)).toEqual([
        'type-option-EXPENSE',
        'type-option-INCOME',
        'type-option-REFUND',
      ]);
      expect(fixture.nativeElement.querySelector('#type-option-TRANSFER')).toBeNull();
    });
  });

  describe('hand-entered types (contribution, employer contribution, earnings)', () => {
    const manualAccount = { id: 7, name: 'Roth IRA', balanceMode: 'MANUAL' } as unknown as Account;
    const checking = { id: 8, name: 'Checking', balanceMode: 'DERIVED' } as unknown as Account;

    const optionIds = (): string[] =>
      (
        Array.from(fixture.nativeElement.querySelectorAll('#type-options button')) as HTMLElement[]
      ).map((b) => b.id);

    it('should offer Refund for a derived-balance account', () => {
      fixture.detectChanges();
      component.accounts.set([checking, manualAccount]);

      component.form.patchValue({ accountId: 8 });
      fixture.detectChanges();

      expect(optionIds()).toEqual([
        'type-option-EXPENSE',
        'type-option-INCOME',
        'type-option-REFUND',
      ]);
    });

    it('should fall back to Expense when a refund moves to a MANUAL account', () => {
      fixture.detectChanges();
      component.accounts.set([checking, manualAccount]);
      component.form.patchValue({ accountId: 8, type: TransactionType.REFUND });

      component.form.patchValue({ accountId: 7 });
      fixture.detectChanges();

      expect(component.form.value.type).toBe(TransactionType.EXPENSE);
      expect(optionIds()).not.toContain('type-option-REFUND');
    });

    it('should keep an existing refund a refund when its account is now MANUAL', () => {
      fixture.componentRef.setInput('transaction', {
        id: 5,
        date: '2026-10-19T00:00:00Z',
        amount: 50,
        description: 'Returned shoes',
        type: TransactionType.REFUND,
        category: null,
        merchant: null,
        account: { id: 7 },
        tags: [],
      });
      component.accounts.set([manualAccount]);
      fixture.detectChanges();
      component.onShow();
      fixture.detectChanges();

      expect(component.form.value.type).toBe(TransactionType.REFUND);
      expect(optionIds()).toContain('type-option-REFUND');
    });

    it('should add Contribution, Employer contribution and Earnings once a MANUAL account is selected', () => {
      fixture.detectChanges();
      component.accounts.set([checking, manualAccount]);

      component.form.patchValue({ accountId: 7 });
      fixture.detectChanges();

      expect(optionIds()).toEqual([
        'type-option-EXPENSE',
        'type-option-INCOME',
        'type-option-CONTRIBUTION',
        'type-option-EMPLOYER_CONTRIBUTION',
        'type-option-EARNINGS',
      ]);
      const labels = (
        Array.from(fixture.nativeElement.querySelectorAll('#type-options button')) as HTMLElement[]
      ).map((b) => b.textContent?.trim());
      expect(labels.slice(2)).toEqual(['Contribution', 'Employer contribution', 'Earnings']);
    });

    it('should show and select the type of an existing CONTRIBUTION row even when its account is not yet known', () => {
      fixture.componentRef.setInput('transaction', {
        id: 5,
        date: '2026-10-19T00:00:00Z',
        amount: 500,
        description: '401k',
        type: TransactionType.CONTRIBUTION,
        category: null,
        merchant: null,
        account: { id: 7 },
        tags: [],
      });
      fixture.detectChanges();

      const selected = fixture.nativeElement.querySelector(
        '#type-option-CONTRIBUTION',
      ) as HTMLElement | null;

      expect(selected).not.toBeNull();
      expect(selected?.className).toContain('border-primary');
      expect(component.form.value.type).toBe(TransactionType.CONTRIBUTION);
    });
  });

  describe('PF-955: R-06 form rules', () => {
    it('should move focus to the first invalid field after saving an incomplete form', () => {
      document.body.appendChild(fixture.nativeElement);
      fixture.detectChanges();

      component.submit();
      fixture.detectChanges();

      const focused = document.activeElement as HTMLElement;
      expect(fixture.nativeElement.contains(focused)).toBe(true);
      expect(focused.closest('#amount, p-inputnumber')).not.toBeNull();
      fixture.nativeElement.remove();
    });

    it('should announce every missing required field and link it to its input', () => {
      fixture.detectChanges();

      component.submit();
      fixture.detectChanges();

      const error = fixture.nativeElement.querySelector('#amount-error') as HTMLElement | null;
      expect(error).not.toBeNull();
      expect(error!.getAttribute('role')).toBe('alert');
      expect(error!.textContent).toContain('amount');
    });

    it('should refuse a blank Add form with no account chosen and say so', () => {
      fixture.detectChanges();

      component.submit();
      fixture.detectChanges();

      expect(component.form.controls.accountId.invalid).toBe(true);
      const error = fixture.nativeElement.querySelector('#account-error') as HTMLElement | null;
      expect(error).not.toBeNull();
      expect(error!.getAttribute('role')).toBe('alert');
    });

    it('should keep the type tiles on one scrolling row on a phone', () => {
      fixture.detectChanges();

      const group = fixture.nativeElement.querySelector('#type-options') as HTMLElement;
      const style = getComputedStyle(group);
      expect(style.flexWrap).toBe('nowrap');
      expect(style.overflowX).toBe('auto');
      const tile = group.querySelector('button') as HTMLElement;
      expect(getComputedStyle(tile).flexShrink).toBe('0');
    });

    it('should show which type is selected and keep the type tiles one tab stop', () => {
      fixture.detectChanges();

      const tiles = Array.from(
        fixture.nativeElement.querySelectorAll('#type-options button'),
      ) as HTMLElement[];

      expect(tiles.map((t) => t.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);
      expect(tiles.map((t) => t.getAttribute('tabindex'))).toEqual(['0', '-1', '-1']);
    });

    it('should tighten the type tiles on a phone so all three fit', () => {
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('#type-options').className).toContain(
        'max-lg:gap-2',
      );
    });

    it('should give inputs and pickers a 44px phone height', () => {
      fixture.detectChanges();

      const targets = Array.from(
        fixture.nativeElement.querySelectorAll(
          'p-inputnumber, p-datepicker, p-autocomplete, p-select, p-multiselect',
        ),
      ) as HTMLElement[];

      expect(targets.length).toBeGreaterThanOrEqual(5);
      for (const target of targets) {
        expect(target.outerHTML, target.tagName).toContain('max-lg:min-h-11');
      }
    });
  });
});
