import {
  ChangeDetectionStrategy,
  Component,
  input,
  InputSignal,
  output,
  OutputEmitterRef,
  signal,
  viewChild,
  WritableSignal,
} from '@angular/core';
import { MenuItem } from 'primeng/api';
import { Menu, MenuModule } from 'primeng/menu';
import { Account } from '@models/account.model';
import { FormatCurrencyPipe } from '@shared/pipes/format-currency.pipe';
import { AccountGroup, bankLabel } from '../../utils/account-totals';

@Component({
  selector: 'app-account-list',
  standalone: true,
  imports: [MenuModule, FormatCurrencyPipe],
  templateUrl: './account-list.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountListComponent {
  readonly groups: InputSignal<AccountGroup[]> = input.required<AccountGroup[]>();
  readonly selectedId: InputSignal<number | null> = input.required<number | null>();
  readonly loading: InputSignal<boolean> = input.required<boolean>();

  readonly openAccount: OutputEmitterRef<Account> = output<Account>();
  readonly viewTransactions: OutputEmitterRef<Account> = output<Account>();
  readonly reconcileAccount: OutputEmitterRef<Account> = output<Account>();
  readonly editAccount: OutputEmitterRef<Account> = output<Account>();
  readonly deleteAccount: OutputEmitterRef<Account> = output<Account>();

  private readonly menu = viewChild<Menu>('menu');

  menuModel: MenuItem[] = [];

  readonly bankLabel = bankLabel;

  menuItemsFor(account: Account): MenuItem[] {
    return [
      {
        label: 'View transactions',
        icon: 'pi pi-list',
        command: (): void => this.viewTransactions.emit(account),
      },
      {
        label: account.balanceMode === 'MANUAL' ? 'Update balance' : 'Reconcile',
        icon: 'pi pi-sync',
        command: (): void => this.reconcileAccount.emit(account),
      },
      { label: 'Edit', icon: 'pi pi-pencil', command: (): void => this.editAccount.emit(account) },
      {
        label: 'Delete',
        icon: 'pi pi-trash',
        command: (): void => this.deleteAccount.emit(account),
      },
    ];
  }

  readonly menuOpenId: WritableSignal<number | null> = signal<number | null>(null);
  menuAccountId: number | null = null;

  lastMenuTrigger: HTMLElement | null = null;

  toggleMenu(event: Event, account: Account): void {
    event.stopPropagation();
    this.lastMenuTrigger = event.currentTarget as HTMLElement | null;
    this.menuAccountId = account.id;
    this.menuModel = this.menuItemsFor(account);
    this.menu()?.toggle(event);
  }
}
