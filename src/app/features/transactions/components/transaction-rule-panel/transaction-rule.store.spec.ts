import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { MerchantApiService } from '@core/services/merchant-api.service';
import { ToastService } from '@core/services/toast.service';
import { CategoryApiService } from '@features/categories/services/category-api.service';
import { CategoryRuleApiService } from '@features/rules/category-rules/services/category-rule-api.service';
import { MerchantRuleApiService } from '@features/rules/merchant-rules/merchant-rule-api.service';
import { RuleApplicationApiService } from '@features/rules/services/rule-application-api.service';
import { Merchant } from '@models/merchant.model';
import { Transaction } from '@models/transaction.model';
import { NEW_MERCHANT_ID } from '@shared/utils/merchant-options';
import { TransactionRuleForm, TransactionRuleStore } from './transaction-rule.store';

describe('TransactionRuleStore', () => {
  const categoryRule = { keywords: ['SHOP'], matchType: 'OR', categoryId: 9, priority: 0 } as never;
  const row = { id: 4, description: 'SHOP 1' } as Transaction;
  const applied = {
    ruleId: 7,
    categoryId: 9,
    changes: [{ transactionId: 4, previousCategoryId: null }],
  };

  const categoryApi = { getGroupedCategories: vi.fn() };
  const merchantApi = { getMerchants: vi.fn() };
  const ruleApi = { createRule: vi.fn(), createAndApply: vi.fn() };
  const merchantRuleApi = { createRule: vi.fn(), createAndApply: vi.fn(), previewMatches: vi.fn() };
  const ruleApplicationApi = { createBothAndApply: vi.fn(), undo: vi.fn() };
  const toast = { success: vi.fn(), error: vi.fn() };
  const close = vi.fn();
  const rulesChanged = vi.fn();
  const rowsChanged = vi.fn();
  const confirmDiscard = vi.fn();
  const markAsPristine = vi.fn();

  let samePanel: boolean;
  let typed: string;
  let errorMessage: ReturnType<typeof signal<string | null>>;
  let store: TransactionRuleStore;

  beforeEach(() => {
    vi.resetAllMocks();
    categoryApi.getGroupedCategories.mockReturnValue(of([]));
    merchantApi.getMerchants.mockReturnValue(of({ content: [{ id: 12, name: 'Shop' }] }));
    confirmDiscard.mockImplementation((proceed: () => void): void => proceed());
    samePanel = true;
    typed = 'TYPED';
    errorMessage = signal<string | null>(null);
    TestBed.configureTestingModule({
      providers: [
        { provide: CategoryApiService, useValue: categoryApi },
        { provide: MerchantApiService, useValue: merchantApi },
        { provide: CategoryRuleApiService, useValue: ruleApi },
        { provide: MerchantRuleApiService, useValue: merchantRuleApi },
        { provide: RuleApplicationApiService, useValue: ruleApplicationApi },
        { provide: ToastService, useValue: toast },
      ],
    });
    const form = {
      form: { markAsPristine, controls: { keywordsInput: { value: '' } } },
      errorMessage,
      focusKeywords: vi.fn(),
    };
    store = TestBed.runInInjectionContext(
      () =>
        new TransactionRuleStore({
          panel: { confirmDiscard, watchSession: () => (): boolean => samePanel },
          form: () => {
            form.form.controls.keywordsInput.value = typed;
            return form as unknown as TransactionRuleForm;
          },
          close,
          rulesChanged,
          rowsChanged,
        }),
    );
  });

  it('starts each rule fresh, as a category rule, and loads the categories once', () => {
    store.begin('SHOP', [row]);
    store.changeKind('both');
    store.selectMatches([4]);
    store.bothMerchant.set({ id: 12, name: 'Shop' } as Merchant);
    const firstKey = store.start()!.key;

    store.begin('OTHER', []);

    expect(store.kind()).toBe('category');
    expect(store.applyIds()).toEqual([]);
    expect(store.bothMerchant()).toBeNull();
    expect(store.start()).toMatchObject({ keyword: 'OTHER', context: [] });
    expect(store.start()!.key).not.toBe(firstKey);
    expect(categoryApi.getGroupedCategories).toHaveBeenCalledTimes(1);
  });

  it('keeps the typed keyword and the selected rows when the kind changes', () => {
    store.begin('SHOP', [row]);

    store.changeKind('merchant');

    expect(store.kind()).toBe('merchant');
    expect(store.start()).toMatchObject({ keyword: 'TYPED', context: [row] });
  });

  it('leaves everything alone when the owner keeps editing', () => {
    store.begin('SHOP', [row]);
    store.selectMatches([4]);
    confirmDiscard.mockImplementation(() => undefined);

    store.changeKind('merchant');

    expect(store.kind()).toBe('category');
    expect(store.applyIds()).toEqual([4]);
    expect(merchantApi.getMerchants).not.toHaveBeenCalled();
  });

  it('counts a transaction ticked in both lists once', () => {
    store.begin('SHOP', []);
    store.changeKind('both');
    store.selectMatches([1, 2, 3]);
    store.selectMerchantMatches([2, 3, 4]);

    expect(store.saveLabel()).toBe('Add rule and update 4 transactions');
  });

  it('tells the page that only the rules changed when nothing was ticked', () => {
    ruleApi.createRule.mockReturnValue(of(7));

    store.saveCategoryRule(categoryRule);

    expect(markAsPristine).toHaveBeenCalled();
    expect(close).toHaveBeenCalled();
    expect(rulesChanged).toHaveBeenCalled();
    expect(rowsChanged).not.toHaveBeenCalled();
  });

  it('offers Undo and has the page reload when rows changed', () => {
    ruleApi.createAndApply.mockReturnValue(of(applied));
    store.selectMatches([4]);

    store.saveCategoryRule(categoryRule);

    expect(store.undoMessage()).toBe('Rule added. 1 transaction updated.');
    expect(rowsChanged).toHaveBeenCalled();
    expect(rulesChanged).not.toHaveBeenCalled();
  });

  it('shows a failed save in the form, or as a message when the panel has moved on', () => {
    ruleApi.createRule.mockReturnValue(
      throwError(() => ({ error: { detail: 'Already exists.' } })),
    );

    store.saveCategoryRule(categoryRule);
    expect(errorMessage()).toBe('Already exists.');
    expect(toast.error).not.toHaveBeenCalled();

    samePanel = false;
    store.saveCategoryRule(categoryRule);
    expect(toast.error).toHaveBeenCalledWith('Already exists.');
  });

  it('does not close a panel that was opened while the save was running', () => {
    const response = new Subject<number>();
    ruleApi.createRule.mockReturnValue(response);
    store.saveCategoryRule(categoryRule);
    expect(store.saving()).toBe(true);

    samePanel = false;
    response.next(7);
    response.complete();

    expect(close).not.toHaveBeenCalled();
    expect(rulesChanged).toHaveBeenCalled();
    expect(store.saving()).toBe(false);
  });

  it('asks for a merchant before saving both kinds', () => {
    store.begin('SHOP', []);
    store.changeKind('both');

    store.saveCategoryRule(categoryRule);

    expect(store.bothMerchantError()).toBe('Choose a merchant.');
    expect(ruleApplicationApi.createBothAndApply).not.toHaveBeenCalled();
  });

  it('loads the merchants again after a rule created a new one', () => {
    ruleApplicationApi.createBothAndApply.mockReturnValue(
      of({ category: applied, merchant: { ruleId: 8, merchantId: 13, changes: [] } }),
    );
    store.begin('SHOP', []);
    store.changeKind('both');
    store.bothMerchant.set({ id: NEW_MERCHANT_ID, name: 'New Shop' } as Merchant);
    store.saveCategoryRule(categoryRule);

    store.begin('SHOP', []);
    store.changeKind('merchant');

    expect(merchantApi.getMerchants).toHaveBeenCalledTimes(2);
  });

  it('says how many rows an undo left alone', () => {
    ruleApi.createAndApply.mockReturnValue(of(applied));
    ruleApplicationApi.undo.mockReturnValue(of({ restoredCount: 2, skippedTransactionIds: [5] }));
    store.selectMatches([4]);
    store.saveCategoryRule(categoryRule);

    store.undo();

    expect(ruleApplicationApi.undo).toHaveBeenCalledWith({ category: applied });
    expect(toast.success).toHaveBeenCalledWith(
      'Rule undone. 2 transactions restored; 1 changed since and was left alone.',
    );
    expect(store.undoMessage()).toBeNull();
  });
});
