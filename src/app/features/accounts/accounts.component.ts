import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  DestroyRef,
  inject,
  Injector,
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
import { ToastService } from '@core/services/toast.service';
import { ScreenToolbarComponent } from '@shared/components/screen-toolbar/screen-toolbar';
import { finalize, forkJoin } from 'rxjs';
import { EmptyStateComponent } from '@shared/components/empty-state/empty-state.component';
import { PageErrorStateComponent } from '@shared/components/page-error-state/page-error-state.component';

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
  saving: WritableSignal<boolean> = signal(false);

  balanceHistory: WritableSignal<AccountSnapshot[]> = signal([]);

  panelMode: WritableSignal<PanelMode> = signal('overview');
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

  private readonly injector: Injector = inject(Injector);
  private readonly panel = viewChild(SidePanelComponent);
  private readonly list = viewChild(AccountListComponent);

  private focusReturn: HTMLElement | null = null;

  private readonly editForm = viewChild<AccountEditFormComponent>('editForm');
  private readonly reconcileForm = viewChild<AccountReconcileFormComponent>('reconcileForm');
  private readonly balanceForm = viewChild<AccountBalanceFormComponent>('balanceForm');

  constructor() {
    effect((): void => {
      if (this.isEmpty() && this.panelMode() !== 'create') {
        untracked((): void => this.panelMode.set('create'));
      }
    });
  }

  ngOnInit(): void {
    this.loadAccounts();
  }

  loadAccounts(): void {
    this.loading.set(true);
    this.loadError.set(false);

    forkJoin({
      accounts: this.accountApi.getAccounts(true),
      accountTypes: this.accountApi.getAccountTypes(),
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => this.loading.set(false)),
      )
      .subscribe({
        next: ({ accounts, accountTypes }): void => {
          this.accounts.set(accounts);
          this.accountTypes.set(accountTypes);
          this.closePanelIfAccountGone(accounts);
          this.openLinkedAccount(accounts);
          this.refreshHistory();
        },
        error: (error: unknown): void => {
          console.error('Error loading accounts:', error);
          if (this.accounts().length > 0) this.toast.error('Failed to load accounts');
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
    this.confirmDiscardIfDirty((): void => {
      this.select(account);
      this.go('account');
    });
  }

  startEdit(account?: Account): void {
    if (this.panelMode() === 'edit' && (!account || account.id === this.selectedId())) return;
    this.confirmDiscardIfDirty((): void => {
      if (account) this.select(account);
      this.go('edit');
    });
  }

  startReconcile(account?: Account): void {
    const target: Account | null = account ?? this.selectedAccount();
    if (target?.balanceMode === 'MANUAL') {
      this.startBalance(account);
      return;
    }
    if (this.panelMode() === 'reconcile' && (!account || account.id === this.selectedId())) return;
    this.confirmDiscardIfDirty((): void => {
      if (account) this.select(account);
      this.go('reconcile');
    });
  }

  startBalance(account?: Account): void {
    if (this.panelMode() === 'balance' && (!account || account.id === this.selectedId())) return;
    this.confirmDiscardIfDirty((): void => {
      if (account) this.select(account);
      this.go('balance');
    });
  }

  startCreate(): void {
    if (this.panelMode() === 'create') return;
    this.confirmDiscardIfDirty((): void => this.go('create'));
  }

  back(): void {
    const mode: PanelMode = this.panelMode();
    if (mode === 'overview') return;
    this.confirmDiscardIfDirty((): void => {
      if (mode === 'account') {
        this.closePanel();
      } else if (mode === 'create' && this.selectedId() === null) {
        this.go('overview');
      } else {
        this.go('account');
      }
    });
  }

  closePanel(): void {
    this.selectedId.set(null);
    this.go('overview');
  }

  onPanelClose(): void {
    if (this.panelMode() === 'overview' || this.onlyAddMode()) return;
    const mode: PanelMode = this.panelMode();
    this.confirmDiscardIfDirty((discarded: boolean): void => {
      if (discarded && mode !== 'create' && this.selectedId() !== null) {
        this.go('account');
      } else {
        this.closePanel();
      }
    });
  }

  viewTransactions(account: Account): void {
    this.confirmDiscardIfDirty((): void => {
      void this.router.navigate(['/transactions'], {
        queryParams: { accountId: account.id, period: 'all' },
      });
    });
  }

  private go(mode: PanelMode): void {
    if (this.panelMode() === 'overview' && mode !== 'overview') {
      let opener: HTMLElement | null = document.activeElement as HTMLElement | null;
      if (!opener?.isConnected || opener.closest('[role="menu"]')) {
        opener = this.list()?.lastMenuTrigger ?? opener;
      }
      this.focusReturn = opener;
    }
    this.panelMode.set(mode);
    afterNextRender(
      (): void => {
        const target: HTMLElement | null = this.focusReturn;
        if (mode === 'overview' && target?.isConnected) {
          target.focus();
        } else {
          this.panel()?.focus();
        }
        if (mode === 'overview') this.focusReturn = null;
      },
      { injector: this.injector },
    );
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
    this.go('account');
    this.loadAccounts();
  }

  onBalanceRecorded(request: BalanceEntryRequest): void {
    if (this.saving()) return;
    this.saving.set(true);
    this.accountApi
      .recordBalance(request)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => this.saving.set(false)),
      )
      .subscribe({
        next: (): void => {
          this.toast.success('Balance updated');
          this.balanceForm()?.form.markAsPristine();
          this.go('account');
          this.loadAccounts();
        },
        error: (error: HttpErrorResponse): void => {
          console.error('Error recording balance:', error);
          if (error.status === 409) {
            this.toast.error(
              'This account was changed elsewhere. Reload the accounts and try again.',
            );
            this.loadAccounts();
          } else {
            this.toast.error(error.error?.detail || 'Failed to update balance');
          }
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
    if (this.saving()) return;
    this.saving.set(true);
    this.accountApi
      .create(data)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => this.saving.set(false)),
      )
      .subscribe({
        next: (newId: number): void => {
          this.toast.success('Account created successfully');
          this.editForm()?.form.markAsPristine();
          this.selectedId.set(newId);
          this.go('account');
          this.loadAccounts();
        },
        error: (error: HttpErrorResponse): void => {
          console.error('Error creating account:', error);
          this.toast.error(error.error?.detail || 'Failed to create account');
        },
      });
  }

  private editAccount(data: AccountUpdateRequest): void {
    if (this.saving()) return;
    this.saving.set(true);
    this.accountApi
      .update(data)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => this.saving.set(false)),
      )
      .subscribe({
        next: (): void => {
          this.toast.success('Account updated successfully');
          this.editForm()?.form.markAsPristine();
          this.go('account');
          this.loadAccounts();
        },
        error: (error: HttpErrorResponse): void => {
          console.error('Error updating account:', error);
          this.toast.error(error.error?.detail || 'Failed to update account');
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
      accept: (): void => {
        this.accountApi
          .delete(account.id)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: (): void => {
              this.accounts.set(
                this.accounts().filter((a: Account): boolean => a.id !== account.id),
              );
              this.toast.success('Account deleted successfully');
              if (this.selectedId() === account.id) {
                if (this.panelMode() === 'create') {
                  this.selectedId.set(null);
                } else {
                  this.closePanel();
                }
              }
            },
            error: (error: HttpErrorResponse): void => {
              console.error('Error deleting account:', error);
              this.toast.error(error.error?.detail || 'Failed to delete account');
            },
          });
      },
    });
  }

  private closePanelIfAccountGone(accounts: Account[]): void {
    const id: number | null = this.selectedId();
    if (id === null || this.panelMode() === 'create') return;
    if (accounts.some((a: Account): boolean => a.id === id)) return;
    this.closePanel();
    this.toast.error('That account no longer exists.');
  }

  private confirmDiscardIfDirty(proceed: (discarded: boolean) => void): void {
    const mode: PanelMode = this.panelMode();
    const dirty: boolean =
      ((mode === 'edit' || mode === 'create') && !!this.editForm()?.form.dirty) ||
      (mode === 'reconcile' && !!this.reconcileForm()?.form.dirty) ||
      (mode === 'balance' && !!this.balanceForm()?.form.dirty);
    if (!dirty) {
      proceed(false);
      return;
    }
    this.confirmationService.confirm({
      header: 'Discard changes?',
      message: 'You have unsaved changes. Discard them?',
      acceptLabel: 'Discard',
      rejectLabel: 'Keep editing',
      acceptButtonStyleClass: 'p-button-danger',
      accept: (): void => proceed(true),
    });
  }
}

export type PanelMode = 'overview' | 'account' | 'edit' | 'reconcile' | 'balance' | 'create';
