import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  DestroyRef,
  inject,
  OnInit,
  Signal,
  signal,
  untracked,
  viewChild,
  WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { SkeletonModule } from 'primeng/skeleton';
import { ConfirmationService } from 'primeng/api';
import {
  Account,
  AccountCreateRequest,
  AccountSnapshot,
  AccountType,
  AccountUpdateRequest,
  BalanceEntryRequest,
} from '@models/account.model';
import { AccountApiService } from './services/account-api.service';
import { AccountOverviewComponent } from './components/account-overview/account-overview.component';
import { AccountListComponent } from './components/account-list/account-list.component';
import { AccountSummaryViewComponent } from './components/account-summary-view/account-summary-view.component';
import { AccountEditFormComponent } from './components/account-edit-form/account-edit-form.component';
import { AccountBalanceFormComponent } from './components/account-balance-form/account-balance-form.component';
import { AccountReconcileFormComponent } from './components/account-reconcile-form/account-reconcile-form.component';
import { SidePanelComponent } from '@shared/components/side-panel/side-panel.component';
import { AccountGroup, AccountTotals, accountTotals, groupAccounts } from './utils/account-totals';
import { deleteWarning } from './utils/delete-warning';
import { PagePanel } from '@core/services/page-panel';
import { PageSave } from '@core/services/page-save';
import { ToastService } from '@core/services/toast.service';
import { ScreenToolbarComponent } from '@shared/components/screen-toolbar/screen-toolbar';
import { finalize, forkJoin } from 'rxjs';
import { EmptyStateComponent } from '@shared/components/empty-state/empty-state.component';
import { PageErrorStateComponent } from '@shared/components/page-error-state/page-error-state.component';
import { SKIP_TOAST_OPTIONS } from '@core/auth/error-toast';
import { LoadedView } from '@shared/utils/loaded-view';

@Component({
  selector: 'app-accounts',
  standalone: true,
  imports: [
    ButtonModule,
    SkeletonModule,
    ScreenToolbarComponent,
    PageErrorStateComponent,
    EmptyStateComponent,
    SidePanelComponent,
    AccountOverviewComponent,
    AccountListComponent,
    AccountSummaryViewComponent,
    AccountEditFormComponent,
    AccountReconcileFormComponent,
    AccountBalanceFormComponent,
  ],
  templateUrl: './accounts.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountsComponent implements OnInit {
  private readonly accountApi: AccountApiService = inject(AccountApiService);
  private readonly toast: ToastService = inject(ToastService);
  private readonly confirmationService: ConfirmationService = inject(ConfirmationService);
  private readonly destroyRef: DestroyRef = inject(DestroyRef);
  private readonly router: Router = inject(Router);
  private readonly route: ActivatedRoute = inject(ActivatedRoute);
  private linkedAccountHandled = false;

  accounts: WritableSignal<Account[]> = signal([]);
  accountTypes: WritableSignal<AccountType[]> = signal([]);
  loading: WritableSignal<boolean> = signal(false);
  loadError: WritableSignal<boolean> = signal(false);
  private readonly changes: PageSave = new PageSave();
  readonly saving: Signal<boolean> = this.changes.saving;

  balanceHistory: WritableSignal<AccountSnapshot[]> = signal([]);

  private readonly pagePanel: PagePanel<PanelMode> = new PagePanel<PanelMode>({
    closed: 'overview',
    dirty: (mode: PanelMode): boolean =>
      ((mode === 'edit' || mode === 'create') && !!this.editForm()?.form.dirty) ||
      (mode === 'reconcile' && !!this.reconcileForm()?.form.dirty) ||
      (mode === 'balance' && !!this.balanceForm()?.form.dirty),
    focus: (): void => this.panel()?.focus(),
    opener: (): HTMLElement | null => this.menuOpener(),
    saving: (): boolean => this.saving() || !!this.reconcileForm()?.saving(),
  });
  readonly panelMode: Signal<PanelMode> = this.pagePanel.mode;
  selectedId: WritableSignal<number | null> = signal(null);

  selectedAccount: Signal<Account | null> = computed(
    (): Account | null =>
      this.accounts().find((a: Account): boolean => a.id === this.selectedId()) ?? null,
  );
  totals: Signal<AccountTotals> = computed((): AccountTotals => accountTotals(this.accounts()));
  groups: Signal<AccountGroup[]> = computed((): AccountGroup[] => groupAccounts(this.accounts()));
  isEmpty: Signal<boolean> = computed(
    (): boolean => this.accounts().length === 0 && !this.loading() && !this.loadError(),
  );

  highlightedId: Signal<number | null> = computed((): number | null =>
    ['account', 'edit', 'reconcile', 'balance'].includes(this.panelMode())
      ? this.selectedId()
      : null,
  );

  onlyAddMode: Signal<boolean> = computed(
    (): boolean => this.accounts().length === 0 && !this.loading() && this.panelMode() === 'create',
  );

  panelValid: Signal<boolean> = computed((): boolean => {
    const mode: PanelMode = this.panelMode();
    return mode === 'create' || mode === 'edit' ? (this.editForm()?.valid() ?? true) : true;
  });

  showClose: Signal<boolean> = computed(
    (): boolean => this.panelMode() !== 'overview' && !this.onlyAddMode(),
  );

  showBack: Signal<boolean> = computed(
    (): boolean => this.panelMode() !== 'overview' && !this.onlyAddMode(),
  );

  panelTitle: Signal<string> = computed((): string => {
    const name: string = this.selectedAccount()?.name ?? 'account';
    switch (this.panelMode()) {
      case 'overview':
        return 'Overview';
      case 'create':
        return 'Add account';
      case 'edit':
        return `Edit ${name}`;
      case 'reconcile':
        return `Reconcile ${name}`;
      case 'balance':
        return `Update balance, ${name}`;
      default:
        return this.selectedAccount()?.name ?? 'Account';
    }
  });

  private readonly panel = viewChild(SidePanelComponent);
  private readonly list = viewChild(AccountListComponent);

  private readonly editForm = viewChild<AccountEditFormComponent>('editForm');
  private readonly reconcileForm = viewChild<AccountReconcileFormComponent>('reconcileForm');
  private readonly balanceForm = viewChild<AccountBalanceFormComponent>('balanceForm');

  canLeave(): Promise<boolean> {
    return this.pagePanel.canLeave();
  }

  constructor() {
    effect((): void => {
      if (this.isEmpty() && this.panelMode() !== 'create') {
        untracked((): void => this.pagePanel.go('create', false));
      }
    });
  }

  ngOnInit(): void {
    this.loadAccounts();
  }

  private readonly loadedView = new LoadedView(this.toast);

  loadAccounts(): void {
    this.loading.set(true);
    this.loadError.set(false);

    forkJoin({
      accounts: this.accountApi.getAccounts(SKIP_TOAST_OPTIONS),
      accountTypes: this.accountApi.getAccountTypes(),
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => this.loading.set(false)),
      )
      .subscribe({
        next: ({ accounts, accountTypes }): void => {
          this.accounts.set(accounts);
          this.loadedView.loaded('accounts');
          this.accountTypes.set(accountTypes);
          this.closePanelIfAccountGone(accounts);
          this.openLinkedAccount(accounts);
          this.refreshHistory();
        },
        error: (error: unknown): void => {
          console.error('Error loading accounts:', error);
          if (this.loadedView.keepAfterFailure('accounts', (): void => this.loadAccounts())) return;
          this.loadError.set(true);
        },
      });
  }

  private openLinkedAccount(accounts: Account[]): void {
    if (this.linkedAccountHandled) return;
    this.linkedAccountHandled = true;
    const raw: unknown = this.route.snapshot.queryParams['accountId'];
    const id: number = /^\d+$/.test(String(raw)) ? Number(raw) : NaN;
    const account: Account | undefined = accounts.find((a: Account): boolean => a.id === id);
    if (account) this.openAccount(account);
  }

  openAccount(account: Account): void {
    if (this.panelMode() === 'account' && this.selectedId() === account.id) return;
    this.pagePanel.confirmDiscard((): void => {
      this.select(account);
      this.pagePanel.go('account');
    });
  }

  startEdit(account?: Account): void {
    if (this.panelMode() === 'edit' && (!account || account.id === this.selectedId())) return;
    this.pagePanel.confirmDiscard((): void => {
      if (account) this.select(account);
      this.pagePanel.go('edit');
    });
  }

  startReconcile(account?: Account): void {
    const target: Account | null = account ?? this.selectedAccount();
    if (target?.balanceMode === 'MANUAL') {
      this.startBalance(account);
      return;
    }
    if (this.panelMode() === 'reconcile' && (!account || account.id === this.selectedId())) return;
    this.pagePanel.confirmDiscard((): void => {
      if (account) this.select(account);
      this.pagePanel.go('reconcile');
    });
  }

  startBalance(account?: Account): void {
    if (this.panelMode() === 'balance' && (!account || account.id === this.selectedId())) return;
    this.pagePanel.confirmDiscard((): void => {
      if (account) this.select(account);
      this.pagePanel.go('balance');
    });
  }

  startCreate(): void {
    if (this.panelMode() === 'create') return;
    this.pagePanel.confirmDiscard((): void => this.pagePanel.go('create'));
  }

  back(): void {
    const mode: PanelMode = this.panelMode();
    if (mode === 'overview') return;
    this.pagePanel.confirmDiscard((): void => {
      if (mode === 'account') {
        this.closePanel();
      } else if (mode === 'create' && this.selectedId() === null) {
        this.pagePanel.go('overview');
      } else {
        this.pagePanel.go('account');
      }
    });
  }

  closePanel(): void {
    this.selectedId.set(null);
    this.pagePanel.go('overview');
  }

  onPanelClose(): void {
    if (this.panelMode() === 'overview' || this.onlyAddMode()) return;
    const mode: PanelMode = this.panelMode();
    const edited: boolean = this.pagePanel.dirty();
    this.pagePanel.confirmDiscard((): void => {
      if (edited && mode !== 'create' && this.selectedId() !== null) {
        this.pagePanel.go('account');
      } else {
        this.closePanel();
      }
    });
  }

  viewTransactions(account: Account): void {
    this.pagePanel.confirmDiscard((): void => {
      void this.router.navigate(['/transactions'], {
        queryParams: { accountId: account.id, period: 'all' },
      });
    });
  }

  onPanelSave(): void {
    if (this.panelMode() === 'reconcile') {
      this.reconcileForm()?.submit();
    } else if (this.panelMode() === 'balance') {
      this.balanceForm()?.submit();
    } else {
      this.editForm()?.submit();
    }
  }

  onSave(formData: AccountCreateRequest | AccountUpdateRequest): void {
    if (this.panelMode() === 'create') {
      this.createAccount(formData as AccountCreateRequest);
    } else {
      this.editAccount(formData as AccountUpdateRequest);
    }
  }

  onReconciled(_event: { adjustment: number }): void {
    this.pagePanel.go('account');
    this.loadAccounts();
  }

  onBalanceRecorded(request: BalanceEntryRequest): void {
    const stillHere: () => boolean = this.pagePanel.watchSession();
    this.changes.run(() => this.accountApi.recordBalance(request), {
      success: 'Balance updated',
      fallback: 'Failed to update balance',
      reason: (error: HttpErrorResponse): string | null =>
        error.status === 409
          ? 'This account was changed elsewhere. Reload the accounts and try again.'
          : null,
      onDone: (): void => {
        if (stillHere()) {
          this.balanceForm()?.form.markAsPristine();
          this.pagePanel.go('account');
        }
        this.loadAccounts();
      },
      onFail: (error: HttpErrorResponse): boolean => {
        if (error.status === 409) this.loadAccounts();
        return false;
      },
    });
  }

  private select(account: Account): void {
    if (this.selectedId() === account.id) return;
    this.selectedId.set(account.id);
    this.balanceHistory.set([]);
    this.refreshHistory();
  }

  private refreshHistory(): void {
    const account: Account | null = this.selectedAccount();
    if (account?.balanceMode !== 'MANUAL') {
      this.balanceHistory.set([]);
      return;
    }
    this.accountApi
      .getBalanceHistory(account.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (history: AccountSnapshot[]): void => {
          if (this.selectedId() === account.id) this.balanceHistory.set(history);
        },
        error: (error: unknown): void => {
          console.error('Error loading balance history:', error);
          this.toast.error('Failed to load balance history');
        },
      });
  }

  onReloadRequested(): void {
    this.loadAccounts();
  }

  private createAccount(data: AccountCreateRequest): void {
    const stillHere: () => boolean = this.pagePanel.watchSession();
    this.changes.run(() => this.accountApi.create(data), {
      success: 'Account created successfully',
      fallback: 'Failed to create account',
      onDone: (newId: number): void => {
        if (stillHere()) {
          this.editForm()?.form.markAsPristine();
          this.selectedId.set(newId);
          this.pagePanel.go('account');
        }
        this.loadAccounts();
      },
    });
  }

  private editAccount(data: AccountUpdateRequest): void {
    const stillHere: () => boolean = this.pagePanel.watchSession();
    this.changes.run(() => this.accountApi.update(data), {
      success: 'Account updated successfully',
      fallback: 'Failed to update account',
      onDone: (): void => {
        if (stillHere()) {
          this.editForm()?.form.markAsPristine();
          this.pagePanel.go('account');
        }
        this.loadAccounts();
      },
    });
  }

  deleteAccount(account: Account): void {
    this.confirmationService.confirm({
      header: `Delete ${account.name}?`,
      message: `${deleteWarning(account.transactionCount)} It cannot be undone.`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-danger',
      accept: (): void => this.performDelete(account),
    });
  }

  private performDelete(account: Account): void {
    this.changes.run(() => this.accountApi.delete(account.id), {
      success: 'Account deleted successfully',
      fallback: 'Failed to delete account',
      onDone: (): void => {
        this.accounts.set(this.accounts().filter((a: Account): boolean => a.id !== account.id));
        if (this.selectedId() !== account.id) return;
        if (this.panelMode() === 'create') {
          this.selectedId.set(null);
        } else {
          this.closePanel();
        }
      },
    });
  }

  private menuOpener(): HTMLElement | null {
    const focused: HTMLElement | null = document.activeElement as HTMLElement | null;
    const inMenu: boolean = !focused?.isConnected || focused.closest('[role="menu"]') !== null;
    return (inMenu ? this.list()?.lastMenuTrigger : null) ?? focused;
  }

  private closePanelIfAccountGone(accounts: Account[]): void {
    const id: number | null = this.selectedId();
    if (id === null || this.panelMode() === 'create') return;
    if (accounts.some((a: Account): boolean => a.id === id)) return;
    this.closePanel();
    this.toast.error('That account no longer exists.');
  }
}

export type PanelMode = 'overview' | 'account' | 'edit' | 'reconcile' | 'balance' | 'create';
