import { SidePanelComponent } from '@shared/components/side-panel/side-panel.component';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { TransactionBulkFormComponent } from './components/transaction-bulk-form/transaction-bulk-form.component';
import { TransactionEditFormComponent } from './components/transaction-edit-form/transaction-edit-form.component';
import { TransactionReviewTabsComponent } from './components/transaction-review-tabs/transaction-review-tabs.component';
import { TransferMatchingDialogComponent } from './components/transfer-matching-dialog/transfer-matching-dialog.component';
import { CsvImportDialogComponent } from './components/csv-import-dialog/csv-import-dialog.component';
import { TransactionsComponent } from './transactions.component';
import { RuleApplicationApiService } from '@features/rules/services/rule-application-api.service';
import { TransactionApiService } from './services/transaction-api.service';
import { AccountApiService } from '@features/accounts/services/account-api.service';
import { CategoryApiService } from '@features/categories/services/category-api.service';
import { MerchantApiService } from '@core/services/merchant-api.service';
import { TagApiService } from '@features/tags/services/tag-api.service';
import { ReviewCountService } from '@core/services/review-count.service';
import { ToastService } from '@core/services/toast.service';
import { DashboardApiService } from '@features/dashboard/services/dashboard-api.service';
import { ActionType } from '@models/dashboard.model';
import { toLocalDateString } from '@shared/utils/transaction.utils';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { NEVER, BehaviorSubject, Observable, of, Subject, throwError } from 'rxjs';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { vi, Mock, Mocked } from 'vitest';
import {
  PageResponse,
  RuleCoverage,
  Transaction,
  TransactionCreateRequest,
  TransactionFilter,
  TransactionFormSaveEvent,
  TransactionUpdateRequest,
  TransactionType,
} from '@models/transaction.model';
import { BulkEditData } from './components/transaction-bulk-form/transaction-bulk-form.component';
import { Category, CategoryGroup } from '@models/category.model';
import { Merchant } from '@models/merchant.model';
import { Tag } from '@models/tag.model';
import { CategoryRuleApplyResult, RuleMatchPreview } from '@models/category-rule.model';
import { CategoryRuleApiService } from '@features/rules/category-rules/services/category-rule-api.service';
import { RuleEditFormComponent } from '@features/rules/category-rules/components/rule-edit-form/rule-edit-form.component';
import { MerchantRuleEditFormComponent } from '@features/rules/merchant-rules/components/merchant-rule-edit-form/merchant-rule-edit-form.component';
import { MerchantRuleApiService } from '@features/rules/merchant-rules/merchant-rule-api.service';
import { MerchantRuleApplyResult, MerchantRuleMatchPreview } from '@models/merchant-rule.model';
import { MerchantPickerComponent } from './components/merchant-picker/merchant-picker.component';
import { SKIP_TOAST_OPTIONS } from '@core/auth/error-toast';
import { RuleCreateValue } from '@features/rules/category-rules/components/rule-edit-form/rule-edit-form.component';

interface MockActivatedRoute {
  snapshot: { queryParams: Params };
  queryParams: Observable<Params>;
}

const ADD_RULE_ONLY = 'Add rule, no transactions changed';

const NO_ROWS_CHANGED_TEXT = 'Rule added, no transactions changed';

describe('TransactionsComponent', () => {
  let component: TransactionsComponent;
  let fixture: ComponentFixture<TransactionsComponent>;
  let mockTransactionApi: Mocked<
    Pick<
      TransactionApiService,
      | 'getTransactions'
      | 'deleteTransaction'
      | 'createTransaction'
      | 'updateTransaction'
      | 'bulkUpdateTransactions'
      | 'markAsTransfer'
      | 'unmarkAsTransfer'
      | 'getTransferSuggestions'
      | 'getRuleCoverage'
    >
  >;
  let mockAccountApi: Mocked<Pick<AccountApiService, 'getAccounts'>>;
  let mockCategoryApi: Mocked<
    Pick<
      CategoryApiService,
      | 'getCategories'
      | 'getCategoriesWithTransactions'
      | 'getMerchantsWithTransactions'
      | 'getGroupedCategories'
    >
  >;
  let mockMerchantApi: Mocked<Pick<MerchantApiService, 'getMerchants'>>;
  let mockTagApi: Mocked<
    Pick<TagApiService, 'getTags' | 'assignToTransaction' | 'removeFromTransaction'>
  >;
  let mockToast: Mocked<Pick<ToastService, 'success' | 'error' | 'warn'>>;
  let mockDashboardApi: Mocked<Pick<DashboardApiService, 'getActionItems'>>;
  let mockConfirmationService: { confirm: Mock<(confirmation: Confirmation) => void> };
  let mockRouter: Mocked<Pick<Router, 'navigate'>>;
  let mockActivatedRoute: MockActivatedRoute;
  let mockRuleApi: Mocked<
    Pick<CategoryRuleApiService, 'createRule' | 'previewMatches' | 'createAndApply'>
  >;
  let mockRuleApplicationApi: Mocked<
    Pick<RuleApplicationApiService, 'undo' | 'createBothAndApply'>
  >;
  let mockMerchantRuleApi: Mocked<
    Pick<MerchantRuleApiService, 'createRule' | 'previewMatches' | 'createAndApply'>
  >;

  const listLoads = (): unknown[][] =>
    mockTransactionApi.getTransactions.mock.calls.filter(([, paging]) => paging.size !== 1);

  beforeEach(async () => {
    mockTransactionApi = {
      getTransactions: vi.fn().mockReturnValue(
        of({
          content: [],
          page: { totalElements: 0, totalPages: 0, number: 0, size: 20 },
        }),
      ),
      deleteTransaction: vi.fn(),
      createTransaction: vi.fn(),
      updateTransaction: vi.fn(),
      bulkUpdateTransactions: vi.fn(),
      markAsTransfer: vi.fn(),
      unmarkAsTransfer: vi.fn(),
      getTransferSuggestions: vi.fn().mockReturnValue(of([])),
      getRuleCoverage: vi.fn().mockReturnValue(of([])),
    };
    mockAccountApi = {
      getAccounts: vi.fn().mockReturnValue(of([])),
    };
    mockCategoryApi = {
      getCategories: vi.fn().mockReturnValue(of([])),
      getCategoriesWithTransactions: vi.fn().mockReturnValue(of([])),
      getMerchantsWithTransactions: vi.fn().mockReturnValue(of([])),
      getGroupedCategories: vi.fn().mockReturnValue(of([])),
    };
    mockMerchantApi = {
      getMerchants: vi.fn().mockReturnValue(of([])),
    };
    mockTagApi = {
      getTags: vi.fn().mockReturnValue(of([])),
      assignToTransaction: vi.fn().mockReturnValue(of(undefined)),
      removeFromTransaction: vi.fn().mockReturnValue(of(undefined)),
    };
    mockToast = {
      success: vi.fn(),
      error: vi.fn(),
      warn: vi.fn(),
    };
    mockDashboardApi = { getActionItems: vi.fn().mockReturnValue(of([])) };
    mockConfirmationService = {
      confirm: vi.fn(),
    };
    mockRouter = {
      navigate: vi.fn(),
    };
    mockActivatedRoute = {
      snapshot: { queryParams: {} },
      queryParams: of({}),
    };
    const emptyPreview: RuleMatchPreview = {
      totalMatches: 0,
      willCategorizeCount: 0,
      losesToOtherRuleCount: 0,
      alreadyCategorizedCount: 0,
      truncated: false,
      rows: [],
    };
    mockRuleApi = {
      createRule: vi.fn().mockReturnValue(of(77)),
      previewMatches: vi.fn().mockReturnValue(of(emptyPreview)),
      createAndApply: vi.fn(),
    };

    mockRuleApplicationApi = { undo: vi.fn(), createBothAndApply: vi.fn() };
    const emptyMerchantPreview: MerchantRuleMatchPreview = {
      targetMerchantName: null,
      totalMatches: 0,
      willAssignCount: 0,
      losesToOtherRuleCount: 0,
      alreadyHasMerchantCount: 0,
      linkedCount: 0,
      truncated: false,
      rows: [],
    };
    mockMerchantRuleApi = {
      createRule: vi.fn().mockReturnValue(of(88)),
      previewMatches: vi.fn().mockReturnValue(of(emptyMerchantPreview)),
      createAndApply: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [TransactionsComponent, NoopAnimationsModule],
      providers: [
        { provide: RuleApplicationApiService, useValue: mockRuleApplicationApi },
        { provide: MerchantRuleApiService, useValue: mockMerchantRuleApi },
        { provide: TransactionApiService, useValue: mockTransactionApi },
        { provide: AccountApiService, useValue: mockAccountApi },
        { provide: CategoryApiService, useValue: mockCategoryApi },
        { provide: MerchantApiService, useValue: mockMerchantApi },
        { provide: TagApiService, useValue: mockTagApi },
        { provide: ToastService, useValue: mockToast },
        { provide: DashboardApiService, useValue: mockDashboardApi },
        {
          provide: ConfirmationService,
          useValue: { ...mockConfirmationService, requireConfirmation$: NEVER },
        },
        { provide: MessageService, useValue: {} },
        { provide: Router, useValue: mockRouter },
        { provide: ActivatedRoute, useValue: mockActivatedRoute },
        { provide: CategoryRuleApiService, useValue: mockRuleApi },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TransactionsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('openCreateDialog / openEditDialog (PF-397)', () => {
    it('should add a selected refund to the selection sum', () => {
      component.selectedTransactions.set([
        { id: 1, amount: 200, type: TransactionType.EXPENSE } as Transaction,
        { id: 2, amount: 50, type: TransactionType.REFUND } as Transaction,
      ]);

      expect(component.selectionNet()).toBe(-150);
    });

    it('openCreateDialog should clear any selected transaction and open the panel in create mode', () => {
      component.selectedTransaction.set({ id: 1 } as Transaction);

      component.openCreateDialog();

      expect(component.selectedTransaction()).toBeNull();
      expect(component.panelMode()).toBe('create');
    });

    it('openEditDialog should select the given transaction and open the panel in single mode', () => {
      const txn = { id: 42, description: 'Coffee' } as Transaction;

      component.openEditDialog(txn);

      expect(component.selectedTransaction()).toBe(txn);
      expect(component.panelMode()).toBe('single');
    });
  });

  describe('onSave: create vs. update branching (PF-397)', () => {
    const formData = {
      accountId: 1,
      amount: 10,
      transactionDate: '2026-03-01',
      description: 'Coffee',
      type: 'EXPENSE',
      categoryId: 1,
      merchantId: 1,
    };

    it('should call createTransaction (never updateTransaction) when no transaction is selected', () => {
      component.selectedTransaction.set(null);
      mockTransactionApi.createTransaction.mockReturnValue(of(99));

      component.onSave({ request: formData as TransactionCreateRequest, tagIds: [] });

      expect(mockTransactionApi.createTransaction).toHaveBeenCalledWith(
        expect.not.objectContaining({ id: expect.anything() }),
      );
      expect(mockTransactionApi.updateTransaction).not.toHaveBeenCalled();
    });

    it('should call updateTransaction (never createTransaction) when a transaction is selected', () => {
      const existing = { id: 42, tags: [] } as unknown as Transaction;
      component.selectedTransaction.set(existing);
      mockTransactionApi.updateTransaction.mockReturnValue(of(1));

      component.onSave({
        request: { ...formData, id: 42 } as TransactionUpdateRequest,
        tagIds: [],
      });

      expect(mockTransactionApi.updateTransaction).toHaveBeenCalledWith(
        expect.objectContaining({ id: 42 }),
      );
      expect(mockTransactionApi.createTransaction).not.toHaveBeenCalled();
    });

    it('should toast success, close the panel, and reload on a successful create', () => {
      component.openCreateDialog();
      mockTransactionApi.createTransaction.mockReturnValue(of(99));

      component.onSave({ request: formData as TransactionCreateRequest, tagIds: [] });

      expect(mockToast.success).toHaveBeenCalledWith('Transaction created');
      expect(component.panelMode()).toBe('closed');
      expect(listLoads()).toHaveLength(2);
    });

    it('should toast an error and leave the panel open when create fails', () => {
      component.openCreateDialog();
      mockTransactionApi.createTransaction.mockReturnValue(
        throwError(() => ({ error: { detail: 'Invalid account' } })),
      );

      component.onSave({ request: formData as TransactionCreateRequest, tagIds: [] });

      expect(mockToast.error).toHaveBeenCalledWith('Invalid account');
      expect(component.panelMode()).toBe('create');
    });
  });

  describe('a slow save that finishes after the panel has moved on', () => {
    const request = { accountId: 1, amount: 10, transactionDate: '2026-03-01' };
    const txn = (id: number): Transaction =>
      ({
        id,
        account: { id: 1, name: 'Checking' },
        category: null,
        amount: 10,
        date: '2026-03-01',
        description: `Row ${id}`,
        type: 'EXPENSE',
        tags: [],
      }) as unknown as Transaction;
    beforeEach(() => {
      mockTransactionApi.getTransactions.mockReturnValue(
        of({
          content: [txn(1), txn(2)],
          page: { totalElements: 2, totalPages: 1, number: 0, size: 20 },
        }),
      );
    });

    const discard = (): void => mockConfirmationService.confirm.mock.lastCall![0].accept!();
    const markEdited = (): TransactionEditFormComponent['form'] => {
      fixture.detectChanges();
      const form = (
        fixture.debugElement.query(By.directive(TransactionEditFormComponent))
          .componentInstance as TransactionEditFormComponent
      ).form;
      form.markAsDirty();
      return form;
    };
    const startCreate = (): Subject<number> => {
      const response = new Subject<number>();
      mockTransactionApi.createTransaction.mockReturnValue(response);
      component.openCreateDialog();
      markEdited();
      component.onSave({ request: request as TransactionCreateRequest, tagIds: [] });
      return response;
    };
    const finish = (response: Subject<number>): void => {
      response.next(99);
      response.complete();
    };

    it('should keep a transaction opened meanwhile, with its edits', () => {
      const response = startCreate();
      component.openEditDialog(txn(2));
      discard();
      const form = markEdited();

      finish(response);

      expect(component.panelMode()).toBe('single');
      expect(component.selectedTransaction()?.id).toBe(2);
      expect(form.dirty).toBe(true);
      expect(mockToast.success).toHaveBeenCalledWith('Transaction created');
      expect(listLoads()).toHaveLength(2);
    });

    it('should keep a second new transaction open', () => {
      const response = startCreate();
      component.openCreateDialog();
      discard();
      const form = markEdited();

      finish(response);

      expect(component.panelMode()).toBe('create');
      expect(form.dirty).toBe(true);
    });

    it('should not mark another transaction as unchanged after an edit', () => {
      const response = new Subject<number>();
      mockTransactionApi.updateTransaction.mockReturnValue(response);
      component.openEditDialog(txn(1));
      markEdited();
      component.onSave({ request: { ...request, id: 1 } as TransactionUpdateRequest, tagIds: [] });
      component.openEditDialog(txn(2));
      discard();
      const form = markEdited();

      finish(response);

      expect(form.dirty).toBe(true);
      expect(mockToast.success).toHaveBeenCalledWith('Transaction updated');
    });

    it('should mark the form as unchanged when it is still the one being saved', () => {
      mockTransactionApi.updateTransaction.mockReturnValue(of(1));
      component.openEditDialog(txn(1));
      const form = markEdited();

      component.onSave({ request: { ...request, id: 1 } as TransactionUpdateRequest, tagIds: [] });

      expect(form.dirty).toBe(false);
      expect(component.panelMode()).toBe('single');
    });
  });

  describe('onSave (PF-308: tag reconciliation)', () => {
    const newTagIds = (ids: number[]): TransactionFormSaveEvent => ({
      request: {
        accountId: 1,
        amount: 10,
        transactionDate: '2026-03-01',
        description: '',
        type: 'EXPENSE',
        categoryId: 1,
        postDate: '',
        merchantId: 1,
      } as TransactionCreateRequest,
      tagIds: ids,
    });

    it('assigns every selected tag when creating a new transaction (no previous tags to diff against)', () => {
      mockTransactionApi.createTransaction.mockReturnValue(of(99));

      component.onSave(newTagIds([5, 6]));

      expect(mockTagApi.assignToTransaction).toHaveBeenCalledWith(5, 99);
      expect(mockTagApi.assignToTransaction).toHaveBeenCalledWith(6, 99);
      expect(mockTagApi.removeFromTransaction).not.toHaveBeenCalled();
    });

    it(
      'bug regression: sends transactionDate as a midnight-UTC ISO datetime on create, not the ' +
        "form's raw yyyy-MM-dd value -- the backend's OffsetDateTime field can't deserialize a " +
        'bare date and rejected every create with a 400, live-verified end-to-end (PF-308 e2e)',
      () => {
        mockTransactionApi.createTransaction.mockReturnValue(of(99));

        component.onSave(newTagIds([]));

        expect(mockTransactionApi.createTransaction).toHaveBeenCalledWith(
          expect.objectContaining({ transactionDate: '2026-03-01T00:00:00Z' }),
        );
      },
    );

    it('bug regression: sends transactionDate as a midnight-UTC ISO datetime on update too', () => {
      const existing = {
        id: 42,
        account: { id: 1, name: 'Checking' },
        category: null,
        amount: 10,
        date: '2026-03-01',
        description: '',
        type: 'EXPENSE',
        merchant: null,
        tags: [],
      } as unknown as Transaction;
      component.selectedTransaction.set(existing);
      mockTransactionApi.updateTransaction.mockReturnValue(of(1));

      component.onSave({
        request: {
          id: 42,
          accountId: 1,
          amount: 10,
          transactionDate: '2026-03-01',
          description: '',
          type: 'EXPENSE',
          categoryId: 1,
          postDate: '',
          merchantId: 1,
        } as TransactionUpdateRequest,
        tagIds: [],
      });

      expect(mockTransactionApi.updateTransaction).toHaveBeenCalledWith(
        expect.objectContaining({ transactionDate: '2026-03-01T00:00:00Z' }),
      );
    });

    it(
      'bug regression: sends accountId on update -- TransactionUpdateRequest requires it ' +
        '(@NotNull server-side) but the update payload previously omitted it entirely, rejecting ' +
        'every edit with a 400, live-verified end-to-end (PF-308 e2e)',
      () => {
        const existing = {
          id: 42,
          account: { id: 1, name: 'Checking' },
          category: null,
          amount: 10,
          date: '2026-03-01',
          description: '',
          type: 'EXPENSE',
          merchant: null,
          tags: [],
        } as unknown as Transaction;
        component.selectedTransaction.set(existing);
        mockTransactionApi.updateTransaction.mockReturnValue(of(1));

        component.onSave({
          request: {
            id: 42,
            accountId: 7,
            amount: 10,
            transactionDate: '2026-03-01',
            description: '',
            type: 'EXPENSE',
            categoryId: 1,
            postDate: '',
            merchantId: 1,
          } as TransactionUpdateRequest,
          tagIds: [],
        });

        expect(mockTransactionApi.updateTransaction).toHaveBeenCalledWith(
          expect.objectContaining({ accountId: 7 }),
        );
      },
    );

    it('assigns newly-added tags and removes newly-unselected tags when editing an existing transaction', () => {
      const existing = {
        id: 42,
        account: { id: 1, name: 'Checking' },
        category: null,
        amount: 10,
        date: '2026-03-01',
        description: '',
        type: 'EXPENSE',
        merchant: null,
        tags: [
          { id: 1, userId: 1, name: 'Old', color: null },
          { id: 2, userId: 1, name: 'Keep', color: null },
        ],
      } as unknown as Transaction;
      component.selectedTransaction.set(existing);
      mockTransactionApi.updateTransaction.mockReturnValue(of(1));

      const event: TransactionFormSaveEvent = {
        request: {
          id: 42,
          accountId: 1,
          amount: 10,
          transactionDate: '2026-03-01',
          description: '',
          type: 'EXPENSE',
          categoryId: 1,
          postDate: '',
          merchantId: 1,
        } as TransactionUpdateRequest,
        tagIds: [2, 3],
      };

      component.onSave(event);

      expect(mockTagApi.assignToTransaction).toHaveBeenCalledWith(3, 42);
      expect(mockTagApi.assignToTransaction).not.toHaveBeenCalledWith(2, 42);
      expect(mockTagApi.removeFromTransaction).toHaveBeenCalledWith(1, 42);
      expect(mockTagApi.removeFromTransaction).not.toHaveBeenCalledWith(2, 42);
    });

    it('calls neither assign nor remove when the tag selection is unchanged', () => {
      const existing = {
        id: 42,
        account: { id: 1, name: 'Checking' },
        category: null,
        amount: 10,
        date: '2026-03-01',
        description: '',
        type: 'EXPENSE',
        merchant: null,
        tags: [{ id: 1, userId: 1, name: 'Same', color: null }],
      } as unknown as Transaction;
      component.selectedTransaction.set(existing);
      mockTransactionApi.updateTransaction.mockReturnValue(of(1));

      const event: TransactionFormSaveEvent = {
        request: {
          id: 42,
          accountId: 1,
          amount: 10,
          transactionDate: '2026-03-01',
          description: '',
          type: 'EXPENSE',
          categoryId: 1,
          postDate: '',
          merchantId: 1,
        } as TransactionUpdateRequest,
        tagIds: [1],
      };

      component.onSave(event);

      expect(mockTagApi.assignToTransaction).not.toHaveBeenCalled();
      expect(mockTagApi.removeFromTransaction).not.toHaveBeenCalled();
    });
  });

  describe('onSave: when only the tags fail (PF-1053)', () => {
    const tag = (id: number): Tag => ({ id, userId: 1, name: `Tag ${id}`, color: null }) as Tag;

    const saveEvent = (tagIds: number[], amount = 10): TransactionFormSaveEvent => ({
      request: {
        accountId: 1,
        amount,
        transactionDate: '2026-03-01',
        description: 'Coffee',
        type: 'EXPENSE',
        categoryId: 1,
        merchantId: 1,
      } as TransactionCreateRequest,
      tagIds,
    });

    const failTags = (...ids: number[]): void => {
      mockTagApi.assignToTransaction.mockImplementation((id: number) =>
        ids.includes(id) ? throwError(() => new Error('down')) : of(undefined),
      );
    };

    describe('for a new transaction', () => {
      beforeEach(() => {
        mockTransactionApi.createTransaction.mockReturnValue(of(99));
        mockTransactionApi.updateTransaction.mockReturnValue(of(1));
        component.openCreateDialog();
        fixture.detectChanges();
      });

      it('should say the transaction was saved, keep the panel open and reload the list', () => {
        failTags(5);
        const before: number = listLoads().length;

        component.onSave(saveEvent([5]));

        expect(mockToast.warn).toHaveBeenCalledWith(
          'Transaction created, but not all of its tags were saved',
          'Check its tags and save again.',
        );
        expect(mockToast.error).not.toHaveBeenCalled();
        expect(mockToast.success).not.toHaveBeenCalled();
        expect(component.panelMode()).toBe('create');
        expect(component.savingTransaction()).toBe(false);
        expect(listLoads()).toHaveLength(before + 1);
      });

      it('should update the saved transaction on a retry instead of creating a second one', () => {
        failTags(5);
        component.onSave(saveEvent([5]));
        failTags();

        component.onSave(saveEvent([5], 12));

        expect(mockTransactionApi.createTransaction).toHaveBeenCalledTimes(1);
        expect(mockTransactionApi.updateTransaction).toHaveBeenCalledExactlyOnceWith(
          expect.objectContaining({ id: 99, amount: 12 }),
        );
        expect(mockTagApi.assignToTransaction).toHaveBeenLastCalledWith(5, 99);
        expect(mockToast.success).toHaveBeenCalledWith('Transaction created');
        expect(component.panelMode()).toBe('closed');
      });

      it('should still try the other tags, and retry only the ones that failed', () => {
        failTags(5);
        component.onSave(saveEvent([5, 6]));
        expect(mockTagApi.assignToTransaction).toHaveBeenCalledWith(6, 99);
        mockTagApi.assignToTransaction.mockClear();
        failTags();

        component.onSave(saveEvent([5, 6]));

        expect(mockTagApi.assignToTransaction).toHaveBeenCalledExactlyOnceWith(5, 99);
      });

      it('should remove a saved tag that was taken off before the retry', () => {
        failTags(5);
        component.onSave(saveEvent([5, 6]));
        failTags();

        component.onSave(saveEvent([5]));

        expect(mockTagApi.removeFromTransaction).toHaveBeenCalledExactlyOnceWith(6, 99);
      });

      it('should keep the saved transaction when the retry itself fails', () => {
        failTags(5);
        component.onSave(saveEvent([5]));
        mockTransactionApi.updateTransaction.mockReturnValueOnce(
          throwError(() => ({ error: { detail: 'Server is busy' } })),
        );

        component.onSave(saveEvent([5]));
        component.onSave(saveEvent([5]));

        expect(mockToast.error).toHaveBeenCalledWith('Server is busy');
        expect(mockTransactionApi.createTransaction).toHaveBeenCalledTimes(1);
        expect(mockTransactionApi.updateTransaction).toHaveBeenCalledTimes(2);
      });

      it('should create a separate transaction after the panel is opened afresh', () => {
        failTags(5);
        component.onSave(saveEvent([5]));
        component.closePanel();
        component.openCreateDialog();

        component.onSave(saveEvent([]));

        expect(mockTransactionApi.createTransaction).toHaveBeenCalledTimes(2);
        expect(mockTransactionApi.updateTransaction).not.toHaveBeenCalled();
      });

      it('should start with an empty form when Add transaction is pressed again', () => {
        const form = fixture.debugElement.query(By.directive(TransactionEditFormComponent))
          .componentInstance as TransactionEditFormComponent;
        form.form.patchValue({ description: 'Coffee', tags: [tag(5)] });
        failTags(5);
        component.onSave(saveEvent([5]));

        component.openCreateDialog();
        fixture.detectChanges();

        expect(form.form.value.description).toBe('');
        expect(form.form.value.tags).toEqual([]);
      });
    });

    describe('for an edit', () => {
      const existing = {
        id: 42,
        account: { id: 1, name: 'Checking' },
        category: null,
        amount: 10,
        date: '2026-03-01',
        description: '',
        type: 'EXPENSE',
        merchant: null,
        tags: [tag(1)],
      } as unknown as Transaction;

      beforeEach(() => {
        mockTransactionApi.updateTransaction.mockReturnValue(of(1));
        mockTransactionApi.getTransactions.mockReturnValue(
          throwError(() => new Error('the reload fails too')),
        );
        component.tags.set([tag(1), tag(5), tag(6)]);
        component.openEditDialog(existing);
        fixture.detectChanges();
      });

      it('should say the transaction was saved and reload the list', () => {
        failTags(5);
        const before: number = listLoads().length;

        component.onSave(saveEvent([1, 5]));

        expect(mockToast.warn).toHaveBeenCalledWith(
          'Transaction updated, but not all of its tags were saved',
          'Check its tags and save again.',
        );
        expect(mockToast.error).not.toHaveBeenCalledWith('Operation failed');
        expect(mockToast.success).not.toHaveBeenCalled();
        expect(component.panelMode()).toBe('single');
        expect(listLoads()).toHaveLength(before + 1);
      });

      it('should retry only the tag changes that failed', () => {
        failTags(5);
        component.onSave(saveEvent([5, 6]));
        mockTagApi.assignToTransaction.mockClear();
        mockTagApi.removeFromTransaction.mockClear();
        failTags();

        component.onSave(saveEvent([5, 6]));

        expect(mockTagApi.assignToTransaction).toHaveBeenCalledExactlyOnceWith(5, 42);
        expect(mockTagApi.removeFromTransaction).not.toHaveBeenCalled();
      });

      it('should treat a failed removal as a tag failure', () => {
        mockTagApi.removeFromTransaction.mockReturnValueOnce(throwError(() => new Error('down')));

        component.onSave(saveEvent([]));
        component.onSave(saveEvent([]));

        expect(mockToast.warn).toHaveBeenCalledTimes(1);
        expect(mockTagApi.removeFromTransaction).toHaveBeenCalledTimes(2);
        expect(mockToast.success).toHaveBeenCalledWith('Transaction updated');
      });

      it('should not bring back a transaction that was closed while the tags were saving', () => {
        const reply: Subject<void> = new Subject<void>();
        mockTagApi.assignToTransaction.mockReturnValue(reply);
        component.onSave(saveEvent([1, 5]));
        component.closePanel();

        reply.error(new Error('down'));

        expect(component.selectedTransaction()).toBeNull();
      });
    });
  });

  describe('PF-955: the panel follows the R-06 rules', () => {
    it('should let Enter save and keep an invalid Save focusable in the panel', () => {
      component.openCreateDialog();
      fixture.detectChanges();

      const panel = fixture.debugElement.query(By.directive(SidePanelComponent))
        .componentInstance as SidePanelComponent;

      expect(panel.submitOnEnter()).toBe(true);
      expect(panel.invalidSaveFocusable()).toBe(true);
    });
  });

  describe('floating bulk bar', () => {
    const row = (id: number): Transaction =>
      ({
        id,
        account: { id: 1, name: 'Checking' },
        category: { id: 5, name: 'Groceries' },
        amount: 10,
        date: '2026-01-15T00:00:00Z',
        description: 'test',
        type: 'EXPENSE',
        merchant: { id: 7, name: 'Test' },
        tags: [],
      }) as unknown as Transaction;

    beforeEach(() => {
      component.transactions.set([row(1), row(2)]);
      fixture.detectChanges();
    });

    const bar = (): HTMLElement | null =>
      fixture.nativeElement.querySelector('app-transaction-bulk-bar [role="region"]');

    it('should be hidden when nothing is selected', () => {
      component.onSelectionChange([]);
      fixture.detectChanges();

      expect(bar()).toBeNull();
    });

    it('should appear with the selection count once rows are selected', () => {
      component.onSelectionChange([1, 2]);
      fixture.detectChanges();

      expect(bar()?.textContent).toContain('2 selected');
    });
  });

  describe('grid toolbar highlights (PF-924)', () => {
    const row = (id: number, overrides: Record<string, unknown> = {}): Transaction =>
      ({
        id,
        account: { id: 1, name: 'Checking' },
        category: { id: 5, name: 'Groceries' },
        amount: 10,
        date: '2026-01-15T00:00:00Z',
        description: 'test',
        type: 'EXPENSE',
        merchant: { id: 7, name: 'Test' },
        tags: [],
        ...overrides,
      }) as unknown as Transaction;
    const switchNamed = (name: string): HTMLButtonElement | undefined =>
      Array.from<HTMLButtonElement>(
        fixture.nativeElement.querySelectorAll('app-transaction-grid-toolbar [role="switch"]'),
      ).find((b) => b.textContent?.trim().startsWith(name));
    const marks = (kind: string): number =>
      fixture.nativeElement.querySelectorAll(`table [data-highlight="${kind}"]`).length;

    beforeEach(() => {
      component.transactions.set([row(1, { category: null, merchant: null }), row(2)]);
      fixture.detectChanges();
    });

    it('should start with every highlight off', () => {
      expect(component.highlights()).toEqual({
        noCategory: false,
        noMerchant: false,
        ruleCovers: false,
      });
      expect(marks('no-category') + marks('no-merchant')).toBe(0);
    });

    it('should mark rows as the switches are turned on, and together', () => {
      switchNamed('No category')!.click();
      fixture.detectChanges();

      expect(marks('no-category')).toBe(1);
      expect(marks('no-merchant')).toBe(0);

      switchNamed('No merchant')!.click();
      fixture.detectChanges();

      expect(marks('no-category')).toBe(1);
      expect(marks('no-merchant')).toBe(1);
    });

    it('should clear the marks when a switch is turned off again', () => {
      switchNamed('No category')!.click();
      fixture.detectChanges();

      switchNamed('No category')!.click();
      fixture.detectChanges();

      expect(marks('no-category')).toBe(0);
    });
  });

  describe('rule coverage loading (PF-925)', () => {
    const row = (id: number): Transaction =>
      ({
        id,
        account: { id: 1, name: 'Checking' },
        category: { id: 5, name: 'Groceries' },
        amount: 10,
        date: '2026-01-15T00:00:00Z',
        description: `row ${id}`,
        type: 'EXPENSE',
        merchant: { id: 7, name: 'Test' },
        tags: [],
      }) as unknown as Transaction;
    const covered = (id: number): RuleCoverage => ({
      transactionId: id,
      categoryRuleCovers: true,
      merchantRuleCovers: false,
    });
    const ruleCoversSwitch = (): HTMLButtonElement =>
      Array.from<HTMLButtonElement>(
        fixture.nativeElement.querySelectorAll('app-transaction-grid-toolbar [role="switch"]'),
      ).find((b) => b.textContent?.trim() === 'Rule covers it')!;
    const marked = (): number =>
      fixture.nativeElement.querySelectorAll('table [data-testid="rule-covers-mark"]').length;
    const turnOn = (): void => {
      ruleCoversSwitch().click();
      fixture.detectChanges();
    };

    beforeEach(() => {
      component.transactions.set([row(1), row(2)]);
      fixture.detectChanges();
    });

    it('should not ask for coverage while the switch is off', () => {
      expect(mockTransactionApi.getRuleCoverage).not.toHaveBeenCalled();
    });

    it('should ask once for the page ids when switched on, and mark the covered rows', () => {
      mockTransactionApi.getRuleCoverage.mockReturnValue(of([covered(1)]));

      turnOn();

      expect(mockTransactionApi.getRuleCoverage).toHaveBeenCalledTimes(1);
      expect(mockTransactionApi.getRuleCoverage).toHaveBeenCalledWith([1, 2]);
      expect(marked()).toBe(1);
    });

    it('should ask again for the new rows when the page, sort or filter changes the rows', () => {
      mockTransactionApi.getRuleCoverage.mockReturnValue(of([]));
      turnOn();

      component.transactions.set([row(3), row(4), row(5)]);
      fixture.detectChanges();

      expect(mockTransactionApi.getRuleCoverage).toHaveBeenCalledTimes(2);
      expect(mockTransactionApi.getRuleCoverage).toHaveBeenLastCalledWith([3, 4, 5]);
    });

    it('should ignore a slow earlier response that arrives after a newer one', () => {
      const older = new Subject<RuleCoverage[]>();
      const newer = new Subject<RuleCoverage[]>();
      mockTransactionApi.getRuleCoverage
        .mockReturnValueOnce(older.asObservable())
        .mockReturnValueOnce(newer.asObservable());
      turnOn();
      component.transactions.set([row(3)]);
      fixture.detectChanges();

      newer.next([covered(3)]);
      older.next([covered(1), covered(2)]);
      fixture.detectChanges();

      expect(marked()).toBe(1);
      expect(
        fixture.nativeElement.querySelectorAll('table [data-testid="rule-covers-mark"]').length,
      ).toBe(1);
    });

    it('should clear the marks and stop asking when the switch is turned off', () => {
      mockTransactionApi.getRuleCoverage.mockReturnValue(of([covered(1)]));
      turnOn();
      expect(marked()).toBe(1);

      ruleCoversSwitch().click();
      fixture.detectChanges();
      component.transactions.set([row(7)]);
      fixture.detectChanges();

      expect(marked()).toBe(0);
      expect(mockTransactionApi.getRuleCoverage).toHaveBeenCalledTimes(1);
    });

    it('should show no marks, and not fail the page, when the request fails', () => {
      mockTransactionApi.getRuleCoverage.mockReturnValue(throwError(() => new Error('boom')));

      turnOn();

      expect(marked()).toBe(0);
      expect(component.loadError()).toBe(false);
    });

    it('should ask again after a rule is created, since the new rule may cover more rows', async () => {
      mockTransactionApi.getRuleCoverage.mockReturnValue(of([]));
      turnOn();

      component.rules.saveCategoryRule({ keywords: ['x'], categoryId: 9 } as never);
      await fixture.whenStable();
      fixture.detectChanges();

      expect(mockTransactionApi.getRuleCoverage).toHaveBeenCalledTimes(2);
    });
  });

  describe('onBulkSave (PF-395)', () => {
    const buildTxn = (id: number): Transaction =>
      ({
        id,
        account: { id: 1 } as Transaction['account'],
        category: { id: 5 } as Transaction['category'],
        amount: 42.5,
        date: '2026-01-15T00:00:00Z',
        description: 'Original description',
        type: 'EXPENSE',
        merchant: { id: 7 } as Transaction['merchant'],
        tags: [],
      }) as unknown as Transaction;

    const noop: BulkEditData = {
      updateCategory: false,
      updateMerchant: false,
      updateDescription: false,
    };

    beforeEach(() => {
      mockTransactionApi.bulkUpdateTransactions.mockReturnValue(of(1));
    });

    it('should override only the category, keeping merchant/description/everything else from the transaction itself', () => {
      component.selectedTransactions.set([buildTxn(10)]);
      const newCategory = { id: 99 } as Category;

      component.onBulkSave({ ...noop, updateCategory: true, category: newCategory });

      expect(mockTransactionApi.bulkUpdateTransactions).toHaveBeenCalledWith([
        expect.objectContaining({
          id: 10,
          accountId: 1,
          amount: 42.5,
          transactionDate: '2026-01-15T00:00:00Z',
          categoryId: 99,
          merchantId: 7,
          description: 'Original description',
          type: 'EXPENSE',
        }),
      ]);
    });

    it('should override only the merchant', () => {
      component.selectedTransactions.set([buildTxn(10)]);
      const newMerchant = { id: 88 } as Merchant;

      component.onBulkSave({ ...noop, updateMerchant: true, merchant: newMerchant });

      expect(mockTransactionApi.bulkUpdateTransactions).toHaveBeenCalledWith([
        expect.objectContaining({
          id: 10,
          categoryId: 5,
          merchantId: 88,
          description: 'Original description',
        }),
      ]);
    });

    it('should override only the description', () => {
      component.selectedTransactions.set([buildTxn(10)]);

      component.onBulkSave({ ...noop, updateDescription: true, description: 'Corrected memo' });

      expect(mockTransactionApi.bulkUpdateTransactions).toHaveBeenCalledWith([
        expect.objectContaining({
          id: 10,
          categoryId: 5,
          merchantId: 7,
          description: 'Corrected memo',
        }),
      ]);
    });

    it('should override all three at once, and build one request per selected transaction', () => {
      component.selectedTransactions.set([buildTxn(10), buildTxn(11)]);
      const newCategory = { id: 99 } as Category;
      const newMerchant = { id: 88 } as Merchant;

      component.onBulkSave({
        updateCategory: true,
        category: newCategory,
        updateMerchant: true,
        merchant: newMerchant,
        updateDescription: true,
        description: 'Corrected memo',
      });

      expect(mockTransactionApi.bulkUpdateTransactions).toHaveBeenCalledWith([
        expect.objectContaining({
          id: 10,
          categoryId: 99,
          merchantId: 88,
          description: 'Corrected memo',
        }),
        expect.objectContaining({
          id: 11,
          categoryId: 99,
          merchantId: 88,
          description: 'Corrected memo',
        }),
      ]);
    });

    it('should toast success, close the panel, clear the selection, and reload on success', () => {
      mockTransactionApi.bulkUpdateTransactions.mockReturnValue(of(2));
      component.selectedTransactions.set([buildTxn(10), buildTxn(11)]);
      component.onEditMore();

      component.onBulkSave({ ...noop, updateDescription: true, description: 'Corrected memo' });

      expect(mockToast.success).toHaveBeenCalledWith('Updated 2 transactions');
      expect(component.panelMode()).toBe('closed');
      expect(component.selectedTransactions()).toEqual([]);
      expect(listLoads()).toHaveLength(2);
      expect(component.bulkSaving()).toBe(false);
    });

    it('should singularize the success toast for exactly one transaction', () => {
      mockTransactionApi.bulkUpdateTransactions.mockReturnValue(of(1));
      component.selectedTransactions.set([buildTxn(10)]);

      component.onBulkSave({ ...noop, updateDescription: true, description: 'Corrected memo' });

      expect(mockToast.success).toHaveBeenCalledWith('Updated 1 transaction');
    });

    it('should toast an error and keep the panel open on failure', () => {
      mockTransactionApi.bulkUpdateTransactions.mockReturnValue(
        throwError(() => ({ error: { detail: 'One or more transactions could not be updated' } })),
      );
      component.selectedTransactions.set([buildTxn(10), buildTxn(11)]);
      component.onEditMore();

      component.onBulkSave({ ...noop, updateDescription: true, description: 'Corrected memo' });

      expect(mockToast.error).toHaveBeenCalledWith('One or more transactions could not be updated');
      expect(component.panelMode()).toBe('bulk');
      expect(component.bulkSaving()).toBe(false);
    });

    it('should fall back to a generic error message when the API error has no detail', () => {
      mockTransactionApi.bulkUpdateTransactions.mockReturnValue(throwError(() => ({ error: {} })));
      component.selectedTransactions.set([buildTxn(10)]);

      component.onBulkSave({ ...noop, updateDescription: true, description: 'Corrected memo' });

      expect(mockToast.error).toHaveBeenCalledWith('Bulk update failed');
    });
  });

  describe('deleteTransaction', () => {
    const txnToDelete = {
      id: 1,
      description: 'Coffee',
      amount: 5,
      date: '2026-01-05',
    } as Transaction;
    const remainingTxn = { id: 2, description: 'Groceries', amount: 50 } as Transaction;

    beforeEach(() => {
      mockConfirmationService.confirm.mockImplementation((config: Confirmation) => {
        if (config.accept) {
          config.accept();
        }
      });
    });

    it('should name the transaction in the question', () => {
      mockConfirmationService.confirm.mockImplementation(() => mockConfirmationService);

      component.deleteTransaction(txnToDelete);

      expect(mockConfirmationService.confirm.mock.calls[0][0]).toMatchObject({
        header: 'Delete transaction?',
        message: 'Delete Coffee, $5.00 on Jan 5, 2026? It cannot be undone.',
        defaultFocus: 'reject',
      });
    });

    it('should remove the deleted transaction from the transactions signal after reload', () => {
      mockTransactionApi.deleteTransaction.mockReturnValue(of(undefined));
      mockTransactionApi.getTransactions.mockReturnValue(
        of({
          content: [remainingTxn],
          page: { totalElements: 1, totalPages: 1, number: 0, size: 20 },
        }),
      );

      component.deleteTransaction(txnToDelete);

      expect(mockTransactionApi.deleteTransaction).toHaveBeenCalledWith(txnToDelete.id);
      expect(listLoads()).toHaveLength(2);
      expect(component.transactions()).toEqual([remainingTxn]);
      expect(component.transactions().some((t) => t.id === txnToDelete.id)).toBe(false);
    });

    it('should show a success toast and not alter the signal on successful delete with an empty result', () => {
      mockTransactionApi.deleteTransaction.mockReturnValue(of(undefined));
      mockTransactionApi.getTransactions.mockReturnValue(
        of({
          content: [],
          page: { totalElements: 0, totalPages: 0, number: 0, size: 20 },
        }),
      );

      component.deleteTransaction(txnToDelete);

      expect(mockToast.success).toHaveBeenCalledWith('Transaction deleted');
      expect(component.transactions()).toEqual([]);
    });

    it('should show an error toast and leave the signal unchanged when delete fails', () => {
      mockTransactionApi.deleteTransaction.mockReturnValue(
        throwError(() => new Error('Network error')),
      );

      component.deleteTransaction(txnToDelete);

      expect(mockToast.error).toHaveBeenCalledWith('Failed to delete transaction.');
      expect(listLoads()).toHaveLength(1);
      expect(component.transactions()).toEqual([]);
    });

    it("should show the server's reason when a delete is refused", () => {
      mockTransactionApi.deleteTransaction.mockReturnValue(
        throwError(() => ({ status: 409, error: { detail: 'It is part of a transfer.' } })),
      );

      component.deleteTransaction(txnToDelete);

      expect(mockToast.error.mock.calls).toEqual([['It is part of a transfer.']]);
    });

    it('should be busy while deleting and not send a second delete', () => {
      const pending = new Subject<void>();
      mockTransactionApi.deleteTransaction.mockReturnValue(pending);

      component.deleteTransaction(txnToDelete);
      component.deleteTransaction(txnToDelete);

      expect(mockTransactionApi.deleteTransaction).toHaveBeenCalledTimes(1);
      expect(component.savingTransaction()).toBe(true);

      pending.next();
      pending.complete();
      expect(component.savingTransaction()).toBe(false);
    });
  });

  describe('leaving during a save', () => {
    const rule = { keywords: ['SHOP'], matchType: 'OR', categoryId: 9, priority: 0 } as never;
    const merchantRule = {
      keywords: ['SHOP'],
      matchType: 'OR',
      merchantId: 12,
      priority: 0,
    } as never;
    const txn = {
      id: 4,
      account: { id: 1 },
      tags: [],
      date: '2026-01-15T00:00:00Z',
    } as unknown as Transaction;
    const form = {
      request: { accountId: 1, amount: 5, transactionDate: new Date(), type: 'EXPENSE' },
      tagIds: [3],
    } as never;
    const changes = [{ transactionId: 4, previousCategoryId: null, previousMerchantId: null }];
    const applied = {
      ruleId: 7,
      categoryId: 9,
      merchantId: 12,
      changes,
      skippedTransactionIds: [],
    };

    interface LeavingCase {
      name: string;
      request: () => { mockReturnValue(value: never): unknown };
      start: () => void;
      result: unknown;
      done: string;
      failed: string;
    }
    const cases: LeavingCase[] = [
      {
        name: 'adding a transaction',
        request: () => mockTransactionApi.createTransaction,
        start: () => {
          component.openCreateDialog();
          component.onSave(form);
        },
        result: 4,
        done: 'Transaction created',
        failed: 'Operation failed',
      },
      {
        name: 'editing a transaction',
        request: () => mockTransactionApi.updateTransaction,
        start: () => {
          component.openEditDialog(txn);
          component.onSave(form);
        },
        result: 4,
        done: 'Transaction updated',
        failed: 'Operation failed',
      },
      {
        name: 'deleting a transaction',
        request: () => mockTransactionApi.deleteTransaction,
        start: () => {
          mockConfirmationService.confirm.mockImplementation((c) => c.accept?.());
          component.deleteTransaction(txn);
        },
        result: undefined,
        done: 'Transaction deleted',
        failed: 'Failed to delete transaction.',
      },
      {
        name: 'a bulk edit',
        request: () => mockTransactionApi.bulkUpdateTransactions,
        start: () =>
          component.onBulkSave({
            updateCategory: false,
            updateMerchant: false,
            updateDescription: true,
            description: 'Shop',
          }),
        result: 1,
        done: 'Updated 1 transaction',
        failed: 'Bulk update failed',
      },
      {
        name: 'marking as a transfer',
        request: () => mockTransactionApi.markAsTransfer,
        start: () => component.onMarkAsTransfer(),
        result: undefined,
        done: '1 transaction marked as transfer',
        failed: 'Failed to mark as transfer',
      },
      {
        name: 'unmarking a transfer',
        request: () => mockTransactionApi.unmarkAsTransfer,
        start: () => component.onUnmarkAsTransfer(),
        result: undefined,
        done: '1 transaction unmarked as transfer',
        failed: 'Failed to unmark as transfer',
      },
      {
        name: 'adding a category rule',
        request: () => mockRuleApi.createRule,
        start: () => component.rules.saveCategoryRule(rule),
        result: 7,
        done: NO_ROWS_CHANGED_TEXT,
        failed: 'Failed to save the rule.',
      },
      {
        name: 'applying a category rule',
        request: () => mockRuleApi.createAndApply,
        start: () => {
          component.rules.applyIds.set([4]);
          component.rules.saveCategoryRule(rule);
        },
        result: applied,
        done: 'Rule added. 1 transaction updated.',
        failed: 'Failed to save the rule.',
      },
      {
        name: 'adding a merchant rule',
        request: () => mockMerchantRuleApi.createRule,
        start: () => component.rules.saveMerchantRule(merchantRule),
        result: 7,
        done: NO_ROWS_CHANGED_TEXT,
        failed: 'Failed to save the rule.',
      },
      {
        name: 'applying a merchant rule',
        request: () => mockMerchantRuleApi.createAndApply,
        start: () => {
          component.rules.applyIds.set([4]);
          component.rules.saveMerchantRule(merchantRule);
        },
        result: applied,
        done: 'Rule added. 1 transaction updated.',
        failed: 'Failed to save the rule.',
      },
      {
        name: 'applying both kinds of rule',
        request: () => mockRuleApplicationApi.createBothAndApply,
        start: () => {
          component.rules.kind.set('both');
          component.rules.bothMerchant.set({ id: 12, name: 'Shop' } as Merchant);
          component.rules.saveCategoryRule(rule);
        },
        result: { category: applied, merchant: applied },
        done: 'Rules added. 1 transaction categorized, 1 given a merchant.',
        failed: 'Failed to save the rule.',
      },
      {
        name: 'undoing a rule',
        request: () => mockRuleApplicationApi.undo,
        start: () => {
          component.rules.undoOffer.set({ message: 'Rule added.', category: applied });
          component.rules.undo();
        },
        result: { restoredCount: 1, skippedTransactionIds: [] },
        done: 'Rule undone. 1 transaction restored.',
        failed: 'Could not undo the rule. Nothing was changed.',
      },
    ];

    const startAndLeave = (leaving: LeavingCase): Subject<unknown> => {
      const pending = new Subject<unknown>();
      leaving.request().mockReturnValue(pending as never);
      component.selectedTransactions.set([txn]);
      leaving.start();
      mockTransactionApi.getTransactions.mockClear();
      fixture.destroy();
      return pending;
    };

    it.each(cases)('should finish $name and say so', (leaving) => {
      const pending = startAndLeave(leaving);

      pending.next(leaving.result);
      pending.complete();

      expect(mockToast.success.mock.calls).toEqual([[leaving.done]]);
      expect(mockToast.error).not.toHaveBeenCalled();
      expect(mockTransactionApi.getTransactions).not.toHaveBeenCalled();
    });

    it.each(cases)('should say when $name fails', (leaving) => {
      startAndLeave(leaving).error(new Error('offline'));

      expect(mockToast.error.mock.calls).toEqual([[leaving.failed]]);
      expect(mockToast.success).not.toHaveBeenCalled();
      expect(mockTransactionApi.getTransactions).not.toHaveBeenCalled();
    });

    it('should still warn when only the tags fail', () => {
      const pending = startAndLeave(cases[0]);
      mockTagApi.assignToTransaction.mockReturnValue(throwError(() => new Error('offline')));

      pending.next(4);
      pending.complete();

      expect(mockToast.warn.mock.calls).toEqual([
        [
          'Transaction created, but not all of its tags were saved',
          'Check its tags and save again.',
        ],
      ]);
      expect(mockToast.success).not.toHaveBeenCalled();
    });
  });

  describe('onMarkAsTransfer (PF-831)', () => {
    it('should mark every selected transaction as a transfer and reload', () => {
      const t1 = { id: 1, description: 'Payment to Card', amount: 500 } as Transaction;
      const t2 = { id: 2, description: 'Payment Received', amount: 500 } as Transaction;
      component.selectedTransactions.set([t1, t2]);
      mockTransactionApi.markAsTransfer.mockReturnValue(of(undefined));

      component.onMarkAsTransfer();

      expect(mockTransactionApi.markAsTransfer).toHaveBeenCalledWith([1, 2]);
      expect(mockToast.success).toHaveBeenCalledWith('2 transactions marked as transfer');
      expect(component.selectedTransactions()).toEqual([]);
      expect(listLoads()).toHaveLength(2);
    });

    it('should do nothing when no transactions are selected', () => {
      component.selectedTransactions.set([]);

      component.onMarkAsTransfer();

      expect(mockTransactionApi.markAsTransfer).not.toHaveBeenCalled();
    });

    it('should show an error toast and leave the selection unchanged on failure', () => {
      const t1 = { id: 1, description: 'Payment', amount: 500 } as Transaction;
      component.selectedTransactions.set([t1]);
      mockTransactionApi.markAsTransfer.mockReturnValue(
        throwError(() => ({ error: { detail: 'Conflict' } })),
      );

      component.onMarkAsTransfer();

      expect(mockToast.error).toHaveBeenCalledWith('Conflict');
      expect(component.selectedTransactions()).toEqual([t1]);
    });
  });

  describe('onUnmarkAsTransfer (PF-831)', () => {
    it('should unmark every selected transaction as a transfer and reload', () => {
      const t1 = { id: 1, description: 'Payment to Card', amount: 500 } as Transaction;
      const t2 = { id: 2, description: 'Payment Received', amount: 500 } as Transaction;
      component.selectedTransactions.set([t1, t2]);
      mockTransactionApi.unmarkAsTransfer.mockReturnValue(of(undefined));

      component.onUnmarkAsTransfer();

      expect(mockTransactionApi.unmarkAsTransfer).toHaveBeenCalledWith([1, 2]);
      expect(mockToast.success).toHaveBeenCalledWith('2 transactions unmarked as transfer');
      expect(component.selectedTransactions()).toEqual([]);
      expect(listLoads()).toHaveLength(2);
    });

    it('should do nothing when no transactions are selected', () => {
      component.selectedTransactions.set([]);

      component.onUnmarkAsTransfer();

      expect(mockTransactionApi.unmarkAsTransfer).not.toHaveBeenCalled();
    });

    it('should show an error toast and leave the selection unchanged on failure', () => {
      const t1 = { id: 1, description: 'Payment', amount: 500 } as Transaction;
      component.selectedTransactions.set([t1]);
      mockTransactionApi.unmarkAsTransfer.mockReturnValue(
        throwError(() => ({ error: { detail: 'Conflict' } })),
      );

      component.onUnmarkAsTransfer();

      expect(mockToast.error).toHaveBeenCalledWith('Conflict');
      expect(component.selectedTransactions()).toEqual([t1]);
    });
  });

  describe('CSV import (PF-898)', () => {
    const importDialog = (): CsvImportDialogComponent =>
      fixture.debugElement.query(By.directive(CsvImportDialogComponent)).componentInstance;

    it('reloads the list when an import completes, without opening the transfer dialog', () => {
      component.showImportDialog.set(true);
      fixture.detectChanges();
      const loadsBefore: number = listLoads().length;

      importDialog().importComplete.emit();
      fixture.detectChanges();

      expect(listLoads().length).toBe(loadsBefore + 1);
      expect(component.showTransferDialog()).toBe(false);
      expect(component.showImportDialog()).toBe(true);
    });

    it('opens the transfer dialog when the import asks to review transfers', () => {
      importDialog().reviewTransfers.emit();
      fixture.detectChanges();

      expect(component.showTransferDialog()).toBe(true);
    });
  });

  describe('handleActionParam / review-transfers (PF-831)', () => {
    let localFixture: ComponentFixture<TransactionsComponent>;
    let localComponent: TransactionsComponent;
    let localRouter: Mocked<Pick<Router, 'navigate'>>;

    beforeEach(async () => {
      localRouter = { navigate: vi.fn() };
      const localRoute = {
        snapshot: { queryParams: { action: 'review-transfers', accountId: '5' } },
        queryParams: of({ action: 'review-transfers', accountId: '5' }),
      };

      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [TransactionsComponent, NoopAnimationsModule],
        providers: [
          { provide: TransactionApiService, useValue: mockTransactionApi },
          { provide: AccountApiService, useValue: mockAccountApi },
          { provide: CategoryApiService, useValue: mockCategoryApi },
          { provide: MerchantApiService, useValue: mockMerchantApi },
          { provide: TagApiService, useValue: mockTagApi },
          { provide: ToastService, useValue: mockToast },
          {
            provide: ConfirmationService,
            useValue: { ...mockConfirmationService, requireConfirmation$: NEVER },
          },
          { provide: MessageService, useValue: {} },
          { provide: Router, useValue: localRouter },
          { provide: ActivatedRoute, useValue: localRoute },
        ],
      }).compileComponents();

      localFixture = TestBed.createComponent(TransactionsComponent);
      localComponent = localFixture.componentInstance;
      localFixture.detectChanges();
    });

    it('should open the transfer dialog on init when action=review-transfers is present', () => {
      expect(localComponent.showTransferDialog()).toBe(true);
    });

    it('should strip the action param off the URL, preserving the rest, so a refresh does not reopen it', () => {
      expect(localRouter.navigate).toHaveBeenCalledWith([], {
        queryParams: { accountId: '5' },
        replaceUrl: true,
      });
    });
  });

  describe('page behaviour after the redesign (PF-865)', () => {
    const row = (id: number, overrides: Partial<Transaction> = {}): Transaction =>
      ({
        id,
        account: { id: 1, name: 'Checking' },
        category: { id: 5, name: 'Groceries' },
        amount: 10,
        date: '2026-10-15T00:00:00Z',
        description: 'test',
        type: 'EXPENSE',
        merchant: { id: 7, name: 'Test' },
        tags: [],
        ...overrides,
      }) as unknown as Transaction;

    const openAt = (
      queryParams: Params,
      content: Transaction[] = [],
      totalElements = content.length,
    ): void => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(2026, 9, 17));
      mockActivatedRoute.snapshot.queryParams = queryParams;
      mockTransactionApi.getTransactions.mockReturnValue(
        of({ content, page: { totalElements, totalPages: 1, number: 0, size: 20 } }),
      );
      fixture = TestBed.createComponent(TransactionsComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    };

    afterEach(() => vi.useRealTimers());

    describe('default period', () => {
      it('should default to This month when the URL carries no filter', () => {
        openAt({});

        expect(toLocalDateString(component.state().filter.startDate!)).toBe('2026-10-01');
        expect(toLocalDateString(component.state().filter.endDate!)).toBe('2026-10-31');
      });

      it('should show all time, and the Needs a category tab, for ?categoryName=null', () => {
        openAt({ categoryName: 'null' });

        expect(component.state().filter.startDate).toBeUndefined();
        expect(component.activeTab()).toBe('NEEDS_CATEGORY');
      });
    });

    describe('tabs and filters', () => {
      it('should apply the uncategorized filter from the tab and clear it again, back on page one', () => {
        openAt({});
        component.onPageChange({ first: 40, rows: 20 });

        component.onTabChange('NEEDS_CATEGORY');

        expect(component.state().filter.categoryName).toBe('null');
        expect(component.state().page).toBe(0);

        component.onTabChange('ALL');

        expect(component.state().filter.categoryName).toBeUndefined();
      });

      it('should return to page one when the filter, the sort or the page size changes', () => {
        openAt({});
        component.onPageChange({ first: 20, rows: 20 });
        expect(component.state().page).toBe(1);

        component.onFilterChange({ description: 'shell' });
        expect(component.state().page).toBe(0);

        component.onPageChange({ first: 20, rows: 20 });
        component.onSortChange('amount,desc');
        expect(component.state().page).toBe(0);
        expect(component.state().sort).toBe('amount,desc');
      });

      it('should load the review counts from the action items', () => {
        mockDashboardApi.getActionItems.mockReturnValue(
          of([
            { type: ActionType.UNCATEGORIZED, count: 2594, message: 'x' },
            { type: ActionType.TRANSFER_REVIEW, count: 96, message: 'y' },
          ]),
        );

        TestBed.inject(ReviewCountService).refresh();
        openAt({});

        const tabs: TransactionReviewTabsComponent = fixture.debugElement.query(
          By.directive(TransactionReviewTabsComponent),
        ).componentInstance;
        expect(tabs.uncategorizedCount()).toBe(2594);
        expect(tabs.transferCount()).toBe(96);
      });

      it('should show zero counts, not an error, when the counts cannot be loaded', () => {
        mockDashboardApi.getActionItems.mockReturnValue(throwError(() => new Error('down')));

        TestBed.inject(ReviewCountService).refresh();
        openAt({});

        const tabs: TransactionReviewTabsComponent = fixture.debugElement.query(
          By.directive(TransactionReviewTabsComponent),
        ).componentInstance;
        expect(tabs.uncategorizedCount()).toBe(0);
        expect(tabs.transferCount()).toBe(0);
        expect(mockToast.error).not.toHaveBeenCalled();
      });
    });

    describe('review counts (PF-1051)', () => {
      const countLoads = (): number => mockDashboardApi.getActionItems.mock.calls.length;

      it('should use the counts the shell has just asked for instead of asking again', () => {
        TestBed.inject(ReviewCountService).refresh();
        const before: number = countLoads();

        openAt({});

        expect(countLoads()).toBe(before);
      });

      it('should ask for the counts on opening when they are old', () => {
        const before: number = countLoads();
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(Date.now() + 60_000);

        fixture = TestBed.createComponent(TransactionsComponent);
        fixture.detectChanges();

        expect(countLoads()).toBe(before + 1);
      });

      it('should not recount when the page, sort or filter changes', () => {
        openAt({}, [row(1)], 60);
        const lists: number = listLoads().length;
        const before: number = countLoads();

        component.onPageChange({ first: 20, rows: 20 });
        fixture.detectChanges();
        component.onSortChange('amount,desc');
        fixture.detectChanges();
        component.onFilterChange({ description: 'shell' });
        fixture.detectChanges();

        expect(listLoads()).toHaveLength(lists + 3);
        expect(countLoads()).toBe(before);
      });

      const savedEvent: TransactionFormSaveEvent = {
        request: { id: 1 } as TransactionUpdateRequest,
        tagIds: [],
      };
      const changes: [string, () => void][] = [
        [
          'a save',
          (): void => {
            mockTransactionApi.updateTransaction.mockReturnValue(of(1));
            component.openEditDialog(row(1));
            component.onSave(savedEvent);
          },
        ],
        [
          'a delete',
          (): void => {
            mockTransactionApi.deleteTransaction.mockReturnValue(of(undefined));
            mockConfirmationService.confirm.mockImplementation((c) => c.accept?.());
            component.deleteTransaction(row(1));
          },
        ],
        [
          'a bulk change',
          (): void => {
            mockTransactionApi.markAsTransfer.mockReturnValue(of(undefined));
            component.onSelectionChange([1]);
            component.onMarkAsTransfer();
          },
        ],
        ['an import', (): void => component.onImportComplete()],
        ['a transfer approval', (): void => component.onTransfersChanged()],
      ];

      it.each(changes)('should reload the list and recount after %s', (_name, change) => {
        openAt({}, [row(1)]);
        const lists: number = listLoads().length;
        const counts: number = countLoads();

        change();
        fixture.detectChanges();

        expect(listLoads()).toHaveLength(lists + 1);
        expect(countLoads()).toBe(counts + 1);
      });

      it('should reload and keep the transfer dialog open after an approval made in it', () => {
        openAt({}, [row(1)]);
        component.showTransferDialog.set(true);
        fixture.detectChanges();
        const lists: number = listLoads().length;
        const counts: number = countLoads();

        fixture.debugElement
          .query(By.directive(TransferMatchingDialogComponent))
          .componentInstance.complete.emit();
        fixture.detectChanges();

        expect(listLoads()).toHaveLength(lists + 1);
        expect(countLoads()).toBe(counts + 1);
        expect(component.showTransferDialog()).toBe(true);
      });
    });

    describe('scroll position (PF-1051)', () => {
      const list = (): HTMLElement =>
        fixture.nativeElement.querySelector('app-transaction-list') as HTMLElement;
      const openScrolled = (top: number): Mock<() => void> => {
        openAt({}, [row(1)], 60);
        const scroll: Mock<() => void> = vi.fn();
        list().scrollIntoView = scroll;
        list().getBoundingClientRect = (): DOMRect => new DOMRect(0, top, 800, 900);
        return scroll;
      };

      it('should show the top of the list after the page changes', async () => {
        const scroll = openScrolled(-700);

        component.onPageChange({ first: 20, rows: 20 });
        fixture.detectChanges();
        await fixture.whenStable();

        expect(scroll).toHaveBeenCalledExactlyOnceWith({ block: 'start' });
      });

      it('should wait for the new rows before moving', async () => {
        const scroll = openScrolled(-700);
        const reply = new Subject<PageResponse<Transaction>>();
        mockTransactionApi.getTransactions.mockReturnValue(reply);

        component.onPageChange({ first: 20, rows: 20 });
        fixture.detectChanges();
        await fixture.whenStable();
        expect(scroll).not.toHaveBeenCalled();

        reply.next({
          content: [row(2)],
          page: { totalElements: 60, totalPages: 3, number: 1, size: 20 },
        });
        fixture.detectChanges();
        await fixture.whenStable();
        expect(scroll).toHaveBeenCalledTimes(1);
      });

      it('should stay put when the top of the list is already in view', async () => {
        const scroll = openScrolled(300);

        component.onPageChange({ first: 20, rows: 20 });
        fixture.detectChanges();
        await fixture.whenStable();

        expect(scroll).not.toHaveBeenCalled();
      });

      it('should not move when the list reloads after a change', async () => {
        const scroll = openScrolled(-700);

        component.onImportComplete();
        fixture.detectChanges();
        await fixture.whenStable();

        expect(scroll).not.toHaveBeenCalled();
      });
    });

    describe('selection and the side panel', () => {
      it('should clear the selection whenever a new page of results is loaded', () => {
        openAt({}, [row(1), row(2)]);
        component.onSelectionChange([1, 2]);
        expect(component.selectedIds()).toEqual([1, 2]);

        component.onSortChange('amount,desc');
        fixture.detectChanges();

        expect(component.selectedIds()).toEqual([]);
      });

      it('should only select rows of the loaded page', () => {
        openAt({}, [row(1), row(2)]);

        component.onSelectionChange([2, 999]);

        expect(component.selectedIds()).toEqual([2]);
      });

      it('should open bulk mode for two or more selected rows and single mode for one', () => {
        openAt({}, [row(1), row(2)]);

        component.onSelectionChange([1, 2]);
        component.onEditMore();

        expect(component.panelMode()).toBe('bulk');

        component.onSelectionChange([1]);
        component.onEditMore();

        expect(component.panelMode()).toBe('single');
        expect(component.selectedTransaction()?.id).toBe(1);
      });

      it('should close bulk mode when the selection is cleared', () => {
        openAt({}, [row(1), row(2)]);
        component.onSelectionChange([1, 2]);
        component.onEditMore();

        component.onSelectionChange([]);

        expect(component.panelMode()).toBe('closed');
      });

      it('should keep the panel open on the refreshed row after saving an edit', () => {
        openAt({}, [row(1, { description: 'OLD' })]);
        component.openEditDialog(row(1, { description: 'OLD' }));
        mockTransactionApi.updateTransaction.mockReturnValue(of(1));
        mockTransactionApi.getTransactions.mockReturnValue(
          of({
            content: [row(1, { description: 'NEW' })],
            page: { totalElements: 1, totalPages: 1, number: 0, size: 20 },
          }),
        );

        component.onSave({
          request: {
            id: 1,
            accountId: 1,
            amount: 10,
            transactionDate: '2026-10-15',
            description: 'NEW',
            type: 'EXPENSE',
            categoryId: 5,
          } as TransactionUpdateRequest,
          tagIds: [],
        });

        expect(component.panelMode()).toBe('single');
        expect(component.selectedTransaction()?.description).toBe('NEW');
      });

      it('should close the panel when the edited row is no longer on the page', () => {
        openAt({}, [row(1)]);
        component.openEditDialog(row(1));
        mockTransactionApi.getTransactions.mockReturnValue(
          of({ content: [], page: { totalElements: 0, totalPages: 0, number: 0, size: 20 } }),
        );

        component.loadTransactions();

        expect(component.panelMode()).toBe('closed');
      });
    });

    describe('bulk apply', () => {
      it('should name what changed on success and clear the selection', () => {
        openAt({}, [row(1), row(2)]);
        component.onSelectionChange([1, 2]);
        mockTransactionApi.bulkUpdateTransactions.mockReturnValue(of(2));

        component.onBulkSave({
          updateCategory: true,
          category: { id: 9, name: 'Fuel' } as Category,
          updateMerchant: false,
          updateDescription: false,
        });

        expect(mockToast.success).toHaveBeenCalledWith('Set category on 2 transactions');
        expect(component.selectedIds()).toEqual([]);
      });

      it('should keep the selection so the user can retry when the bulk update fails', () => {
        openAt({}, [row(1), row(2)]);
        component.onSelectionChange([1, 2]);
        mockTransactionApi.bulkUpdateTransactions.mockReturnValue(
          throwError(() => ({ error: { detail: 'boom' } })),
        );

        component.onBulkSave({
          updateCategory: true,
          category: { id: 9, name: 'Fuel' } as Category,
          updateMerchant: false,
          updateDescription: false,
        });

        expect(mockToast.error).toHaveBeenCalledWith('boom');
        expect(component.selectedIds()).toEqual([1, 2]);
        expect(mockToast.success).not.toHaveBeenCalled();
      });
    });

    describe('default period and the URL', () => {
      it('should keep All time across a refresh when the URL says period=all', () => {
        openAt({ page: '2', period: 'all' });

        expect(component.state().filter.startDate).toBeUndefined();
        expect(component.state().page).toBe(2);
      });

      it('should apply This month to a URL with only paging, such as an older bookmark', () => {
        openAt({ page: '2' });

        expect(component.state().filter.startDate).toBeDefined();
      });

      it('should apply This month again when the sidebar link navigates to a bare /transactions', () => {
        const queryParams = new BehaviorSubject<Params>({});
        mockActivatedRoute.queryParams = queryParams;
        openAt({});
        component.onFilterChange({});
        expect(component.state().filter.startDate).toBeUndefined();

        queryParams.next({});

        expect(component.state().filter.startDate).toBeDefined();
      });
    });

    describe('unsaved edits', () => {
      const dirtyEditForm = (): void => {
        fixture.detectChanges();
        const form = fixture.debugElement.query(By.directive(TransactionEditFormComponent))
          .componentInstance as TransactionEditFormComponent;
        form.form.markAsDirty();
      };

      it('should ask before leaving the page only while there are unsaved edits', async () => {
        openAt({}, [row(1)]);
        component.openEditDialog(row(1));
        const clean = await component.canLeave();
        dirtyEditForm();
        const kept = component.canLeave();
        mockConfirmationService.confirm.mock.calls[0][0].reject!();

        expect(clean).toBe(true);
        expect(await kept).toBe(false);
        expect(mockConfirmationService.confirm).toHaveBeenCalledTimes(1);
      });

      it('should ask before closing the bulk panel with unsaved choices', () => {
        openAt({}, [row(1), row(2)]);
        component.selectedTransactions.set([row(1), row(2)]);
        component.onEditMore();
        fixture.detectChanges();
        const bulk = fixture.debugElement.query(By.directive(TransactionBulkFormComponent))
          .componentInstance as TransactionBulkFormComponent;
        bulk.form.markAsDirty();

        component.onPanelClose();

        expect(mockConfirmationService.confirm).toHaveBeenCalledTimes(1);
        expect(component.panelMode()).toBe('bulk');
      });

      it('should ask before switching rows while the form has unsaved changes', () => {
        openAt({}, [row(1), row(2)]);
        component.openEditDialog(row(1));
        dirtyEditForm();

        component.openEditDialog(row(2));

        expect(mockConfirmationService.confirm).toHaveBeenCalledTimes(1);
        expect(component.selectedTransaction()?.id).toBe(1);

        mockConfirmationService.confirm.mock.calls[0][0].accept!();

        expect(component.selectedTransaction()?.id).toBe(2);
      });

      it('should switch rows without asking when the form is untouched', () => {
        openAt({}, [row(1), row(2)]);
        component.openEditDialog(row(1));
        fixture.detectChanges();

        component.openEditDialog(row(2));

        expect(mockConfirmationService.confirm).not.toHaveBeenCalled();
        expect(component.selectedTransaction()?.id).toBe(2);
      });

      it('should not ask to discard once the edits have been saved', () => {
        openAt({}, [row(1)]);
        component.openEditDialog(row(1));
        dirtyEditForm();
        mockTransactionApi.updateTransaction.mockReturnValue(of(1));

        component.onSave({
          request: {
            id: 1,
            accountId: 1,
            amount: 10,
            transactionDate: '2026-10-15',
            description: 'test',
            type: 'EXPENSE',
            categoryId: 5,
          } as TransactionUpdateRequest,
          tagIds: [],
        });
        component.onPanelClose();

        expect(mockConfirmationService.confirm).not.toHaveBeenCalled();
        expect(component.panelMode()).toBe('closed');
      });

      it('should ask before Edit more replaces a dirty single form with the bulk form', () => {
        openAt({}, [row(1), row(2)]);
        component.openEditDialog(row(1));
        dirtyEditForm();
        component.onSelectionChange([1, 2]);

        component.onEditMore();

        expect(mockConfirmationService.confirm).toHaveBeenCalledTimes(1);
        expect(component.panelMode()).toBe('single');

        mockConfirmationService.confirm.mock.calls[0][0].accept!();

        expect(component.panelMode()).toBe('bulk');
      });
    });

    describe('floating bulk bar spacing', () => {
      it('should leave room under the list while rows are selected so the bar never hides the last row', () => {
        openAt({}, [row(1), row(2)]);
        const listColumn = (): HTMLElement =>
          fixture.nativeElement.querySelector('app-transaction-list').parentElement;
        expect(listColumn().className).not.toContain('pb-24');

        component.onSelectionChange([1]);
        fixture.detectChanges();

        expect(listColumn().className).toContain('pb-24');
      });
    });

    describe('bulk mode panel', () => {
      const openBulk = (rows: Transaction[]): void => {
        openAt({}, rows);
        component.onSelectionChange(rows.map((r) => r.id));
        component.onEditMore();
        fixture.detectChanges();
      };
      const panelButton = (name: RegExp): HTMLButtonElement | undefined =>
        Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('aside button')).find(
          (b) => name.test((b.textContent ?? '').trim() || (b.getAttribute('aria-label') ?? '')),
        );

      it('should hide the floating bar while a panel is open, so it never covers the panel footer', () => {
        openBulk([row(1), row(2)]);

        expect(component.panelMode()).toBe('bulk');
        expect(
          fixture.nativeElement.querySelector('app-transaction-bulk-bar [role="region"]'),
        ).toBeNull();
      });

      it('should offer Mark as transfer and Clear selection inside the bulk panel', () => {
        openBulk([row(1), row(2)]);
        mockTransactionApi.markAsTransfer.mockReturnValue(of(undefined));

        panelButton(/^Mark as transfer/)?.click();

        expect(mockTransactionApi.markAsTransfer).toHaveBeenCalledWith([1, 2]);

        openBulk([row(1), row(2)]);
        panelButton(/^Clear selection/)?.click();
        fixture.detectChanges();

        expect(component.selectedIds()).toEqual([]);
        expect(component.panelMode()).toBe('closed');
      });

      it('should offer Unmark as transfer when every selected row is a transfer', () => {
        openBulk([row(1, { type: 'TRANSFER' as never }), row(2, { type: 'TRANSFER' as never })]);

        expect(panelButton(/^Unmark as transfer/)).toBeTruthy();
        expect(panelButton(/^Mark as transfer/)).toBeUndefined();
      });

      it('should show the net total of the selection, ignoring transfers', () => {
        openBulk([
          row(1, { type: 'INCOME' as never, amount: 100 }),
          row(2, { type: 'EXPENSE' as never, amount: 30 }),
          row(3, { type: 'TRANSFER' as never, amount: 500 }),
        ]);

        expect(
          fixture.nativeElement.querySelector('[data-testid="selection-net"]').textContent,
        ).toContain('+$70.00');
      });
    });

    describe('create a rule from a transaction (PF-900)', () => {
      const streaming = { id: 9, name: 'Streaming' } as Category;
      const groups: CategoryGroup[] = [
        { parent: { id: 8, name: 'Entertainment' } as Category, items: [streaming] },
      ];
      const netflix = (): Transaction =>
        row(1, { description: 'NETFLIX.COM 866-579', category: null as never });
      const shell = (): Transaction =>
        row(2, { description: 'SHELL OIL 57444', category: null as never });

      const before = { width: window.innerWidth, height: window.innerHeight };
      beforeEach(async () => {
        const { page } = await import('vitest/browser');
        await page.viewport(1024, 768);
      });
      afterEach(async () => {
        const { page } = await import('vitest/browser');
        await page.viewport(before.width, before.height);
      });

      const open = (): void => {
        mockCategoryApi.getGroupedCategories.mockReturnValue(of(groups));
        openAt({ categoryName: 'null' }, [netflix(), shell()]);
      };
      const settle = async (): Promise<void> => {
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
      };
      const q = <T extends HTMLElement>(selector: string): T | null =>
        fixture.nativeElement.querySelector(selector);
      const buttonNamed = (scope: string, name: string): HTMLButtonElement | undefined =>
        Array.from<HTMLButtonElement>(
          fixture.nativeElement.querySelectorAll(`${scope} button`),
        ).find((b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').trim() === name);
      const rowAction = (description: string): HTMLButtonElement => {
        const row = component.transactions().find((t) => t.description === description)!;
        component.onSelectionChange([row.id]);
        fixture.detectChanges();
        return buttonNamed('app-transaction-grid-toolbar', 'Create rule')!;
      };
      const keyword = (): HTMLInputElement => q<HTMLInputElement>('aside #rule-keywords')!;
      const ruleForm = (): RuleEditFormComponent =>
        fixture.debugElement.query(By.directive(RuleEditFormComponent))
          .componentInstance as RuleEditFormComponent;
      const typeKeyword = (value: string): void => {
        keyword().value = value;
        keyword().dispatchEvent(new Event('input'));
        fixture.detectChanges();
      };

      it('should open the panel in rule mode from the toolbar for one ticked row, keyword prefilled from the description', async () => {
        open();
        component.onSelectionChange([1]);

        rowAction('NETFLIX.COM 866-579').click();
        await settle();

        expect(component.panelMode()).toBe('rule');
        expect(q('aside h2')?.textContent?.trim()).toBe('Create rule');
        expect(keyword().value).toBe('NETFLIX.COM');
        expect(buttonNamed('aside', ADD_RULE_ONLY)).toBeTruthy();
        expect(fixture.debugElement.query(By.directive(TransactionEditFormComponent))).toBeNull();
        expect(component.selectedIds()).toEqual([1]);
        expect(q('app-transaction-list')).not.toBeNull();
        expect(q('app-rule-match-list')).not.toBeNull();
        expect(mockCategoryApi.getGroupedCategories).toHaveBeenCalled();
      });

      it("should open rule mode from the edit panel with that transaction's description", async () => {
        open();
        component.openEditDialog(netflix());
        await settle();

        buttonNamed('aside', 'Create rule from this transaction')!.click();
        await settle();

        expect(component.panelMode()).toBe('rule');
        expect(keyword().value).toBe('NETFLIX.COM');
        expect(fixture.debugElement.query(By.directive(TransactionEditFormComponent))).toBeNull();
      });

      it('should start with an empty keyword for several selected, listing them as context', async () => {
        open();
        component.onSelectionChange([1, 2]);
        fixture.detectChanges();

        buttonNamed('app-transaction-grid-toolbar', 'Create rule')!.click();
        await settle();

        expect(component.panelMode()).toBe('rule');
        expect(keyword().value).toBe('');
        const context = q('app-rule-match-list [aria-label="Selected transactions"]');
        expect(context?.textContent).toContain('NETFLIX.COM 866-579');
        expect(context?.textContent).toContain('SHELL OIL 57444');
        expect(component.selectedIds()).toEqual([1, 2]);
      });

      it('should prefill the keyword from the one selected row when the bulk bar starts a rule', async () => {
        open();
        component.onSelectionChange([2]);
        fixture.detectChanges();

        buttonNamed('app-transaction-grid-toolbar', 'Create rule')!.click();
        await settle();

        expect(component.panelMode()).toBe('rule');
        expect(keyword().value).toBe('SHELL OIL');
        expect(component.selectedIds()).toEqual([2]);
      });

      describe('choosing the kind of rule (PF-931)', () => {
        const kroger = { id: 12, name: 'Kroger' } as Merchant;
        const merchantForm = (): MerchantRuleEditFormComponent =>
          fixture.debugElement.query(By.directive(MerchantRuleEditFormComponent))
            .componentInstance as MerchantRuleEditFormComponent;
        const chosenKind = (): string | undefined =>
          Array.from<HTMLInputElement>(
            fixture.nativeElement.querySelectorAll('app-rule-kind-chooser input[type="radio"]'),
          )
            .find((r) => r.checked)
            ?.parentElement?.textContent?.trim();
        const choose = async (label: string): Promise<void> => {
          Array.from<HTMLInputElement>(
            fixture.nativeElement.querySelectorAll('app-rule-kind-chooser input[type="radio"]'),
          )
            .find((r) => r.parentElement?.textContent?.trim() === label)!
            .click();
          await settle();
        };
        const startRule = async (): Promise<void> => {
          open();
          rowAction('NETFLIX.COM 866-579').click();
          await settle();
        };

        beforeEach(() => {
          mockMerchantApi.getMerchants.mockReturnValue(
            of({
              content: [kroger],
              page: { totalElements: 1, totalPages: 1, number: 0, size: 2000 },
            }),
          );
        });

        it('should start as a category rule, with the category form and Category rule chosen', async () => {
          await startRule();

          expect(chosenKind()).toBe('Category rule');
          expect(component.rules.kind()).toBe('category');
          expect(q('app-rule-edit-form')).not.toBeNull();
          expect(q('app-merchant-rule-edit-form')).toBeNull();
        });

        it('should show the merchant rule form when Merchant rule is chosen, loading the merchants once', async () => {
          await startRule();

          await choose('Merchant rule');

          expect(chosenKind()).toBe('Merchant rule');
          expect(q('app-merchant-rule-edit-form')).not.toBeNull();
          expect(q('app-rule-edit-form')).toBeNull();
          expect(mockMerchantApi.getMerchants).toHaveBeenCalledTimes(1);

          await choose('Category rule');
          await choose('Merchant rule');

          expect(mockMerchantApi.getMerchants).toHaveBeenCalledTimes(1);
        });

        it('should keep the keyword when switching, asking first because it was typed', async () => {
          mockConfirmationService.confirm.mockImplementation((c: Confirmation) => c.accept?.());
          await startRule();
          typeKeyword('NETFLIX');

          await choose('Merchant rule');

          expect(mockConfirmationService.confirm).toHaveBeenCalledTimes(1);
          expect(keyword().value).toBe('NETFLIX');
        });

        it('should stay on the current kind when the owner keeps editing', async () => {
          mockConfirmationService.confirm.mockImplementation((c: Confirmation) => c.reject?.());
          await startRule();
          typeKeyword('NETFLIX');

          await choose('Merchant rule');

          expect(component.rules.kind()).toBe('category');
          expect(chosenKind()).toBe('Category rule');
          expect(keyword().value).toBe('NETFLIX');
        });

        it('should switch without asking when nothing was typed', async () => {
          await startRule();

          await choose('Merchant rule');

          expect(mockConfirmationService.confirm).not.toHaveBeenCalled();
          expect(keyword().value).toBe('NETFLIX.COM');
        });

        it('should store a merchant rule only, and say nothing changed, when saved with nothing ticked', async () => {
          await startRule();
          await choose('Merchant rule');
          typeKeyword('KROGER');
          merchantForm().form.controls.merchant.setValue(kroger);

          buttonNamed('aside', ADD_RULE_ONLY)!.click();
          await settle();

          expect(mockMerchantRuleApi.createRule).toHaveBeenCalledWith({
            keywords: ['KROGER'],
            matchType: 'OR',
            merchantId: 12,
            priority: 0,
            minAmount: null,
            maxAmount: null,
          });
          expect(mockRuleApi.createRule).not.toHaveBeenCalled();
          expect(mockToast.success).toHaveBeenCalledWith('Rule added, no transactions changed');
          expect(component.panelMode()).toBe('closed');
        });

        it('should keep the panel open with the error when a merchant rule fails to save', async () => {
          mockMerchantRuleApi.createRule.mockReturnValue(
            throwError(() => ({ status: 400, error: { detail: 'That rule already exists.' } })),
          );
          await startRule();
          await choose('Merchant rule');
          typeKeyword('KROGER');
          merchantForm().form.controls.merchant.setValue(kroger);

          buttonNamed('aside', ADD_RULE_ONLY)!.click();
          await settle();

          expect(component.panelMode()).toBe('rule');
          expect(q('aside [role="alert"]')?.textContent).toContain('That rule already exists.');
        });

        it('should start every new rule as a category rule again', async () => {
          await startRule();
          await choose('Merchant rule');
          component.closePanel();
          await settle();

          rowAction('NETFLIX.COM 866-579').click();
          await settle();

          expect(component.rules.kind()).toBe('category');
        });
      });

      describe('applying a merchant rule (PF-932)', () => {
        const kroger = { id: 12, name: 'Kroger' } as Merchant;
        const result: MerchantRuleApplyResult = {
          ruleId: 88,
          merchantId: 12,
          changes: [
            { transactionId: 4, previousMerchantId: null },
            { transactionId: 5, previousMerchantId: 3 },
          ],
        };
        const merchantForm = (): MerchantRuleEditFormComponent =>
          fixture.debugElement.query(By.directive(MerchantRuleEditFormComponent))
            .componentInstance as MerchantRuleEditFormComponent;
        const startMerchantRule = async (): Promise<void> => {
          mockMerchantApi.getMerchants.mockReturnValue(
            of({
              content: [kroger],
              page: { totalElements: 1, totalPages: 1, number: 0, size: 2000 },
            }),
          );
          open();
          rowAction('NETFLIX.COM 866-579').click();
          await settle();
          Array.from<HTMLInputElement>(
            fixture.nativeElement.querySelectorAll('app-rule-kind-chooser input[type="radio"]'),
          )
            .find((r) => r.parentElement?.textContent?.trim() === 'Merchant rule')!
            .click();
          await settle();
          typeKeyword('KROGER');
          merchantForm().form.controls.merchant.setValue(kroger);
        };

        it('should pass the chosen merchant on, so rows that change can say what they become', async () => {
          await startMerchantRule();

          expect(component.rules.becomes()).toBe('Kroger');
        });

        it('should count the ticked matches in the save button for a merchant rule too', async () => {
          await startMerchantRule();

          component.rules.selectMatches([4, 5]);
          await settle();

          expect(buttonNamed('aside', 'Add rule and update 2 transactions')).toBeTruthy();
        });

        it('should create the merchant rule and apply it to the ticked matches, then close, refresh and offer Undo', async () => {
          await startMerchantRule();
          component.rules.selectMatches([4, 5]);
          await settle();
          mockMerchantRuleApi.createAndApply.mockReturnValue(of(result));
          const loadsBefore = listLoads().length;

          buttonNamed('aside', 'Add rule and update 2 transactions')!.click();
          await settle();

          expect(mockMerchantRuleApi.createAndApply).toHaveBeenCalledWith({
            rule: {
              keywords: ['KROGER'],
              matchType: 'OR',
              merchantId: 12,
              priority: 0,
              minAmount: null,
              maxAmount: null,
            },
            transactionIds: [4, 5],
          });
          expect(mockMerchantRuleApi.createRule).not.toHaveBeenCalled();
          expect(component.panelMode()).toBe('closed');
          expect(listLoads().length).toBe(loadsBefore + 1);
          expect(component.rules.undoMessage()).toBe('Rule added. 2 transactions updated.');
        });

        it('should keep the panel open with the error when applying a merchant rule fails', async () => {
          await startMerchantRule();
          component.rules.selectMatches([4]);
          await settle();
          mockMerchantRuleApi.createAndApply.mockReturnValue(
            throwError(() => ({ status: 403, error: { detail: 'Access denied to transaction' } })),
          );

          buttonNamed('aside', 'Add rule and update 1 transaction')!.click();
          await settle();

          expect(component.panelMode()).toBe('rule');
          expect(q('aside [role="alert"]')?.textContent).toContain('Access denied to transaction');
          expect(component.rules.undoMessage()).toBeNull();
        });

        it('should undo a merchant apply from the toast by sending the merchant result back', async () => {
          await startMerchantRule();
          component.rules.selectMatches([4, 5]);
          await settle();
          mockMerchantRuleApi.createAndApply.mockReturnValue(of(result));
          buttonNamed('aside', 'Add rule and update 2 transactions')!.click();
          await settle();
          mockRuleApplicationApi.undo.mockReturnValue(
            of({
              restoredCount: 2,
              skippedTransactionIds: [],
              categoryRuleDeleted: false,
              merchantRuleDeleted: true,
            }),
          );

          component.rules.undo();
          await settle();

          expect(mockRuleApplicationApi.undo).toHaveBeenCalledWith({ merchant: result });
          expect(mockToast.success).toHaveBeenCalledWith('Rule undone. 2 transactions restored.');
        });
      });

      describe('creating a merchant on the spot (PF-933)', () => {
        const kroger = { id: 12, name: 'Kroger' } as Merchant;
        const brandNew = { id: -1, name: 'Brand New' } as Merchant;
        const merchantForm = (): MerchantRuleEditFormComponent =>
          fixture.debugElement.query(By.directive(MerchantRuleEditFormComponent))
            .componentInstance as MerchantRuleEditFormComponent;
        const startMerchantRule = async (): Promise<void> => {
          mockMerchantApi.getMerchants.mockReturnValue(
            of({
              content: [kroger],
              page: { totalElements: 1, totalPages: 1, number: 0, size: 2000 },
            }),
          );
          open();
          rowAction('NETFLIX.COM 866-579').click();
          await settle();
          Array.from<HTMLInputElement>(
            fixture.nativeElement.querySelectorAll('app-rule-kind-chooser input[type="radio"]'),
          )
            .find((r) => r.parentElement?.textContent?.trim() === 'Merchant rule')!
            .click();
          await settle();
          typeKeyword('KROGER');
          merchantForm().form.controls.merchant.setValue(brandNew);
        };

        it('should create the rule and the new merchant in one step, even with nothing ticked', async () => {
          await startMerchantRule();
          mockMerchantRuleApi.createAndApply.mockReturnValue(
            of({ ruleId: 88, merchantId: 31, changes: [] }),
          );

          buttonNamed('aside', ADD_RULE_ONLY)!.click();
          await settle();

          expect(mockMerchantRuleApi.createAndApply).toHaveBeenCalledWith({
            rule: {
              keywords: ['KROGER'],
              matchType: 'OR',
              priority: 0,
              minAmount: null,
              maxAmount: null,
              newMerchantName: 'Brand New',
            },
            transactionIds: [],
          });
          expect(mockMerchantRuleApi.createRule).not.toHaveBeenCalled();
          expect(mockToast.success).toHaveBeenCalledWith('Rule added, no transactions changed');
          expect(component.panelMode()).toBe('closed');
        });

        it('should send the ticked matches along with the new merchant name', async () => {
          await startMerchantRule();
          component.rules.selectMatches([4, 5]);
          await settle();
          mockMerchantRuleApi.createAndApply.mockReturnValue(
            of({
              ruleId: 88,
              merchantId: 31,
              changes: [
                { transactionId: 4, previousMerchantId: null },
                { transactionId: 5, previousMerchantId: null },
              ],
            }),
          );

          buttonNamed('aside', 'Add rule and update 2 transactions')!.click();
          await settle();

          expect(mockMerchantRuleApi.createAndApply).toHaveBeenCalledWith(
            expect.objectContaining({ transactionIds: [4, 5] }),
          );
          expect(component.rules.undoMessage()).toBe('Rule added. 2 transactions updated.');
        });

        it('should keep the panel open with the error when saving fails, creating nothing', async () => {
          await startMerchantRule();
          mockMerchantRuleApi.createAndApply.mockReturnValue(
            throwError(() => ({ status: 400, error: { detail: 'Merchant name is too long.' } })),
          );

          buttonNamed('aside', ADD_RULE_ONLY)!.click();
          await settle();

          expect(component.panelMode()).toBe('rule');
          expect(q('aside [role="alert"]')?.textContent).toContain('Merchant name is too long.');
          expect(component.rules.undoMessage()).toBeNull();
        });

        it('should load the merchants again next time, since a new one now exists', async () => {
          await startMerchantRule();
          mockMerchantRuleApi.createAndApply.mockReturnValue(
            of({ ruleId: 88, merchantId: 31, changes: [] }),
          );
          buttonNamed('aside', ADD_RULE_ONLY)!.click();
          await settle();
          expect(mockMerchantApi.getMerchants).toHaveBeenCalledTimes(1);

          await startMerchantRule();

          expect(mockMerchantApi.getMerchants).toHaveBeenCalledTimes(2);
        });
      });

      describe('both kinds of rule together (PF-934)', () => {
        const kroger = { id: 12, name: 'Kroger' } as Merchant;
        const categoryResult: CategoryRuleApplyResult = {
          ruleId: 77,
          categoryId: 9,
          changes: [
            { transactionId: 1, previousCategoryId: null },
            { transactionId: 2, previousCategoryId: 3 },
          ],
          skippedTransactionIds: [],
        };
        const merchantResult: MerchantRuleApplyResult = {
          ruleId: 88,
          merchantId: 12,
          changes: [
            { transactionId: 2, previousMerchantId: null },
            { transactionId: 3, previousMerchantId: null },
          ],
        };
        const picker = (): MerchantPickerComponent =>
          fixture.debugElement.query(By.directive(MerchantPickerComponent))
            .componentInstance as MerchantPickerComponent;
        const startBoth = async (): Promise<void> => {
          mockMerchantApi.getMerchants.mockReturnValue(
            of({
              content: [kroger],
              page: { totalElements: 1, totalPages: 1, number: 0, size: 2000 },
            }),
          );
          open();
          rowAction('NETFLIX.COM 866-579').click();
          await settle();
          Array.from<HTMLInputElement>(
            fixture.nativeElement.querySelectorAll('app-rule-kind-chooser input[type="radio"]'),
          )
            .find((r) => r.parentElement?.textContent?.trim() === 'Both')!
            .click();
          await settle();
          typeKeyword('TACO');
          ruleForm().form.controls.category.setValue(streaming);
          picker().value.set(kroger);
          await settle();
        };
        const saveBoth = async (label: string): Promise<void> => {
          buttonNamed('aside', label)!.click();
          await settle();
        };

        it('should offer Both and show one keyword form, a merchant field and a preview for each kind', async () => {
          await startBoth();

          expect(component.rules.kind()).toBe('both');
          expect(q('app-rule-edit-form')).not.toBeNull();
          expect(q('app-merchant-picker')).not.toBeNull();
          expect(q('app-merchant-rule-edit-form')).toBeNull();
          expect(fixture.nativeElement.querySelectorAll('app-rule-match-list').length).toBe(2);
        });

        it('should preview the merchant side with the shared keyword and the chosen merchant', async () => {
          await startBoth();

          expect(component.rules.bothMerchantDraft()).toEqual(
            expect.objectContaining({ keywords: ['TACO'], merchantId: 12 }),
          );
        });

        it('should count each affected transaction once across both kinds in the save button', async () => {
          await startBoth();

          component.rules.selectMatches([1, 2, 3]);
          component.rules.selectMerchantMatches([2, 3, 4]);
          await settle();

          expect(buttonNamed('aside', 'Add rule and update 4 transactions')).toBeTruthy();
        });

        it('should create both rules and apply each to its own ticked rows in one save, then offer one Undo', async () => {
          await startBoth();
          component.rules.selectMatches([1, 2]);
          component.rules.selectMerchantMatches([2, 3]);
          await settle();
          mockRuleApplicationApi.createBothAndApply.mockReturnValue(
            of({ category: categoryResult, merchant: merchantResult }),
          );
          const loadsBefore = listLoads().length;

          await saveBoth('Add rule and update 3 transactions');

          expect(mockRuleApplicationApi.createBothAndApply).toHaveBeenCalledWith({
            category: {
              rule: {
                keywords: ['TACO'],
                matchType: 'OR',
                categoryId: 9,
                priority: 0,
                minAmount: null,
                maxAmount: null,
              },
              transactionIds: [1, 2],
            },
            merchant: {
              rule: {
                keywords: ['TACO'],
                matchType: 'OR',
                merchantId: 12,
                priority: 0,
                minAmount: null,
                maxAmount: null,
              },
              transactionIds: [2, 3],
            },
          });
          expect(mockRuleApi.createRule).not.toHaveBeenCalled();
          expect(component.panelMode()).toBe('closed');
          expect(listLoads().length).toBe(loadsBefore + 1);
          expect(component.rules.undoMessage()).toBe(
            'Rules added. 2 transactions categorized, 2 given a merchant.',
          );
        });

        it('should send a new merchant name when the Create option is chosen', async () => {
          await startBoth();
          picker().value.set({ id: -1, name: 'Brand New' } as Merchant);
          await settle();
          mockRuleApplicationApi.createBothAndApply.mockReturnValue(
            of({
              category: { ...categoryResult, changes: [] },
              merchant: { ...merchantResult, changes: [] },
            }),
          );

          await saveBoth(ADD_RULE_ONLY);

          const sent = mockRuleApplicationApi.createBothAndApply.mock.calls[0][0];
          expect(sent.merchant.rule.newMerchantName).toBe('Brand New');
          expect(sent.merchant.rule.merchantId).toBeUndefined();
        });

        it('should ask for a merchant, creating nothing, when none is chosen', async () => {
          await startBoth();
          picker().value.set(null);
          await settle();

          await saveBoth(ADD_RULE_ONLY);

          expect(mockRuleApplicationApi.createBothAndApply).not.toHaveBeenCalled();
          expect(q('aside')?.textContent).toContain('Choose a merchant.');
          expect(component.panelMode()).toBe('rule');
        });

        it('should say nothing changed, with no Undo, when neither kind changed a row', async () => {
          await startBoth();
          mockRuleApplicationApi.createBothAndApply.mockReturnValue(
            of({
              category: { ...categoryResult, changes: [] },
              merchant: { ...merchantResult, changes: [] },
            }),
          );

          await saveBoth(ADD_RULE_ONLY);

          expect(mockToast.success).toHaveBeenCalledWith('Rules added, no transactions changed');
          expect(component.rules.undoMessage()).toBeNull();
        });

        it('should keep the panel open with the error when the combined save fails', async () => {
          await startBoth();
          component.rules.selectMatches([1]);
          await settle();
          mockRuleApplicationApi.createBothAndApply.mockReturnValue(
            throwError(() => ({ status: 403, error: { detail: 'Access denied to transaction' } })),
          );
          const loadsBefore = listLoads().length;

          await saveBoth('Add rule and update 1 transaction');

          expect(component.panelMode()).toBe('rule');
          expect(q('aside [role="alert"]')?.textContent).toContain('Access denied to transaction');
          expect(listLoads().length).toBe(loadsBefore);
          expect(component.rules.undoMessage()).toBeNull();
        });

        it('should undo both kinds with one Undo, sending both results back', async () => {
          await startBoth();
          component.rules.selectMatches([1, 2]);
          component.rules.selectMerchantMatches([2, 3]);
          await settle();
          mockRuleApplicationApi.createBothAndApply.mockReturnValue(
            of({ category: categoryResult, merchant: merchantResult }),
          );
          await saveBoth('Add rule and update 3 transactions');
          mockRuleApplicationApi.undo.mockReturnValue(
            of({
              restoredCount: 3,
              skippedTransactionIds: [],
              categoryRuleDeleted: true,
              merchantRuleDeleted: true,
            }),
          );

          component.rules.undo();
          await settle();

          expect(mockRuleApplicationApi.undo).toHaveBeenCalledWith({
            category: categoryResult,
            merchant: merchantResult,
          });
          expect(mockToast.success).toHaveBeenCalledWith('Rule undone. 3 transactions restored.');
        });

        it('should keep the keyword when switching to Both from another kind', async () => {
          mockConfirmationService.confirm.mockImplementation((c: Confirmation) => c.accept?.());
          mockMerchantApi.getMerchants.mockReturnValue(
            of({
              content: [kroger],
              page: { totalElements: 1, totalPages: 1, number: 0, size: 2000 },
            }),
          );
          open();
          rowAction('NETFLIX.COM 866-579').click();
          await settle();
          typeKeyword('TACO');

          Array.from<HTMLInputElement>(
            fixture.nativeElement.querySelectorAll('app-rule-kind-chooser input[type="radio"]'),
          )
            .find((r) => r.parentElement?.textContent?.trim() === 'Both')!
            .click();
          await settle();

          expect(keyword().value).toBe('TACO');
        });
      });

      describe('suggested keywords (PF-929, PF-930)', () => {
        it('should trim a store number and location off the keyword for one ticked row', async () => {
          open();
          component.transactions.set([
            row(11, { description: 'TACO BELL 041246 ROSWELL GA', category: null as never }),
          ]);
          fixture.detectChanges();
          component.onSelectionChange([11]);

          component.onCreateRuleFromSelection();
          await settle();

          expect(keyword().value).toBe('TACO BELL');
        });

        it('should start from the text several ticked rows share', async () => {
          open();
          component.transactions.set([
            row(11, { description: 'TACO BELL 041246', category: null as never }),
            row(12, { description: 'TACO BELL 041246 ROSWELL', category: null as never }),
            row(13, { description: 'TACO BELL 0412', category: null as never }),
          ]);
          fixture.detectChanges();
          component.onSelectionChange([11, 12, 13]);

          component.onCreateRuleFromSelection();
          await settle();

          expect(keyword().value).toBe('TACO BELL');
          expect(component.selectedIds()).toEqual([11, 12, 13]);
        });

        it('should leave the keyword empty, listing the rows as context, when they share nothing', async () => {
          open();
          component.onSelectionChange([1, 2]);

          component.onCreateRuleFromSelection();
          await settle();

          expect(keyword().value).toBe('');
          expect(q('app-rule-match-list [aria-label="Selected transactions"]')).not.toBeNull();
        });

        it('should trim the keyword when a rule is started from the edit panel too', async () => {
          open();
          component.openEditDialog(
            row(14, { description: 'ALDI 76012 WARNER ROBIN GA', category: null as never }),
          );
          await settle();

          buttonNamed('aside', 'Create rule from this transaction')!.click();
          await settle();

          expect(keyword().value).toBe('ALDI');
        });
      });

      describe('choosing which matches the rule changes (PF-926)', () => {
        it('should say the rule only will be added while no matches are ticked', async () => {
          open();
          component.onSelectionChange([1]);
          rowAction('NETFLIX.COM 866-579').click();

          await settle();

          expect(buttonNamed('aside', ADD_RULE_ONLY)).toBeTruthy();
        });

        it('should count the ticked matches in the save button, singular and plural', async () => {
          open();
          rowAction('NETFLIX.COM 866-579').click();
          await settle();

          component.rules.selectMatches([4, 5, 6]);
          await settle();

          expect(buttonNamed('aside', 'Add rule and update 3 transactions')).toBeTruthy();

          component.rules.selectMatches([4]);
          await settle();

          expect(buttonNamed('aside', 'Add rule and update 1 transaction')).toBeTruthy();
        });

        it('should pass the chosen category on, so rows that change can say what they become', async () => {
          open();
          rowAction('NETFLIX.COM 866-579').click();
          await settle();

          ruleForm().form.controls.category.setValue(streaming);
          await settle();

          expect(component.rules.becomes()).toBe(streaming.name);
        });

        it('should forget the ticks when the rule panel closes', async () => {
          open();
          rowAction('NETFLIX.COM 866-579').click();
          await settle();
          component.rules.selectMatches([4, 5]);

          component.closePanel();
          await settle();

          expect(component.rules.applyIds()).toEqual([]);
          expect(component.rules.becomes()).toBeNull();
        });
      });

      describe('saving applies the rule to the ticked matches (PF-927)', () => {
        const applied = (
          changes: { transactionId: number; previousCategoryId: number | null }[],
          skipped: number[] = [],
        ): CategoryRuleApplyResult => ({
          ruleId: 77,
          categoryId: 9,
          changes,
          skippedTransactionIds: skipped,
        });
        const fillRule = async (): Promise<void> => {
          open();
          rowAction('NETFLIX.COM 866-579').click();
          await settle();
          typeKeyword('NETFLIX');
          ruleForm().form.controls.category.setValue(streaming);
        };

        it('should create the rule and apply it to the ticked matches, then close and refresh the list', async () => {
          await fillRule();
          component.rules.selectMatches([4, 5]);
          await settle();
          mockRuleApi.createAndApply.mockReturnValue(
            of(
              applied([
                { transactionId: 4, previousCategoryId: null },
                { transactionId: 5, previousCategoryId: 3 },
              ]),
            ),
          );
          const stateBefore = component.state();
          const loadsBefore = listLoads().length;

          buttonNamed('aside', 'Add rule and update 2 transactions')!.click();
          await settle();

          expect(mockRuleApi.createAndApply).toHaveBeenCalledWith({
            rule: {
              keywords: ['NETFLIX'],
              matchType: 'OR',
              categoryId: 9,
              priority: 0,
              minAmount: null,
              maxAmount: null,
            },
            transactionIds: [4, 5],
          });
          expect(mockRuleApi.createRule).not.toHaveBeenCalled();
          expect(component.panelMode()).toBe('closed');
          expect(listLoads().length).toBe(loadsBefore + 1);
          expect(component.state()).toBe(stateBefore);
          expect(component.rules.undoMessage()).toBe('Rule added. 2 transactions updated.');
        });

        it('should say how many rows were updated, singular for one', async () => {
          await fillRule();
          component.rules.selectMatches([4]);
          await settle();
          mockRuleApi.createAndApply.mockReturnValue(
            of(applied([{ transactionId: 4, previousCategoryId: null }])),
          );

          buttonNamed('aside', 'Add rule and update 1 transaction')!.click();
          await settle();

          expect(component.rules.undoMessage()).toBe('Rule added. 1 transaction updated.');
        });

        it('should create only the rule, and say nothing changed, when nothing is ticked', async () => {
          await fillRule();
          component.rules.selectMatches([]);
          await settle();

          buttonNamed('aside', ADD_RULE_ONLY)!.click();
          await settle();

          expect(mockRuleApi.createRule).toHaveBeenCalledTimes(1);
          expect(mockRuleApi.createAndApply).not.toHaveBeenCalled();
          expect(mockToast.success).toHaveBeenCalledWith('Rule added, no transactions changed');
          expect(component.rules.undoMessage()).toBeNull();
        });

        it('should say nothing changed, with no Undo, when the apply changed no rows', async () => {
          await fillRule();
          component.rules.selectMatches([4]);
          await settle();
          mockRuleApi.createAndApply.mockReturnValue(of(applied([], [4])));

          buttonNamed('aside', 'Add rule and update 1 transaction')!.click();
          await settle();

          expect(mockToast.success).toHaveBeenCalledWith('Rule added, no transactions changed');
          expect(component.rules.undoMessage()).toBeNull();
        });

        it('should keep the panel open with the error and the form as typed when applying fails', async () => {
          await fillRule();
          component.rules.selectMatches([4]);
          await settle();
          mockRuleApi.createAndApply.mockReturnValue(
            throwError(() => ({ status: 403, error: { detail: 'Access denied to transaction' } })),
          );
          const loadsBefore = listLoads().length;

          buttonNamed('aside', 'Add rule and update 1 transaction')!.click();
          await settle();

          expect(component.panelMode()).toBe('rule');
          expect(keyword().value).toBe('NETFLIX');
          expect(q('aside [role="alert"]')?.textContent).toContain('Access denied to transaction');
          expect(listLoads().length).toBe(loadsBefore);
          expect(component.rules.undoMessage()).toBeNull();
        });
      });

      describe('undoing an applied rule (PF-928)', () => {
        const result: CategoryRuleApplyResult = {
          ruleId: 77,
          categoryId: 9,
          changes: [
            { transactionId: 4, previousCategoryId: null },
            { transactionId: 5, previousCategoryId: 3 },
          ],
          skippedTransactionIds: [],
        };
        const apply = async (): Promise<void> => {
          open();
          rowAction('NETFLIX.COM 866-579').click();
          await settle();
          typeKeyword('NETFLIX');
          ruleForm().form.controls.category.setValue(streaming);
          component.rules.selectMatches([4, 5]);
          await settle();
          mockRuleApi.createAndApply.mockReturnValue(of(result));
          buttonNamed('aside', 'Add rule and update 2 transactions')!.click();
          await settle();
        };
        const undoToast = (): HTMLElement | null => q('app-undo-toast [data-testid="undo-toast"]');

        it('should show an Undo toast with the message after the rule is applied', async () => {
          await apply();

          expect(undoToast()?.textContent).toContain('Rule added. 2 transactions updated.');
        });

        it('should undo from the toast: send the apply result back, refresh the list and say what was restored', async () => {
          await apply();
          mockRuleApplicationApi.undo.mockReturnValue(
            of({
              restoredCount: 2,
              skippedTransactionIds: [],
              categoryRuleDeleted: true,
              merchantRuleDeleted: false,
            }),
          );
          const loadsBefore = listLoads().length;

          q<HTMLButtonElement>('[data-testid="undo-button"]')!.click();
          await settle();

          expect(mockRuleApplicationApi.undo).toHaveBeenCalledWith({ category: result });
          expect(listLoads().length).toBe(loadsBefore + 1);
          expect(component.rules.undoMessage()).toBeNull();
          expect(undoToast()).toBeNull();
          expect(mockToast.success).toHaveBeenCalledWith('Rule undone. 2 transactions restored.');
        });

        it('should say how many rows changed since and were left alone', async () => {
          await apply();
          mockRuleApplicationApi.undo.mockReturnValue(
            of({
              restoredCount: 1,
              skippedTransactionIds: [5],
              categoryRuleDeleted: true,
              merchantRuleDeleted: false,
            }),
          );

          component.rules.undo();
          await settle();

          expect(mockToast.success).toHaveBeenCalledWith(
            'Rule undone. 1 transaction restored; 1 changed since and was left alone.',
          );
        });

        it('should say nothing was changed, and leave the list alone, when the undo fails', async () => {
          await apply();
          mockRuleApplicationApi.undo.mockReturnValue(throwError(() => new Error('boom')));
          const loadsBefore = listLoads().length;

          component.rules.undo();
          await settle();

          expect(mockToast.error).toHaveBeenCalledWith(
            'Could not undo the rule. Nothing was changed.',
          );
          expect(listLoads().length).toBe(loadsBefore);
        });

        it('should drop the Undo offer when the toast is dismissed', async () => {
          await apply();

          q<HTMLButtonElement>('[data-testid="undo-dismiss"]')!.click();
          await settle();

          expect(component.rules.undoMessage()).toBeNull();
          expect(undoToast()).toBeNull();
        });
      });

      describe('a description with commas', () => {
        const paypal = (): Transaction =>
          row(3, { description: 'PAYPAL *ACME, SAN JOSE CA', category: null as never });
        const openWithPaypal = (): void => {
          mockCategoryApi.getGroupedCategories.mockReturnValue(of(groups));
          openAt({ categoryName: 'null' }, [netflix(), paypal()]);
        };

        it("should prefill one keyword, the description's longest comma-free part, from a row", async () => {
          openWithPaypal();

          rowAction('PAYPAL *ACME, SAN JOSE CA').click();
          await settle();

          expect(keyword().value).toBe('PAYPAL *ACME');
          expect(component.rules.draft()?.keywords).toEqual(['PAYPAL *ACME']);
        });

        it('should prefill the same single keyword from the edit panel', async () => {
          openWithPaypal();
          component.openEditDialog(paypal());
          await settle();

          buttonNamed('aside', 'Create rule from this transaction')!.click();
          await settle();

          expect(keyword().value).toBe('PAYPAL *ACME');
        });

        it('should prefill the same single keyword from one selected row', async () => {
          openWithPaypal();
          component.onSelectionChange([3]);
          fixture.detectChanges();

          buttonNamed('app-transaction-grid-toolbar', 'Create rule')!.click();
          await settle();

          expect(keyword().value).toBe('PAYPAL *ACME');
        });
      });

      it('should ask to fix the keywords in the match list when there are too many', async () => {
        open();
        rowAction('NETFLIX.COM 866-579').click();
        await settle();

        typeKeyword(Array.from({ length: 21 }, (_, i) => `k${i}`).join(', '));
        await settle();

        expect(component.rules.draft()).toBeNull();
        expect(q('app-rule-match-list')?.textContent).toContain('Fix the keywords to see matches');
      });

      it('should drop the rule form state when a row is opened for editing instead', async () => {
        open();
        rowAction('NETFLIX.COM 866-579').click();
        await settle();
        expect(component.rules.draft()).not.toBeNull();

        component.openEditDialog(shell());
        await settle();

        expect(component.panelMode()).toBe('single');
        expect(q('aside h2')?.textContent?.trim()).toBe(
          `Edit ${shell().merchant?.name || shell().description}`,
        );
        expect(q('app-rule-edit-form')).toBeNull();
        expect(component.rules.start()).toBeNull();
        expect(component.rules.draft()).toBeNull();

        document.body.appendChild(fixture.nativeElement);
        const stale = rowAction('NETFLIX.COM 866-579');
        buttonNamed('aside', 'Close')!.click();
        await settle();
        await new Promise((resolve) => setTimeout(resolve));

        expect(component.panelMode()).toBe('closed');
        expect(document.activeElement).not.toBe(stale);
        fixture.nativeElement.remove();
      });

      it("should show the second transaction's keyword when a rule is started for another one", async () => {
        open();
        rowAction('NETFLIX.COM 866-579').click();
        await settle();
        buttonNamed('aside', 'Close')!.click();
        await settle();

        rowAction('SHELL OIL 57444').click();
        await settle();

        expect(keyword().value).toBe('SHELL OIL');

        rowAction('NETFLIX.COM 866-579').click();
        await settle();

        expect(keyword().value).toBe('NETFLIX.COM');
      });

      it('should create the rule, close the panel and leave the page exactly as it was', async () => {
        open();
        component.onPageChange({ first: 0, rows: 50 });
        await settle();
        component.onSelectionChange([1]);
        rowAction('NETFLIX.COM 866-579').click();
        await settle();
        typeKeyword('NETFLIX');
        ruleForm().form.controls.category.setValue(streaming);
        const stateBefore = component.state();
        const loadsBefore = listLoads().length;

        buttonNamed('aside', ADD_RULE_ONLY)!.click();
        await settle();

        expect(mockRuleApi.createRule).toHaveBeenCalledWith({
          keywords: ['NETFLIX'],
          matchType: 'OR',
          categoryId: 9,
          priority: 0,
          minAmount: null,
          maxAmount: null,
        });
        expect(mockToast.success).toHaveBeenCalledWith('Rule added, no transactions changed');
        expect(component.panelMode()).toBe('closed');
        expect(q('aside')).toBeNull();
        expect(listLoads().length).toBe(loadsBefore);
        expect(component.state()).toBe(stateBefore);
        expect(component.selectedIds()).toEqual([1]);
        expect(mockConfirmationService.confirm).not.toHaveBeenCalled();
      });

      it('should keep the panel open with the error, and the form as typed, when saving fails', async () => {
        open();
        mockRuleApi.createRule.mockReturnValue(
          throwError(() => ({ status: 400, error: { detail: 'That rule already exists.' } })),
        );
        rowAction('NETFLIX.COM 866-579').click();
        await settle();
        typeKeyword('NETFLIX');
        ruleForm().form.controls.category.setValue(streaming);

        buttonNamed('aside', ADD_RULE_ONLY)!.click();
        await settle();

        expect(component.panelMode()).toBe('rule');
        expect(q('aside [role="alert"]')?.textContent).toContain('That rule already exists.');
        expect(keyword().value).toBe('NETFLIX');
        expect(mockToast.success).not.toHaveBeenCalled();
      });

      it('should ask before discarding a dirty rule form, and not for a clean one', async () => {
        open();
        rowAction('NETFLIX.COM 866-579').click();
        await settle();

        buttonNamed('aside', 'Close')!.click();
        await settle();

        expect(mockConfirmationService.confirm).not.toHaveBeenCalled();
        expect(component.panelMode()).toBe('closed');

        rowAction('NETFLIX.COM 866-579').click();
        await settle();
        typeKeyword('NETFLIX');

        buttonNamed('aside', 'Close')!.click();
        await settle();

        expect(mockConfirmationService.confirm).toHaveBeenCalledTimes(1);
        expect(component.panelMode()).toBe('rule');

        component.openEditDialog(shell());
        expect(mockConfirmationService.confirm).toHaveBeenCalledTimes(2);
        expect(component.panelMode()).toBe('rule');
        mockConfirmationService.confirm.mock.calls[0][0].accept!();
        await settle();

        expect(component.panelMode()).toBe('closed');
      });

      it('should start a rule from the toolbar by keyboard, focus the keyword, and return focus on close', async () => {
        open();
        await settle();
        document.body.appendChild(fixture.nativeElement);
        const { userEvent } = await import('vitest/browser');
        rowAction('NETFLIX.COM 866-579').focus();

        await userEvent.keyboard('{Enter}');
        await settle();
        await new Promise((resolve) => setTimeout(resolve));

        expect(component.panelMode()).toBe('rule');
        expect(document.activeElement).toBe(keyword());

        await userEvent.keyboard('{Escape}');
        await settle();
        await new Promise((resolve) => setTimeout(resolve));

        expect(component.panelMode()).toBe('closed');
        expect(document.activeElement).toBe(rowAction('NETFLIX.COM 866-579'));
        fixture.nativeElement.remove();
      });

      it('should return focus to the row that opened an edit panel by mouse when Escape closes it', async () => {
        open();
        await settle();
        document.body.appendChild(fixture.nativeElement);
        const { userEvent } = await import('vitest/browser');
        const row = component.transactions().find((t) => t.description === 'NETFLIX.COM 866-579')!;

        component.openEditDialog(row);
        await settle();
        await userEvent.keyboard('{Escape}');
        await settle();
        await new Promise((resolve) => setTimeout(resolve));

        expect(component.panelMode()).toBe('closed');
        expect(document.activeElement).toBe(q(`[data-txn-id="${row.id}"]`));
        fixture.nativeElement.remove();
      });

      it('should return focus to the row after a save closes the panel', async () => {
        open();
        await settle();
        document.body.appendChild(fixture.nativeElement);
        const row = component.transactions().find((t) => t.description === 'NETFLIX.COM 866-579')!;

        component.openEditDialog(row);
        await settle();
        component.closePanel();
        await settle();
        await new Promise((resolve) => setTimeout(resolve));

        expect(document.activeElement).toBe(q(`[data-txn-id="${row.id}"]`));
        fixture.nativeElement.remove();
      });

      it('should fall back to the page heading when the row that opened the panel is gone', async () => {
        open();
        await settle();
        document.body.appendChild(fixture.nativeElement);
        const row = component.transactions().find((t) => t.description === 'NETFLIX.COM 866-579')!;

        component.openEditDialog(row);
        await settle();
        component.transactions.set(component.transactions().filter((t) => t.id !== row.id));
        component.closePanel();
        await settle();
        await new Promise((resolve) => setTimeout(resolve));

        expect(document.activeElement).toBe(q('h1'));
        fixture.nativeElement.remove();
      });

      it('should put focus back in the rule form when the user keeps editing after a dirty Escape', async () => {
        open();
        await settle();
        document.body.appendChild(fixture.nativeElement);
        const { userEvent } = await import('vitest/browser');
        rowAction('NETFLIX.COM 866-579').focus();
        rowAction('NETFLIX.COM 866-579').click();
        await settle();
        await new Promise((resolve) => setTimeout(resolve));
        typeKeyword('NETFLIX');
        keyword().focus();

        await userEvent.keyboard('{Escape}');
        await settle();
        expect(mockConfirmationService.confirm).toHaveBeenCalledTimes(1);
        (document.activeElement as HTMLElement | null)?.blur();
        mockConfirmationService.confirm.mock.calls[0][0].reject!();
        await settle();
        await new Promise((resolve) => setTimeout(resolve));

        expect(component.panelMode()).toBe('rule');
        expect(document.activeElement).toBe(keyword());

        await userEvent.keyboard('{Escape}');
        await settle();

        expect(mockConfirmationService.confirm).toHaveBeenCalledTimes(2);
        fixture.nativeElement.remove();
      });

      it('should return focus to the bulk bar when a rule started from it closes', async () => {
        open();
        component.onSelectionChange([1, 2]);
        await settle();
        document.body.appendChild(fixture.nativeElement);
        const { userEvent } = await import('vitest/browser');
        const start = buttonNamed('app-transaction-grid-toolbar', 'Create rule')!;
        start.focus();
        start.click();
        await settle();
        await new Promise((resolve) => setTimeout(resolve));
        expect(document.activeElement).toBe(keyword());

        await userEvent.keyboard('{Escape}');
        await settle();
        await new Promise((resolve) => setTimeout(resolve));

        expect(component.panelMode()).toBe('closed');
        expect(component.selectedIds()).toEqual([1, 2]);
        expect(document.activeElement).not.toBe(document.body);
        expect(document.activeElement).toBe(
          buttonNamed('app-transaction-grid-toolbar', 'Create rule'),
        );
        fixture.nativeElement.remove();
      });

      it('should return focus to the row action even when the panel was already open', async () => {
        open();
        component.openEditDialog(shell());
        await settle();
        document.body.appendChild(fixture.nativeElement);
        const opener = rowAction('NETFLIX.COM 866-579');
        opener.focus();

        opener.click();
        await settle();
        await new Promise((resolve) => setTimeout(resolve));
        const focusedInPanel = document.activeElement;
        const keywordField = keyword();
        buttonNamed('aside', 'Close')!.click();
        await settle();
        await new Promise((resolve) => setTimeout(resolve));

        expect(focusedInPanel).toBe(keywordField);
        expect(document.activeElement).toBe(rowAction('NETFLIX.COM 866-579'));
        fixture.nativeElement.remove();
      });
    });

    describe('paging while loading', () => {
      it('should disable the paginator while a new page is loading', () => {
        openAt({}, [row(1)]);
        const wrapper = (): HTMLElement =>
          fixture.nativeElement.querySelector('p-paginator').parentElement;

        component.loading.set(true);
        fixture.detectChanges();

        expect(wrapper().className).toContain('pointer-events-none');

        component.loading.set(false);
        fixture.detectChanges();

        expect(wrapper().className).not.toContain('pointer-events-none');
      });
    });

    describe('save button', () => {
      it('should keep Save enabled for an incomplete single form so the user can see what to fix', () => {
        openAt({}, [row(1, { category: null as never })]);
        component.openEditDialog(row(1, { category: null as never }));
        fixture.detectChanges();

        expect(component.panelValid()).toBe(true);
      });
    });

    describe('tabs', () => {
      it('should wrap the list area in a tabpanel labelled by the active tab', () => {
        openAt({});
        const panel = (): HTMLElement =>
          fixture.nativeElement.querySelector('[role="tabpanel"]') as HTMLElement;

        expect(panel().id).toBe('transactions-tabpanel');
        expect(panel().getAttribute('aria-labelledby')).toBe('transaction-tab-all');

        component.onTabChange('NEEDS_CATEGORY');
        fixture.detectChanges();

        expect(panel().getAttribute('aria-labelledby')).toBe('transaction-tab-needs-category');
      });

      it('should leave other filters alone when All is clicked while already on All', () => {
        openAt({});
        component.onFilterChange({ categoryName: 'Groceries' });

        component.onTabChange('ALL');

        expect(component.state().filter.categoryName).toBe('Groceries');
      });
    });

    describe('empty and loading states', () => {
      it('should explain, and offer Clear filters, when filters match nothing, keeping the bar and tabs', () => {
        openAt({ description: 'zzz' });

        const root: HTMLElement = fixture.nativeElement;
        expect(root.querySelector('app-transaction-filter-bar')).toBeTruthy();
        expect(root.querySelector('app-transaction-review-tabs')).toBeTruthy();
        expect(root.textContent).toContain('No transactions match "zzz"');
        expect(root.querySelector('[data-testid="empty-clear-filters"]')).toBeTruthy();
        expect(root.querySelector('[role="status"] h2')).not.toBeNull();
      });

      it('should hand focus to the search box after Clear filters removes its own button', async () => {
        openAt({ description: 'zzz' });

        component.clearFiltersFromEmpty();
        fixture.detectChanges();
        await fixture.whenStable();

        expect(document.activeElement).toBe(
          fixture.nativeElement.querySelector('input[type="search"]'),
        );
      });

      it('should show an announced skeleton, never a blank box, while the existence check is pending', () => {
        openAt({ startDate: '2026-11-01', endDate: '2026-11-30' });
        component.anyTransactionsExist.set(null);
        fixture.detectChanges();

        const checking: HTMLElement | null = fixture.nativeElement.querySelector(
          '[data-testid="empty-checking"]',
        );
        expect(checking?.getAttribute('role')).toBe('status');
        expect(checking?.textContent).toContain('Loading transactions');
        expect(checking?.querySelector('p-skeleton')).not.toBeNull();
      });

      it('should offer only outlined actions in the box, leaving the filled Add to the toolbar', () => {
        openAt({});
        component.onFilterChange({});
        fixture.detectChanges();

        const box: HTMLElement = fixture.nativeElement.querySelector('[data-testid="empty-state"]');
        const buttons: HTMLElement[] = Array.from(box.querySelectorAll('button'));
        expect(buttons.length).toBe(2);
        for (const button of buttons) expect(button.className).toContain('p-button-outlined');
      });

      it('should say there are no transactions yet when nothing is applied and nothing exists', () => {
        openAt({});
        component.onFilterChange({});
        fixture.detectChanges();

        expect(fixture.nativeElement.textContent).toContain('No transactions yet');
      });

      describe('when only the period is applied (PF-867)', () => {
        const sampleTransaction = {
          id: 7,
          account: { id: 1, name: 'Checking' },
          category: null,
          amount: 10,
          date: '2026-03-01',
          description: 'March coffee',
          type: 'EXPENSE',
          merchant: null,
          tags: [],
        } as unknown as Transaction;

        const page = (
          content: Transaction[],
          totalElements: number,
        ): PageResponse<Transaction> => ({
          content,
          page: { totalElements, totalPages: 1, number: 0, size: 20 },
        });

        const openWithHistory = (anywhere: Transaction[]): void => {
          vi.useFakeTimers({ toFake: ['Date'] });
          vi.setSystemTime(new Date(2026, 9, 17));
          mockActivatedRoute.snapshot.queryParams = {};
          mockTransactionApi.getTransactions.mockImplementation((filter: TransactionFilter) =>
            of(filter.startDate ? page([], 0) : page(anywhere, anywhere.length)),
          );
          fixture = TestBed.createComponent(TransactionsComponent);
          component = fixture.componentInstance;
          fixture.detectChanges();
        };

        it('should show the "yet" state with Add and Import CSV for a user with no transactions at all', () => {
          openWithHistory([]);

          const root: HTMLElement = fixture.nativeElement;
          expect(root.textContent).toContain('No transactions yet');
          expect(root.textContent).toContain('Add transaction');
          expect(root.textContent).toContain('Import CSV');
          expect(root.textContent).not.toContain('match these filters');
          expect(root.querySelector('[data-testid="empty-clear-filters"]')).toBeNull();
        });

        it('should name the period and offer Show all time when older transactions exist', () => {
          openWithHistory([sampleTransaction]);

          const root: HTMLElement = fixture.nativeElement;
          expect(root.textContent).toContain('No transactions in October yet');
          expect(root.textContent).not.toContain('No transactions yet');
          expect(root.querySelector('[data-testid="empty-show-all-time"]')).toBeTruthy();
        });

        it('should widen to all time and list the older transactions when Show all time is clicked', () => {
          openWithHistory([sampleTransaction]);

          (
            fixture.nativeElement.querySelector(
              '[data-testid="empty-show-all-time"] button',
            ) as HTMLButtonElement
          ).click();
          fixture.detectChanges();

          expect(component.state().filter.startDate).toBeUndefined();
          expect(component.transactions()).toEqual([sampleTransaction]);
        });

        it('should ask for one transaction with no filters to find out', () => {
          openWithHistory([]);

          const calls = mockTransactionApi.getTransactions.mock.calls;
          expect(calls.some(([filter, paging]) => !filter.startDate && paging.size === 1)).toBe(
            true,
          );
        });

        it('should not make that extra request when another filter is applied', () => {
          openAt({ description: 'zzz' });

          expect(component.emptyKind()).toBe('filtered');
          expect(component.anyTransactionsExist()).toBeNull();
        });
      });

      it('should drop the old rows and selection, and show the error state, when a filter change fails to load', () => {
        const rows = [
          {
            id: 1,
            description: 'A',
            date: '2026-10-02',
            amount: 1,
            type: 'EXPENSE',
            account: { id: 1, name: 'C' },
          },
          {
            id: 2,
            description: 'B',
            date: '2026-10-03',
            amount: 2,
            type: 'EXPENSE',
            account: { id: 1, name: 'C' },
          },
        ] as unknown as Transaction[];
        openAt({}, rows);
        component.selectedTransactions.set([rows[0]]);
        expect(component.transactions()).toHaveLength(2);
        mockTransactionApi.getTransactions.mockReturnValue(throwError(() => new Error('down')));

        component.onFilterChange({ description: 'zzz' });
        fixture.detectChanges();

        expect(component.transactions()).toEqual([]);
        expect(component.selectedTransactions()).toEqual([]);
        expect(component.totalRecords()).toBe(0);
        expect(fixture.nativeElement.querySelector('app-page-error-state')).toBeTruthy();
      });

      it('should show the error state with retry when loading fails with nothing to show', () => {
        openAt({});
        mockTransactionApi.getTransactions.mockReturnValue(throwError(() => new Error('down')));

        fixture = TestBed.createComponent(TransactionsComponent);
        fixture.detectChanges();

        expect(fixture.nativeElement.querySelector('app-page-error-state')).toBeTruthy();
      });
    });
  });

  describe('overlapping loads (PF-910)', () => {
    const row = (id: number): Transaction =>
      ({
        id,
        account: { id: 1, name: 'Checking' },
        category: { id: 5, name: 'Groceries' },
        amount: 10,
        date: '2026-10-15T00:00:00Z',
        description: `row ${id}`,
        type: 'EXPENSE',
        merchant: { id: 7, name: 'Test' },
        tags: [],
      }) as unknown as Transaction;
    const pageOf = (rows: Transaction[], total = rows.length): PageResponse<Transaction> => ({
      content: rows,
      page: { totalElements: total, totalPages: 1, number: 0, size: 20 },
    });

    let requests: Subject<PageResponse<Transaction>>[];

    beforeEach(() => {
      requests = [];
      mockTransactionApi.getTransactions.mockImplementation(() => {
        const request = new Subject<PageResponse<Transaction>>();
        requests.push(request);
        return request.asObservable();
      });
    });

    const changeFilter = (filter: TransactionFilter): void => {
      component.state.update((s) => ({ ...s, filter, page: 0 }));
      fixture.detectChanges();
    };

    it('should show only the newer response when the older one resolves last', () => {
      component.loadTransactions();
      changeFilter({ accountId: 2 });
      expect(requests.length).toBeGreaterThanOrEqual(2);
      const older = requests[requests.length - 2];
      const newer = requests[requests.length - 1];
      component.selectedTransactions.set([row(2)]);

      newer.next(pageOf([row(2)], 1));
      newer.complete();
      older.next(pageOf([row(1), row(2), row(3)], 3));
      older.complete();

      expect(component.transactions().map((t) => t.id)).toEqual([2]);
      expect(component.totalRecords()).toBe(1);
      expect(component.loading()).toBe(false);
    });

    it('should not clear the selection when a stale response arrives after the newer one', () => {
      component.loadTransactions();
      changeFilter({ accountId: 2 });
      const older = requests[requests.length - 2];
      const newer = requests[requests.length - 1];
      newer.next(pageOf([row(2)], 1));
      newer.complete();
      component.selectedTransactions.set([row(2)]);

      older.next(pageOf([row(1), row(2)], 2));
      older.complete();

      expect(component.selectedTransactions().map((t) => t.id)).toEqual([2]);
    });

    it('should stay loading until the latest request settles, even if an older one finishes', () => {
      component.loadTransactions();
      changeFilter({ accountId: 2 });
      const older = requests[requests.length - 2];
      const newer = requests[requests.length - 1];

      older.next(pageOf([row(1)]));
      older.complete();
      expect(component.loading()).toBe(true);
      expect(component.transactions()).toEqual([]);

      newer.next(pageOf([row(2)]));
      newer.complete();
      expect(component.loading()).toBe(false);
      expect(component.transactions().map((t) => t.id)).toEqual([2]);
    });

    it('should ignore a stale error: no toast, no cleared rows, no error state', () => {
      component.loadTransactions();
      changeFilter({ accountId: 2 });
      const older = requests[requests.length - 2];
      const newer = requests[requests.length - 1];
      newer.next(pageOf([row(2)], 1));
      newer.complete();

      older.error(new Error('boom'));

      expect(mockToast.error).not.toHaveBeenCalled();
      expect(component.loadError()).toBe(false);
      expect(component.transactions().map((t) => t.id)).toEqual([2]);
      expect(component.totalRecords()).toBe(1);
    });

    it('should still report the latest request failing', () => {
      component.loadTransactions();
      changeFilter({ accountId: 2 });
      const newer = requests[requests.length - 1];

      newer.error(new Error('boom'));

      expect(mockToast.error).not.toHaveBeenCalled();
      expect(component.loadError()).toBe(true);
      expect(component.loading()).toBe(false);
    });

    it('should end on the latest state after rapid filter, sort and page changes', () => {
      changeFilter({ accountId: 2 });
      component.state.update((s) => ({ ...s, sort: 'amount,asc', page: 0 }));
      fixture.detectChanges();
      component.state.update((s) => ({ ...s, page: 3 }));
      fixture.detectChanges();
      const last = requests[requests.length - 1];
      expect(listLoads().at(-1)).toEqual([
        { accountId: 2 },
        { page: 3, size: 20, sort: 'amount,asc' },
      ]);

      last.next(pageOf([row(9)], 1));
      last.complete();
      for (const stale of requests.slice(0, -1).reverse()) {
        stale.next(pageOf([row(1), row(2)], 2));
        stale.complete();
      }

      expect(component.transactions().map((t) => t.id)).toEqual([9]);
      expect(component.totalRecords()).toBe(1);
      expect(component.loading()).toBe(false);
    });

    it('should keep the newer any-transactions answer when an older probe resolves last (PF-914)', () => {
      changeFilter({ startDate: new Date(2026, 9, 1), endDate: new Date(2026, 9, 31) });
      const firstList = requests[requests.length - 1];
      firstList.next(pageOf([]));
      firstList.complete();
      const olderProbe = requests[requests.length - 1];

      component.loadTransactions();
      const secondList = requests[requests.length - 1];
      secondList.next(pageOf([]));
      secondList.complete();
      const newerProbe = requests[requests.length - 1];
      expect(newerProbe).not.toBe(olderProbe);

      newerProbe.next(pageOf([], 0));
      newerProbe.complete();
      olderProbe.next(pageOf([row(1)], 5));
      olderProbe.complete();

      expect(component.anyTransactionsExist()).toBe(false);
      expect(component.emptyKind()).toBe('none');
    });

    it('should ignore an older probe that fails after the newer one answered (PF-914)', () => {
      changeFilter({ startDate: new Date(2026, 9, 1), endDate: new Date(2026, 9, 31) });
      const firstList = requests[requests.length - 1];
      firstList.next(pageOf([]));
      firstList.complete();
      const olderProbe = requests[requests.length - 1];

      component.loadTransactions();
      const secondList = requests[requests.length - 1];
      secondList.next(pageOf([]));
      secondList.complete();
      const newerProbe = requests[requests.length - 1];

      newerProbe.next(pageOf([], 0));
      newerProbe.complete();
      olderProbe.error(new Error('slow failure'));

      expect(component.anyTransactionsExist()).toBe(false);
    });
  });
  describe('when a filter list fails to load (PF-1066)', () => {
    const down = () => throwError(() => new Error('down'));
    const lookups = (): [string, Mock][] => [
      ['accounts', mockAccountApi.getAccounts as unknown as Mock],
      ['categories', mockCategoryApi.getCategoriesWithTransactions as unknown as Mock],
      ['merchants', mockCategoryApi.getMerchantsWithTransactions as unknown as Mock],
      ['tags', mockTagApi.getTags as unknown as Mock],
    ];
    const open = (): void => {
      lookups().forEach(([, request]) => request.mockClear());
      mockToast.error.mockClear();
      fixture = TestBed.createComponent(TransactionsComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    };
    const messages = (): string[] => mockToast.error.mock.calls.map(([message]) => message);

    it.each([0, 1, 2, 3])('should name what failed once and retry only that (%i)', (index) => {
      const [name, request] = lookups()[index];
      request.mockImplementationOnce(down);
      open();

      expect(messages()).toEqual([`Failed to load ${name}`]);
      request.mockReturnValueOnce(of([{ id: 9, name: 'Loaded' }]));
      mockToast.error.mock.calls[0][2]!.run();

      expect(lookups().map(([, each]) => each.mock.calls.length)).toEqual(
        [0, 1, 2, 3].map((i) => (i === index ? 2 : 1)),
      );
      expect(
        [component.accounts(), component.categories(), component.merchants(), component.tags()][
          index
        ],
      ).toEqual([{ id: 9, name: 'Loaded' }]);
      expect(messages()).toHaveLength(1);
    });

    it('should hold the message back while the list itself has failed, and retry both', () => {
      mockTransactionApi.getTransactions.mockImplementationOnce(down);
      mockTagApi.getTags.mockImplementationOnce(down);
      open();
      expect(messages()).not.toContain('Failed to load tags');
      expect(fixture.nativeElement.querySelector('app-page-error-state')).not.toBeNull();

      component.retryLoad();

      expect(mockTagApi.getTags).toHaveBeenCalledTimes(2);
      expect(mockAccountApi.getAccounts).toHaveBeenCalledTimes(1);
      expect(component.loadError()).toBe(false);
      expect(messages()).not.toContain('Failed to load tags');
    });

    it('should turn off the general message for all four', () => {
      open();

      expect(mockAccountApi.getAccounts).toHaveBeenCalledWith(SKIP_TOAST_OPTIONS);
      expect(mockTagApi.getTags).toHaveBeenCalledWith(SKIP_TOAST_OPTIONS);
    });
  });

  describe('page report', () => {
    it('should group every figure so a long ledger reads at a glance', () => {
      component.totalRecords.set(3360);
      component.state.update((st) => ({ ...st, page: 167, size: 20 }));

      expect(component.pageReport()).toBe('Showing 3,341 to 3,360 of 3,360');
    });

    it('should say nothing when there are no results', () => {
      component.totalRecords.set(0);

      expect(component.pageReport()).toBe('');
    });
  });

  it('should keep the data and offer a retry when a refresh of the same view fails (PF-1068)', () => {
    const rows = [
      {
        id: 1,
        description: 'A',
        date: '2026-10-02',
        amount: 1,
        type: 'EXPENSE',
        account: { id: 1, name: 'C' },
      },
    ] as unknown as Transaction[];
    mockTransactionApi.getTransactions.mockReturnValue(
      of({ content: rows, page: { size: 20, number: 0, totalElements: 1, totalPages: 1 } }),
    );
    component.loadTransactions();
    mockTransactionApi.getTransactions.mockClear();
    mockTransactionApi.getTransactions.mockReturnValueOnce(throwError(() => new Error('down')));
    component.loadTransactions();
    fixture.detectChanges();

    expect(component.transactions()).toEqual(rows);
    expect(fixture.nativeElement.querySelector('app-page-error-state')).toBeNull();
    expect(mockToast.error).toHaveBeenCalledExactlyOnceWith(
      "Couldn't refresh",
      'Showing what was loaded before.',
      expect.objectContaining({ label: 'Retry' }),
    );

    mockToast.error.mock.calls[0][2]!.run();
    fixture.detectChanges();

    expect(mockTransactionApi.getTransactions).toHaveBeenCalledTimes(2);
  });

  describe('a slow save that finishes after another panel was opened (PF-1185)', () => {
    const txn = (id: number): Transaction =>
      ({
        id,
        account: { id: 1, name: 'Checking' },
        category: null,
        amount: 10,
        date: '2026-03-01',
        description: `Row ${id}`,
        type: 'EXPENSE',
        tags: [],
      }) as unknown as Transaction;

    it.each(['rule', 'bulk edit', 'delete'] as const)(
      'should leave the other panel and its edits alone after %s',
      (action) => {
        const response = new Subject<never>();
        mockRuleApi.createRule.mockReturnValue(response);
        mockTransactionApi.bulkUpdateTransactions.mockReturnValue(response);
        mockTransactionApi.deleteTransaction.mockReturnValue(response);
        mockTransactionApi.getTransactions.mockReturnValue(
          of({
            content: [txn(1), txn(2)],
            page: { totalElements: 2, totalPages: 1, number: 0, size: 20 },
          }),
        );
        if (action === 'rule')
          component.rules.saveCategoryRule({ keywords: ['row'] } as RuleCreateValue);
        else if (action === 'bulk edit') {
          component.selectedTransactions.set([txn(1)]);
          component.onBulkSave({
            updateCategory: false,
            updateMerchant: false,
            updateDescription: true,
            description: 'New',
          });
        } else {
          component.openEditDialog(txn(1));
          component.deleteTransaction(txn(1));
          mockConfirmationService.confirm.mock.lastCall![0].accept!();
        }
        component.openEditDialog(txn(2));
        fixture.detectChanges();
        const form = fixture.debugElement.query(By.directive(TransactionEditFormComponent))
          .componentInstance.form;
        form.markAsDirty();

        response.next(1 as never);
        response.complete();

        expect(component.panelMode()).toBe('single');
        expect(component.selectedTransaction()?.id).toBe(2);
        expect(form.dirty).toBe(true);
        expect(mockToast.success).toHaveBeenCalledTimes(1);
      },
    );
  });
});
