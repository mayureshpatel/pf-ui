import { vi, Mock, Mocked } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { AccountsComponent } from './accounts.component';
import { AccountApiService } from './services/account-api.service';
import { AccountEditFormComponent } from './components/account-edit-form/account-edit-form.component';
import { ToastService } from '@core/services/toast.service';
import { Confirmation, ConfirmationService } from 'primeng/api';
import {
  Account,
  AccountCreateRequest,
  AccountSnapshot,
  AccountType,
  BankName,
} from '@models/account.model';
import { NEVER, of, Subject, throwError } from 'rxjs';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { BalanceEntryRequest } from '@models/account.model';

describe('AccountsComponent', () => {
  let component: AccountsComponent;
  let fixture: ComponentFixture<AccountsComponent>;
  let mockAccountApi: Mocked<
    Pick<
      AccountApiService,
      | 'getAccounts'
      | 'getAccountTypes'
      | 'create'
      | 'update'
      | 'delete'
      | 'recordBalance'
      | 'getBalanceHistory'
    >
  >;
  let mockToast: Mocked<Pick<ToastService, 'success' | 'error'>>;
  let mockConfirmationService: { confirm: Mock<(confirmation: Confirmation) => void> };
  let mockRouter: { navigate: Mock };
  let routeParams: Params;

  const checking: AccountType = {
    code: 'CHECKING',
    label: 'Checking',
    isAsset: true,
    sortOrder: 1,
    isActive: true,
    icon: 'pi-wallet',
    color: 'text-emerald-600',
  };
  const credit: AccountType = { ...checking, code: 'CREDIT', label: 'Credit', isAsset: false };

  const acct = (id: number, name: string, balance: number, isAsset: boolean): Account =>
    ({
      id,
      name,
      type: isAsset ? checking : credit,
      currentBalance: balance,
      currency: { code: 'USD', name: 'US Dollar', symbol: '$', isActive: true },
      bank: BankName.STANDARD,
      version: 1,
      user: { id: 1 },
    }) as Account;

  function loadWith(list: Account[]): void {
    mockAccountApi.getAccounts.mockReturnValue(of(list));
    component.loadAccounts();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    mockAccountApi = {
      getAccounts: vi.fn(),
      getAccountTypes: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      recordBalance: vi.fn(),
      getBalanceHistory: vi.fn(),
    };
    mockAccountApi.getBalanceHistory.mockReturnValue(of([]));
    mockToast = { success: vi.fn(), error: vi.fn() };
    mockConfirmationService = { confirm: vi.fn() };
    mockRouter = { navigate: vi.fn() };
    routeParams = {};

    mockAccountApi.getAccounts.mockReturnValue(of([acct(1, 'Checking', 100, true)]));
    mockAccountApi.getAccountTypes.mockReturnValue(of([checking, credit]));

    await TestBed.configureTestingModule({
      imports: [AccountsComponent, NoopAnimationsModule],
      providers: [
        { provide: AccountApiService, useValue: mockAccountApi },
        { provide: ToastService, useValue: mockToast },
        {
          provide: ConfirmationService,
          useValue: { ...mockConfirmationService, requireConfirmation$: NEVER },
        },
        { provide: Router, useValue: mockRouter },
        {
          provide: ActivatedRoute,
          useValue: {
            get snapshot() {
              return { queryParams: routeParams };
            },
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AccountsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  describe('loading', () => {
    it('should load accounts and types on init', () => {
      expect(mockAccountApi.getAccounts).toHaveBeenCalled();
      expect(mockAccountApi.getAccountTypes).toHaveBeenCalled();
      expect(component.accountTypes()).toEqual([checking, credit]);
      expect(component.loading()).toBe(false);
    });

    it('should flag the error and leave the page error as the only alert when nothing loaded', () => {
      mockAccountApi.getAccounts.mockReturnValue(throwError(() => new Error('down')));

      fixture = TestBed.createComponent(AccountsComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
      fixture.detectChanges();

      expect(mockToast.error).not.toHaveBeenCalled();
      expect(component.loading()).toBe(false);
      expect(fixture.nativeElement.querySelector('app-page-error-state')).toBeTruthy();
      expect(fixture.nativeElement.querySelectorAll('[role="alert"]').length).toBe(1);
    });
  });

  describe('panel flow', () => {
    it('should open the summary for a clicked account and highlight it', () => {
      loadWith([acct(1, 'Checking', 100, true), acct(2, 'Visa', -50, false)]);

      component.openAccount(component.accounts()[1]);
      fixture.detectChanges();

      expect(component.panelMode()).toBe('account');
      expect(component.selectedAccount()?.id).toBe(2);
    });

    it('should open straight on Edit or Reconcile from the menu', () => {
      loadWith([acct(1, 'Checking', 100, true)]);

      component.startReconcile(component.accounts()[0]);
      expect(component.panelMode()).toBe('reconcile');
      component.startEdit(component.accounts()[0]);
      expect(component.panelMode()).toBe('edit');
    });

    it('should go to the Transactions page filtered to the account, across all time', () => {
      loadWith([acct(7, 'Checking', 100, true)]);

      component.viewTransactions(component.accounts()[0]);

      expect(mockRouter.navigate).toHaveBeenCalledWith(['/transactions'], {
        queryParams: { accountId: 7, period: 'all' },
      });
    });
  });

  describe('create', () => {
    it('should open the new account summary after creating, though create returns only an id', () => {
      loadWith([acct(1, 'Checking', 100, true)]);
      mockAccountApi.create.mockReturnValue(of(9));
      mockAccountApi.getAccounts.mockReturnValue(
        of([acct(1, 'Checking', 100, true), acct(9, 'ZZ New', 0, true)]),
      );
      component.startCreate();

      component.onSave({
        name: 'ZZ New',
        type: 'CHECKING',
        startingBalance: 0,
        currencyCode: 'USD',
        bankName: null,
      });

      expect(component.panelMode()).toBe('account');
      expect(component.selectedAccount()?.id).toBe(9);
      expect(mockToast.success).toHaveBeenCalledWith('Account created successfully');
    });

    it('should toast the API message when creating fails', () => {
      loadWith([acct(1, 'Checking', 100, true)]);
      mockAccountApi.create.mockReturnValue(
        throwError(() => ({ error: { detail: 'Create error' } })),
      );
      component.startCreate();

      component.onSave({
        name: 'x',
        type: 'CHECKING',
        startingBalance: 0,
        currencyCode: 'USD',
        bankName: null,
      });

      expect(mockToast.error).toHaveBeenCalledWith('Create error');
      expect(component.panelMode()).toBe('create');
    });
  });

  describe('edit', () => {
    it('should return to the refreshed summary after saving an edit', () => {
      loadWith([acct(1, 'Checking', 100, true)]);
      component.startEdit(component.accounts()[0]);
      mockAccountApi.update.mockReturnValue(of(1));
      mockAccountApi.getAccounts.mockReturnValue(of([acct(1, 'Renamed', 100, true)]));

      component.onSave({
        id: 1,
        name: 'Renamed',
        type: 'CHECKING',
        currencyCode: 'USD',
        bankName: null,
        version: 1,
      });

      expect(component.panelMode()).toBe('account');
      expect(component.selectedAccount()?.name).toBe('Renamed');
      expect(mockToast.success).toHaveBeenCalledWith('Account updated successfully');
    });

    it('should toast a fallback message when updating fails', () => {
      loadWith([acct(1, 'Checking', 100, true)]);
      component.startEdit(component.accounts()[0]);
      mockAccountApi.update.mockReturnValue(throwError(() => ({})));

      component.onSave({
        id: 1,
        name: 'x',
        type: 'CHECKING',
        currencyCode: 'USD',
        bankName: null,
        version: 1,
      });

      expect(mockToast.error).toHaveBeenCalledWith('Failed to update account');
      expect(component.panelMode()).toBe('edit');
    });
  });

  describe('reconcile', () => {
    it('should reload and return to the summary after a successful reconcile', () => {
      loadWith([acct(1, 'Checking', 1000, true)]);
      component.startReconcile(component.accounts()[0]);
      mockAccountApi.getAccounts.mockReturnValue(of([acct(1, 'Checking', 1200, true)]));

      component.onReconciled({ adjustment: 200 });

      expect(component.panelMode()).toBe('account');
      expect(component.selectedAccount()?.currentBalance).toBe(1200);
    });

    it('should reload the accounts when the reconcile step asks, without leaving the step', () => {
      loadWith([acct(1, 'Checking', 1000, true)]);
      component.startReconcile(component.accounts()[0]);
      mockAccountApi.getAccounts.mockClear();

      component.onReloadRequested();

      expect(mockAccountApi.getAccounts).toHaveBeenCalledTimes(1);
      expect(component.panelMode()).toBe('reconcile');
    });
  });

  describe('hand-entered balance', () => {
    const roth = (over: Partial<Account> = {}): Account =>
      ({
        ...acct(5, 'Roth IRA', 12000, true),
        balanceMode: 'MANUAL',
        moneyIn: 10000,
        gain: 2000,
        ...over,
      }) as Account;
    const history = [
      { id: 2, snapshotDate: '2026-11-01', balance: 12000 },
      { id: 1, snapshotDate: '2026-10-01', balance: 11000 },
    ] as AccountSnapshot[];

    it('should load the balance history when a hand-entered account is opened', () => {
      loadWith([roth()]);
      mockAccountApi.getBalanceHistory.mockReturnValue(of(history));

      component.openAccount(component.accounts()[0]);

      expect(mockAccountApi.getBalanceHistory).toHaveBeenCalledWith(5);
      expect(component.balanceHistory()).toEqual(history);
    });

    it('should show the history of the account the panel is about, not the previous one', () => {
      const a = roth({ id: 5, name: 'A' });
      const b = roth({ id: 6, name: 'B' });
      const hist = (id: number, balance: number): AccountSnapshot[] =>
        [{ id, snapshotDate: '2026-11-01', balance }] as AccountSnapshot[];
      loadWith([a, b]);
      mockAccountApi.getBalanceHistory.mockImplementation((id: number) =>
        of(id === 5 ? hist(1, 111) : hist(2, 222)),
      );
      component.openAccount(component.accounts()[0]);
      expect(component.balanceHistory()).toEqual(hist(1, 111));

      component.startBalance(component.accounts()[1]);
      component.back();

      expect(component.selectedId()).toBe(6);
      expect(component.balanceHistory()).toEqual(hist(2, 222));

      component.openAccount(component.accounts()[0]);
      component.startEdit(component.accounts()[1]);
      expect(component.balanceHistory()).toEqual(hist(2, 222));
    });

    it('should not load history for a derived account', () => {
      loadWith([acct(1, 'Checking', 100, true)]);
      mockAccountApi.getBalanceHistory.mockClear();

      component.openAccount(component.accounts()[0]);

      expect(mockAccountApi.getBalanceHistory).not.toHaveBeenCalled();
    });

    it('should open the balance step from Update balance, and from Reconcile for a manual account', () => {
      loadWith([roth()]);

      component.startReconcile(component.accounts()[0]);

      expect(component.panelMode()).toBe('balance');
      expect(component.panelTitle()).toBe('Update balance, Roth IRA');
      expect(component.highlightedId()).toBe(5);
      component.back();
      expect(component.panelMode()).toBe('account');
    });

    it('should record the balance, refresh the account and history, and toast', () => {
      loadWith([roth()]);
      component.startBalance(component.accounts()[0]);
      mockAccountApi.recordBalance.mockReturnValue(of(9));
      mockAccountApi.getAccounts.mockReturnValue(of([roth({ currentBalance: 13000, gain: 3000 })]));
      mockAccountApi.getBalanceHistory.mockReturnValue(of(history));
      const request = { accountId: 5, balance: 13000, asOfDate: '2026-11-11', version: 1 };

      component.onBalanceRecorded(request);

      expect(mockAccountApi.recordBalance).toHaveBeenCalledWith(request);
      expect(mockToast.success).toHaveBeenCalledWith('Balance updated');
      expect(component.panelMode()).toBe('account');
      expect(component.selectedAccount()?.currentBalance).toBe(13000);
      expect(component.balanceHistory()).toEqual(history);
    });

    it('should tell the user to reload on a 409 and reload the accounts', () => {
      loadWith([roth()]);
      component.startBalance(component.accounts()[0]);
      mockAccountApi.recordBalance.mockReturnValue(
        throwError(() => ({ status: 409, error: { detail: 'stale' } })),
      );
      mockAccountApi.getAccounts.mockClear();

      component.onBalanceRecorded({ accountId: 5, balance: 1, asOfDate: '2026-11-11', version: 1 });

      expect(mockToast.error).toHaveBeenCalledWith(
        'This account was changed elsewhere. Reload the accounts and try again.',
      );
      expect(mockAccountApi.getAccounts).toHaveBeenCalled();
      expect(component.panelMode()).toBe('balance');
    });

    it('should show the server message on a 400', () => {
      loadWith([roth()]);
      component.startBalance(component.accounts()[0]);
      mockAccountApi.recordBalance.mockReturnValue(
        throwError(() => ({ status: 400, error: { detail: 'Not a hand-entered account' } })),
      );

      component.onBalanceRecorded({ accountId: 5, balance: 1, asOfDate: '2026-11-11', version: 1 });

      expect(mockToast.error).toHaveBeenCalledWith('Not a hand-entered account');
    });

    it('should put a loan under Liabilities with its balance and count it in net worth', () => {
      const lexus = {
        ...acct(8, 'Lexus loan', 18000, false),
        type: { ...credit, code: 'LOAN', label: 'Loan' },
        balanceMode: 'MANUAL',
        moneyIn: null,
        gain: null,
      } as Account;

      loadWith([acct(1, 'Checking', 50000, true), lexus]);

      const liabilities = component.groups().find((g) => g.key === 'LIABILITIES');
      expect(liabilities?.accounts.map((a) => a.name)).toEqual(['Lexus loan']);
      expect(component.totals().liabilities).toBe(18000);
      expect(component.totals().netWorth).toBe(32000);
    });
  });

  describe('delete', () => {
    const acceptDelete = (): void => mockConfirmationService.confirm.mock.calls[0][0].accept!();

    it('should close the panel and drop the account when the shown account is deleted', () => {
      loadWith([acct(1, 'Checking', 100, true), acct(2, 'Visa', -50, false)]);
      component.openAccount(component.accounts()[0]);
      mockAccountApi.delete.mockReturnValue(of(undefined));

      component.deleteAccount(component.accounts()[0]);
      acceptDelete();

      expect(component.accounts().map((a) => a.id)).toEqual([2]);
      expect(component.panelMode()).toBe('overview');
      expect(component.selectedId()).toBeNull();
      expect(mockToast.success).toHaveBeenCalledWith('Account deleted successfully');
    });

    it('should say the account takes its transactions and balance history with it', () => {
      loadWith([acct(1, 'Checking', 100, true)]);

      component.deleteAccount(component.accounts()[0]);

      const message: string = mockConfirmationService.confirm.mock.calls[0][0].message!;
      expect(message).toContain('transactions');
      expect(message).toContain('balance history');
    });

    it('should state how many transactions go with the account', () => {
      loadWith([{ ...acct(1, 'Checking', 100, true), transactionCount: 42 }]);

      component.deleteAccount(component.accounts()[0]);

      expect(mockConfirmationService.confirm.mock.calls[0][0].message).toContain(
        'all 42 of its transactions',
      );
    });

    it('should say the one transaction in the singular', () => {
      loadWith([{ ...acct(1, 'Checking', 100, true), transactionCount: 1 }]);

      component.deleteAccount(component.accounts()[0]);

      expect(mockConfirmationService.confirm.mock.calls[0][0].message).toContain(
        'its 1 transaction and',
      );
    });

    it('should say the account has no transactions when the count is zero', () => {
      loadWith([{ ...acct(1, 'Checking', 100, true), transactionCount: 0 }]);

      component.deleteAccount(component.accounts()[0]);

      expect(mockConfirmationService.confirm.mock.calls[0][0].message).toContain(
        'It has no transactions',
      );
    });

    it('should leave the panel alone when a different account is deleted', () => {
      loadWith([acct(1, 'Checking', 100, true), acct(2, 'Visa', -50, false)]);
      component.openAccount(component.accounts()[0]);
      mockAccountApi.delete.mockReturnValue(of(undefined));

      component.deleteAccount(component.accounts()[1]);
      acceptDelete();

      expect(component.panelMode()).toBe('account');
      expect(component.selectedId()).toBe(1);
    });

    it('should toast the API message and keep the account when delete is refused', () => {
      loadWith([acct(1, 'Checking', 100, true)]);
      mockAccountApi.delete.mockReturnValue(
        throwError(() => ({ error: { detail: 'Account has transactions' } })),
      );

      component.deleteAccount(component.accounts()[0]);
      acceptDelete();

      expect(mockToast.error).toHaveBeenCalledWith('Account has transactions');
      expect(component.accounts().length).toBe(1);
    });

    it('should toast a fallback message when delete fails without a detail', () => {
      loadWith([acct(1, 'Checking', 100, true)]);
      mockAccountApi.delete.mockReturnValue(throwError(() => ({})));

      component.deleteAccount(component.accounts()[0]);
      acceptDelete();

      expect(mockToast.error).toHaveBeenCalledWith('Failed to delete account');
    });
  });

  describe('unsaved edits', () => {
    const dirtyEditForm = (): void => {
      fixture.detectChanges();
      const form = fixture.debugElement.query(By.directive(AccountEditFormComponent))
        .componentInstance as AccountEditFormComponent;
      form.form.markAsDirty();
    };

    it('should ask before leaving the page only while there are unsaved edits', async () => {
      loadWith([acct(1, 'A', 1, true)]);
      component.startEdit(component.accounts()[0]);
      const clean = await component.canLeave();
      dirtyEditForm();
      const kept = component.canLeave();
      mockConfirmationService.confirm.mock.calls[0][0].reject!();

      expect(clean).toBe(true);
      expect(await kept).toBe(false);
      expect(mockConfirmationService.confirm).toHaveBeenCalledTimes(1);
    });

    it('should ask before leaving a dirty edit for another account, Back, or Close', () => {
      loadWith([acct(1, 'A', 1, true), acct(2, 'B', 2, true)]);
      component.startEdit(component.accounts()[0]);
      dirtyEditForm();

      component.openAccount(component.accounts()[1]);
      expect(mockConfirmationService.confirm).toHaveBeenCalledTimes(1);
      expect(component.selectedId()).toBe(1);

      component.back();
      expect(mockConfirmationService.confirm).toHaveBeenCalledTimes(2);

      component.onPanelClose();
      expect(mockConfirmationService.confirm).toHaveBeenCalledTimes(3);
      expect(component.panelMode()).toBe('edit');
    });

    it('should land on the account view after discarding from Close, as from Back', () => {
      loadWith([acct(1, 'A', 1, true)]);
      component.startEdit(component.accounts()[0]);
      dirtyEditForm();

      component.onPanelClose();
      mockConfirmationService.confirm.mock.calls[0][0].accept!();

      expect(component.panelMode()).toBe('account');
      expect(component.selectedId()).toBe(1);
    });

    it('should return to the overview after discarding a dirty create form', () => {
      loadWith([acct(1, 'A', 1, true)]);
      component.startCreate();
      dirtyEditForm();

      component.onPanelClose();
      mockConfirmationService.confirm.mock.calls[0][0].accept!();

      expect(component.panelMode()).toBe('overview');
      expect(component.selectedId()).toBeNull();
    });

    it('should close a clean edit straight to the overview without asking', () => {
      loadWith([acct(1, 'A', 1, true)]);
      component.startEdit(component.accounts()[0]);
      fixture.detectChanges();

      component.onPanelClose();

      expect(mockConfirmationService.confirm).not.toHaveBeenCalled();
      expect(component.panelMode()).toBe('overview');
    });

    it('should give every Back button a 44px phone width', () => {
      loadWith([acct(1, 'A', 1, true)]);
      component.startEdit(component.accounts()[0]);
      fixture.detectChanges();

      const back = Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Back',
      )!;
      expect(back.getBoundingClientRect().width).toBeGreaterThanOrEqual(44);
    });

    it('should not ask when the form is untouched', () => {
      loadWith([acct(1, 'A', 1, true), acct(2, 'B', 2, true)]);
      component.startEdit(component.accounts()[0]);
      fixture.detectChanges();

      component.openAccount(component.accounts()[1]);

      expect(mockConfirmationService.confirm).not.toHaveBeenCalled();
      expect(component.selectedId()).toBe(2);
    });

    it('should proceed when the user chooses Discard', () => {
      loadWith([acct(1, 'A', 1, true), acct(2, 'B', 2, true)]);
      component.startEdit(component.accounts()[0]);
      dirtyEditForm();
      component.openAccount(component.accounts()[1]);

      mockConfirmationService.confirm.mock.calls[0][0].accept!();

      expect(component.selectedId()).toBe(2);
      expect(component.panelMode()).toBe('account');
    });
  });

  describe('states', () => {
    it('should show a busy skeleton, not the empty state, while the first load is in flight', () => {
      component.accounts.set([]);
      component.loading.set(true);

      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('[aria-busy="true"] p-skeleton')).toBeTruthy();
      expect(fixture.nativeElement.textContent).not.toContain('No accounts yet');
    });

    it('should show the net worth card and groups when there are accounts', () => {
      loadWith([acct(1, 'Checking', 100, true)]);

      expect(fixture.nativeElement.querySelector('app-account-overview')).toBeTruthy();
      expect(fixture.nativeElement.querySelector('app-account-list')).toBeTruthy();
    });
  });

  describe('review fixes', () => {
    const dirtyEditForm = (): void => {
      fixture.detectChanges();
      const form = fixture.debugElement.query(By.directive(AccountEditFormComponent))
        .componentInstance as AccountEditFormComponent;
      form.form.markAsDirty();
    };
    const createReq = {
      name: 'ZZ',
      type: 'CHECKING',
      startingBalance: 0,
      currencyCode: 'USD',
      bankName: null,
    };

    const updateReq = {
      id: 1,
      name: 'x',
      type: 'CHECKING',
      currencyCode: 'USD',
      bankName: null,
      version: 1,
    };

    it('should send only one create request while the first is still in flight', () => {
      loadWith([acct(1, 'Checking', 100, true)]);
      component.startCreate();
      mockAccountApi.create.mockReturnValue(new Subject<number>());

      component.onSave(createReq);
      component.onSave(createReq);

      expect(mockAccountApi.create).toHaveBeenCalledTimes(1);
      expect(component.saving()).toBe(true);
    });

    it('should send only one delete while the first is still in flight', () => {
      loadWith([acct(1, 'Checking', 100, true)]);
      mockAccountApi.delete.mockReturnValue(new Subject<void>());

      component.deleteAccount(component.accounts()[0]);
      component.deleteAccount(component.accounts()[0]);
      mockConfirmationService.confirm.mock.calls.forEach(([asked]) => asked.accept!());

      expect(mockAccountApi.delete).toHaveBeenCalledTimes(1);
    });

    it('should finish every save after the page closes and say how it went', () => {
      const balance = { accountId: 1, balance: 5, asOfDate: '2026-11-11', version: 1 };
      const saves: [string, { mockReturnValue(value: never): unknown }, () => void, string][] = [
        [
          'create',
          mockAccountApi.create,
          () => component.onSave(createReq),
          'Account created successfully',
        ],
        [
          'update',
          mockAccountApi.update,
          () => component.onSave(updateReq),
          'Account updated successfully',
        ],
        [
          'balance',
          mockAccountApi.recordBalance,
          () => component.onBalanceRecorded(balance),
          'Balance updated',
        ],
        [
          'delete',
          mockAccountApi.delete,
          () => {
            component.deleteAccount(component.accounts()[0]);
            mockConfirmationService.confirm.mock.calls.at(-1)![0].accept!();
          },
          'Account deleted successfully',
        ],
      ];
      for (const [name, request, start, message] of saves) {
        for (const fails of [false, true]) {
          fixture = TestBed.createComponent(AccountsComponent);
          component = fixture.componentInstance;
          fixture.detectChanges();
          if (name === 'create') component.startCreate();
          else component.startEdit(component.accounts()[0]);
          const pending = new Subject<unknown>();
          request.mockReturnValue(pending as never);
          start();
          mockToast.success.mockClear();
          mockToast.error.mockClear();
          mockAccountApi.getAccounts.mockClear();

          fixture.destroy();
          if (fails) pending.error({ status: 400, error: { detail: 'Refused' } });
          else pending.next(1);

          expect(mockToast.success.mock.calls, name).toEqual(fails ? [] : [[message]]);
          expect(mockToast.error.mock.calls, name).toEqual(fails ? [['Refused']] : []);
          expect(mockAccountApi.getAccounts, name).not.toHaveBeenCalled();
        }
      }
    });

    it('should send only one update while the first is in flight, and allow a retry after it fails', () => {
      loadWith([acct(1, 'Checking', 100, true)]);
      component.startEdit(component.accounts()[0]);
      const pending = new Subject<number>();
      mockAccountApi.update.mockReturnValue(pending);
      component.onSave(updateReq);
      component.onSave(updateReq);
      pending.error({ error: { detail: 'conflict' } });

      expect(mockAccountApi.update).toHaveBeenCalledTimes(1);
      expect(component.saving()).toBe(false);
    });

    it('should ask before View transactions leaves a dirty edit, and navigate only on Discard', () => {
      loadWith([acct(1, 'A', 1, true), acct(2, 'B', 2, true)]);
      component.startEdit(component.accounts()[0]);
      dirtyEditForm();

      component.viewTransactions(component.accounts()[1]);

      expect(mockRouter.navigate).not.toHaveBeenCalled();
      mockConfirmationService.confirm.mock.calls[0][0].accept!();
      expect(mockRouter.navigate).toHaveBeenCalledTimes(1);
    });

    it('should not ask or reset when Edit, Reconcile or Add is chosen for what is already open', () => {
      loadWith([acct(1, 'A', 1, true)]);
      component.startEdit(component.accounts()[0]);
      dirtyEditForm();

      component.startEdit(component.accounts()[0]);
      component.startEdit();

      expect(mockConfirmationService.confirm).not.toHaveBeenCalled();
      expect(component.panelMode()).toBe('edit');

      component.startCreate();
      mockConfirmationService.confirm.mock.calls[0][0].accept!();
      fixture.detectChanges();
      mockConfirmationService.confirm.mockClear();
      component.startCreate();

      expect(mockConfirmationService.confirm).not.toHaveBeenCalled();
      expect(component.panelMode()).toBe('create');
    });

    it('should close the panel and say so when the shown account is gone after a reload', () => {
      loadWith([acct(1, 'A', 1, true), acct(2, 'B', 2, true)]);
      component.startReconcile(component.accounts()[1]);

      loadWith([acct(1, 'A', 1, true)]);

      expect(component.panelMode()).toBe('overview');
      expect(component.selectedId()).toBeNull();
      expect(mockToast.error).toHaveBeenCalledWith('That account no longer exists.');
    });

    it('should keep the add panel open across a reload', () => {
      loadWith([acct(1, 'A', 1, true)]);
      component.startCreate();

      loadWith([acct(1, 'A', 1, true)]);

      expect(component.panelMode()).toBe('create');
    });
  });

  describe('persistent panel modes', () => {
    it('should start in overview with nothing selected and nothing highlighted', () => {
      expect(component.panelMode()).toBe('overview');
      expect(component.selectedId()).toBeNull();
      expect(component.highlightedId()).toBeNull();
      expect(component.panelTitle()).toBe('Overview');
    });

    it('should highlight the account in account, edit and reconcile modes but not in create', () => {
      loadWith([acct(1, 'A', 1, true), acct(2, 'B', 2, true)]);

      component.openAccount(component.accounts()[1]);
      expect(component.highlightedId()).toBe(2);
      component.startEdit();
      expect(component.highlightedId()).toBe(2);
      component.startReconcile();
      expect(component.highlightedId()).toBe(2);
      component.startCreate();
      expect(component.highlightedId()).toBeNull();
    });

    it('should go Back from account to overview, and from edit and reconcile to account', () => {
      loadWith([acct(1, 'A', 1, true)]);
      component.openAccount(component.accounts()[0]);

      component.startEdit();
      component.back();
      expect(component.panelMode()).toBe('account');
      component.startReconcile();
      component.back();
      expect(component.panelMode()).toBe('account');
      component.back();
      expect(component.panelMode()).toBe('overview');
      expect(component.selectedId()).toBeNull();
    });

    it('should send Close and Escape from account, edit and reconcile to overview', () => {
      loadWith([acct(1, 'A', 1, true)]);

      for (const open of [
        (): void => component.openAccount(component.accounts()[0]),
        (): void => component.startEdit(component.accounts()[0]),
        (): void => component.startReconcile(component.accounts()[0]),
      ]) {
        open();
        component.onPanelClose();
        expect(component.panelMode()).toBe('overview');
        expect(component.selectedId()).toBeNull();
      }
    });

    it('should do nothing on Close or Escape in overview', () => {
      component.onPanelClose();

      expect(component.panelMode()).toBe('overview');
      expect(component.showClose()).toBe(false);
    });

    it('should return from create to where the user came from', () => {
      loadWith([acct(1, 'A', 1, true)]);

      component.startCreate();
      expect(component.showBack()).toBe(true);
      component.back();
      expect(component.panelMode()).toBe('overview');

      component.openAccount(component.accounts()[0]);
      component.startCreate();
      expect(component.selectedId()).toBe(1);
      component.back();
      expect(component.panelMode()).toBe('account');
    });

    it('should send Close and Escape from create to overview', () => {
      loadWith([acct(1, 'A', 1, true)]);
      component.openAccount(component.accounts()[0]);
      component.startCreate();

      component.onPanelClose();

      expect(component.panelMode()).toBe('overview');
      expect(component.selectedId()).toBeNull();
    });

    it('should return to overview when the shown account is deleted', () => {
      loadWith([acct(1, 'A', 1, true), acct(2, 'B', 2, true)]);
      component.openAccount(component.accounts()[0]);
      mockAccountApi.delete.mockReturnValue(of(undefined));

      component.deleteAccount(component.accounts()[0]);
      mockConfirmationService.confirm.mock.calls[0][0].accept!();

      expect(component.panelMode()).toBe('overview');
      expect(component.selectedId()).toBeNull();
    });
  });

  describe('no accounts', () => {
    it('should open create with no Back or Close when there are no accounts', () => {
      loadWith([]);

      expect(component.panelMode()).toBe('create');
      expect(component.onlyAddMode()).toBe(true);
      expect(component.showClose()).toBe(false);
      expect(component.showBack()).toBe(false);
    });

    it('should ignore Close and Escape while it is the only mode', () => {
      loadWith([]);

      component.onPanelClose();

      expect(component.panelMode()).toBe('create');
    });

    it('should open the new account after creating the first one, with Back and Close available', () => {
      loadWith([]);
      mockAccountApi.create.mockReturnValue(of(9));
      mockAccountApi.getAccounts.mockReturnValue(of([acct(9, 'First', 0, true)]));

      component.onSave({
        name: 'First',
        type: 'CHECKING',
        startingBalance: 0,
        currencyCode: 'USD',
        bankName: null,
      });

      expect(component.panelMode()).toBe('account');
      expect(component.selectedAccount()?.id).toBe(9);
      expect(component.showClose()).toBe(true);
      expect(component.onlyAddMode()).toBe(false);
    });

    it('should land in create, not overview, when the last account is deleted', () => {
      loadWith([acct(1, 'Only', 1, true)]);
      component.openAccount(component.accounts()[0]);
      mockAccountApi.delete.mockReturnValue(of(undefined));

      component.deleteAccount(component.accounts()[0]);
      mockConfirmationService.confirm.mock.calls[0][0].accept!();
      fixture.detectChanges();

      expect(component.panelMode()).toBe('create');
      expect(component.onlyAddMode()).toBe(true);
    });
  });

  describe('layout and states', () => {
    const aside = (): HTMLElement => fixture.nativeElement.querySelector('app-side-panel aside');
    const panelButton = (label: string): HTMLButtonElement | undefined =>
      Array.from<HTMLButtonElement>(
        fixture.nativeElement.querySelectorAll('app-side-panel button'),
      ).find((b) => b.textContent?.trim() === label || b.getAttribute('aria-label') === label);

    it('should always render the panel, showing the overview with the totals by default', () => {
      loadWith([acct(1, 'Checking', 1000, true), acct(2, 'Visa', -250, false)]);

      expect(aside().getAttribute('aria-label')).toBe('Overview');
      expect(fixture.nativeElement.querySelectorAll('app-account-overview').length).toBe(1);
      expect(
        fixture.nativeElement.querySelector('[data-testid="net-worth"]').textContent,
      ).toContain('$750.00');
    });

    it('should show the account view with Close as the one way back when a row is opened', () => {
      loadWith([acct(1, 'Checking', 100, true)]);

      component.openAccount(component.accounts()[0]);
      fixture.detectChanges();

      expect(aside().getAttribute('aria-label')).toBe('Checking');
      expect(panelButton('Close')).toBeTruthy();
      expect(panelButton('Back to overview')).toBeUndefined();
    });

    it('should show No accounts yet and the add form when there are no accounts', () => {
      loadWith([]);

      expect(fixture.nativeElement.textContent).toContain('No accounts yet');
      expect(fixture.nativeElement.querySelector('app-account-edit-form')).toBeTruthy();
      expect(aside().getAttribute('aria-label')).toBe('Add account');
    });

    it('should point the first-use description at the open form, not at an Add button', () => {
      loadWith([]);

      expect(
        fixture.nativeElement.querySelector('[data-testid="empty-state"]').textContent,
      ).toContain('Fill in the form');
    });

    it('should keep the only-add form inline, never a modal sheet with no way out', () => {
      loadWith([]);

      expect(aside().className).not.toContain('fixed');
      expect(aside().hasAttribute('aria-modal')).toBe(false);
    });

    it('should mark Save aria-disabled on the empty add form, keep it focusable and explain on click', () => {
      loadWith([acct(1, 'A', 1, true)]);
      component.startCreate();
      fixture.detectChanges();
      const save = (): HTMLButtonElement => panelButton('Add account') as HTMLButtonElement;

      expect(save().disabled).toBe(false);
      expect(save().getAttribute('aria-disabled')).toBe('true');

      save().click();
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('[data-testid="name-error"]')).toBeTruthy();

      const form = component['editForm']()!.form;
      form.controls.name.setValue('Rainy day');
      form.controls.type.setValue(component.accountTypes()[0]);
      fixture.detectChanges();

      expect(save().getAttribute('aria-disabled')).toBeNull();
    });

    it('should show the full skeleton on first load with no panel yet', () => {
      mockAccountApi.getAccounts.mockReturnValue(NEVER);
      fixture = TestBed.createComponent(AccountsComponent);

      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('[aria-busy="true"] p-skeleton')).toBeTruthy();
      expect(fixture.nativeElement.querySelector('app-side-panel')).toBeNull();
    });

    it('should keep the panel mounted and skeleton its body while a just-created account loads', () => {
      loadWith([]);
      const panelBefore = fixture.nativeElement.querySelector('app-side-panel');
      mockAccountApi.create.mockReturnValue(of(9));
      mockAccountApi.getAccounts.mockReturnValue(NEVER);
      component.onSave({ name: 'Rainy day' } as AccountCreateRequest);

      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('app-side-panel')).toBe(panelBefore);
      expect(fixture.nativeElement.querySelector('app-side-panel p-skeleton')).toBeTruthy();
    });

    it('should hide Close in overview and in the only-add mode, and show it elsewhere', () => {
      loadWith([acct(1, 'A', 1, true)]);

      expect(panelButton('Close')).toBeUndefined();

      component.openAccount(component.accounts()[0]);
      fixture.detectChanges();

      expect(panelButton('Close')).toBeTruthy();

      loadWith([]);

      expect(panelButton('Close')).toBeUndefined();
    });

    it('should show the footer only in edit, reconcile and create', () => {
      loadWith([acct(1, 'A', 1, true)]);

      expect(panelButton('Save changes')).toBeUndefined();

      component.openAccount(component.accounts()[0]);
      fixture.detectChanges();

      expect(panelButton('Save changes')).toBeUndefined();

      component.startEdit();
      fixture.detectChanges();

      expect(panelButton('Save changes')).toBeTruthy();
    });

    it('should not be a fixed sheet in overview, and be one in every other mode', () => {
      loadWith([acct(1, 'A', 1, true)]);

      expect(aside().className).not.toContain('fixed');

      component.openAccount(component.accounts()[0]);
      fixture.detectChanges();

      expect(aside().className).toContain('fixed');
    });
  });

  describe('focus', () => {
    const aside = (): HTMLElement => fixture.nativeElement.querySelector('app-side-panel aside');
    const rowButton = (): HTMLButtonElement =>
      fixture.nativeElement.querySelector('[data-testid="open-account"]');

    it('should not take focus on page load', async () => {
      loadWith([acct(1, 'A', 1, true)]);
      await fixture.whenStable();

      expect(document.activeElement).not.toBe(aside());
    });

    it('should move focus into the panel when a row is opened and back to that row on return', async () => {
      loadWith([acct(1, 'A', 1, true)]);
      const row = rowButton();
      row.focus();

      component.openAccount(component.accounts()[0]);
      fixture.detectChanges();
      await fixture.whenStable();

      expect(document.activeElement).toBe(aside());

      component.closePanel();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(document.activeElement).toBe(row);
    });

    it('should focus the panel instead when the element that opened it is gone', async () => {
      loadWith([acct(1, 'A', 1, true), acct(2, 'B', 2, true)]);
      rowButton().focus();
      component.openAccount(component.accounts()[0]);
      fixture.detectChanges();
      await fixture.whenStable();

      loadWith([acct(2, 'B', 2, true)]);
      component.closePanel();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(document.activeElement).toBe(aside());
    });

    it('should move focus into the panel on step changes (edit)', async () => {
      loadWith([acct(1, 'A', 1, true)]);
      component.openAccount(component.accounts()[0]);
      fixture.detectChanges();
      await fixture.whenStable();
      (document.activeElement as HTMLElement).blur();

      component.startEdit();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(document.activeElement).toBe(aside());
    });
  });

  describe('review fixes (persistent panel)', () => {
    it('should not wipe an open add form when the account it came from is deleted', () => {
      loadWith([acct(1, 'A', 1, true), acct(2, 'B', 2, true)]);
      component.openAccount(component.accounts()[0]);
      component.startCreate();
      fixture.detectChanges();
      const form = fixture.debugElement.query(By.directive(AccountEditFormComponent))
        .componentInstance as AccountEditFormComponent;
      form.form.patchValue({ name: 'half typed' });
      form.form.markAsDirty();
      mockAccountApi.delete.mockReturnValue(of(undefined));

      component.deleteAccount(component.accounts()[0]);
      mockConfirmationService.confirm.mock.calls[0][0].accept!();
      fixture.detectChanges();

      expect(component.panelMode()).toBe('create');
      expect(component.selectedId()).toBeNull();
      expect(form.form.getRawValue().name).toBe('half typed');
      component.back();
      expect(mockConfirmationService.confirm).toHaveBeenCalledTimes(2);
    });

    it('should return focus to the row menu button after a row-menu action closes the panel', async () => {
      loadWith([acct(1, 'A', 1, true)]);
      const menuButton = fixture.nativeElement.querySelector(
        '[data-testid="account-menu"]',
      ) as HTMLButtonElement;
      menuButton.focus();
      menuButton.click();
      fixture.detectChanges();
      const item = document.createElement('a');
      item.setAttribute('role', 'menuitem');
      const menu = document.createElement('ul');
      menu.setAttribute('role', 'menu');
      menu.appendChild(item);
      document.body.appendChild(menu);
      item.tabIndex = 0;
      item.focus();

      component.startEdit(component.accounts()[0]);
      menu.remove();
      fixture.detectChanges();
      await fixture.whenStable();
      component.closePanel();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(document.activeElement).toBe(menuButton);
    });
  });

  describe('opening an account from a link', () => {
    const openFresh = (params: Params): AccountsComponent => {
      routeParams = params;
      mockAccountApi.getAccounts.mockReturnValue(
        of([acct(1, 'Checking', 100, true), acct(2, 'Savings', 500, true)]),
      );
      fixture = TestBed.createComponent(AccountsComponent);
      fixture.detectChanges();
      return fixture.componentInstance;
    };

    it('should open the account named by accountId after the first load', () => {
      const c = openFresh({ accountId: '2' });

      expect(c.panelMode()).toBe('account');
      expect(c.selectedId()).toBe(2);
    });

    it('should ignore an unknown or malformed accountId', () => {
      const unknown = openFresh({ accountId: '999' });
      const malformed = openFresh({ accountId: 'abc' });

      expect(unknown.panelMode()).toBe('overview');
      expect(malformed.panelMode()).toBe('overview');
    });

    it('should not reopen it after a reload', () => {
      const c = openFresh({ accountId: '2' });
      c.closePanel();

      c.loadAccounts();
      fixture.detectChanges();

      expect(c.panelMode()).toBe('overview');
    });

    it('should open nothing when there is no accountId', () => {
      const c = openFresh({});

      expect(c.panelMode()).toBe('overview');
      expect(mockConfirmationService.confirm).not.toHaveBeenCalled();
    });
  });

  it('should keep the data and offer a retry when a refresh of the same view fails (PF-1068)', () => {
    mockAccountApi.getAccounts.mockReturnValue(of([acct(1, 'Checking', 100, true)]));
    component.loadAccounts();
    mockAccountApi.getAccounts.mockClear();
    mockAccountApi.getAccounts.mockReturnValueOnce(throwError(() => new Error('down')));
    component.loadAccounts();
    fixture.detectChanges();

    expect(component.accounts()).toHaveLength(1);
    expect(fixture.nativeElement.querySelector('app-page-error-state')).toBeNull();
    expect(mockToast.error).toHaveBeenCalledExactlyOnceWith(
      "Couldn't refresh",
      'Showing what was loaded before.',
      expect.objectContaining({ label: 'Retry' }),
    );

    mockToast.error.mock.calls[0][2]!.run();
    fixture.detectChanges();

    expect(mockAccountApi.getAccounts).toHaveBeenCalledTimes(2);
  });

  describe('a slow save that finishes after another panel was opened (PF-1185)', () => {
    const open = (action: 'startCreate' | 'startEdit' | 'startBalance'): Subject<never> => {
      const response = new Subject<never>();
      mockAccountApi.create.mockReturnValue(response);
      mockAccountApi.update.mockReturnValue(response);
      mockAccountApi.recordBalance.mockReturnValue(response);
      mockAccountApi.getAccounts.mockReturnValue(
        of([
          { ...acct(1, 'Roth', 100, true), balanceMode: 'MANUAL' } as Account,
          acct(2, 'Visa', -50, false),
        ]),
      );
      component.loadAccounts();
      component[action](component.accounts()[0]);
      return response;
    };

    it.each(['startCreate', 'startEdit', 'startBalance'] as const)(
      'should leave the other panel and its edits alone after %s',
      (action) => {
        const response = open(action);
        if (action === 'startBalance') component.onBalanceRecorded({} as BalanceEntryRequest);
        else component.onSave({} as AccountCreateRequest);
        component.startEdit(component.accounts()[1]);
        fixture.detectChanges();
        const form = fixture.debugElement.query(By.directive(AccountEditFormComponent))
          .componentInstance.form;
        form.markAsDirty();
        mockAccountApi.getAccounts.mockClear();

        response.next(1 as never);
        response.complete();

        expect(component.panelMode()).toBe('edit');
        expect(component.selectedAccount()?.id).toBe(2);
        expect(form.dirty).toBe(true);
        expect(mockToast.success).toHaveBeenCalledTimes(1);
        expect(mockAccountApi.getAccounts).toHaveBeenCalledTimes(1);
      },
    );
  });
});
