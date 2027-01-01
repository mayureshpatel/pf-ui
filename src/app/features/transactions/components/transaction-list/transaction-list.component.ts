import { SkeletonModule } from 'primeng/skeleton';
import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  InputSignal,
  output,
  OutputEmitterRef,
  Signal,
} from '@angular/core';
import { GridHighlights, NO_HIGHLIGHTS } from '../../utils/grid-highlights';
import { RuleCoverage, Transaction, TransactionType } from '@models/transaction.model';
import { FormatTransactionTypeAmountPipe } from '@shared/pipes/format-transaction-type-amount.pipe';
import { FormatCurrencyPipe } from '@shared/pipes/format-currency.pipe';
import { getCategoryColor } from '@shared/utils/category.utils';
import { DayGroup, groupByDay } from '../../utils/transaction-day-groups';

interface SortColumn {
  field: string;
  label: string;
  hideOnPhone?: boolean;
  hideBelowLg?: boolean;
}

@Component({
  selector: 'app-transaction-list',
  standalone: true,
  imports: [FormatTransactionTypeAmountPipe, FormatCurrencyPipe, NgTemplateOutlet, SkeletonModule],
  providers: [FormatCurrencyPipe],
  templateUrl: './transaction-list.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransactionListComponent {
  protected readonly categoryColor = getCategoryColor;
  readonly transactions: InputSignal<Transaction[]> = input.required<Transaction[]>();
  readonly sort: InputSignal<string> = input.required<string>();
  readonly page: InputSignal<number> = input.required<number>();
  readonly pageCount: InputSignal<number> = input.required<number>();
  readonly selectedIds: InputSignal<number[]> = input.required<number[]>();
  readonly loading: InputSignal<boolean> = input.required<boolean>();

  readonly highlights: InputSignal<GridHighlights> = input<GridHighlights>(NO_HIGHLIGHTS);

  readonly coverage: InputSignal<ReadonlyMap<number, RuleCoverage>> = input<
    ReadonlyMap<number, RuleCoverage>
  >(new Map());

  readonly compact: InputSignal<boolean> = input<boolean>(false);

  readonly sortChange: OutputEmitterRef<string> = output<string>();

  readonly selectionChange: OutputEmitterRef<number[]> = output<number[]>();

  readonly openTransaction: OutputEmitterRef<Transaction> = output<Transaction>();

  readonly pickCategory: OutputEmitterRef<Transaction> = output<Transaction>();

  readonly TransactionType = TransactionType;

  readonly columns: SortColumn[] = [
    { field: 'description', label: 'Description', hideOnPhone: true },
    { field: 'merchant.name', label: 'Merchant' },
    { field: 'category.name', label: 'Category' },
    { field: 'account.name', label: 'Account', hideOnPhone: true, hideBelowLg: true },
    { field: 'amount', label: 'Amount' },
  ];

  readonly sortField: Signal<string> = computed((): string => this.sort().split(',')[0]);
  readonly sortDirection: Signal<'asc' | 'desc'> = computed((): 'asc' | 'desc' =>
    this.sort().split(',')[1] === 'asc' ? 'asc' : 'desc',
  );
  readonly grouped: Signal<boolean> = computed((): boolean => this.sortField() === 'date');

  readonly groups: Signal<DayGroup[]> = computed((): DayGroup[] => {
    if (this.grouped()) {
      return groupByDay(this.transactions(), {
        today: new Date(),
        page: this.page(),
        pageCount: this.pageCount(),
      });
    }
    return [{ key: 'flat', label: '', net: 0, partial: false, transactions: this.transactions() }];
  });

  readonly allSelected: Signal<boolean> = computed(
    (): boolean =>
      this.transactions().length > 0 && this.transactions().every((t) => this.isSelected(t.id)),
  );

  readonly someSelected: Signal<boolean> = computed(
    (): boolean => !this.allSelected() && this.transactions().some((t) => this.isSelected(t.id)),
  );

  readonly skeletonRows: number[] = [0, 1, 2, 3, 4, 5, 6, 7];

  readonly visibleColumns: Signal<SortColumn[]> = computed((): SortColumn[] =>
    this.columns.filter((c: SortColumn): boolean => !(this.compact() && c.field === 'description')),
  );

  readonly columnCount: Signal<number> = computed(
    (): number => 5 + (this.compact() ? 0 : 2) + (this.grouped() ? 0 : 1),
  );

  private lastClickedIndex: number | null = null;
  private readonly currency: FormatCurrencyPipe = new FormatCurrencyPipe();

  constructor() {
    effect((): void => {
      this.transactions();
      this.lastClickedIndex = null;
    });
  }

  isInflow(txn: Transaction): boolean {
    return (
      txn.type === TransactionType.INCOME ||
      txn.type === TransactionType.CONTRIBUTION ||
      txn.type === TransactionType.EMPLOYER_CONTRIBUTION ||
      txn.type === TransactionType.EARNINGS ||
      txn.type === TransactionType.REFUND
    );
  }

  rowLabel(txn: Transaction): string {
    const name: string = txn.merchant?.name ?? txn.description;
    return `Select ${name}, ${this.currency.transform(txn.amount)}, ${txn.date.substring(0, 10)}`;
  }

  isSelected(id: number): boolean {
    return this.selectedIds().includes(id);
  }

  hasTags(txn: Transaction): boolean {
    return (txn.tags?.length ?? 0) > 0;
  }

  isRefund(txn: Transaction): boolean {
    return txn.type === TransactionType.REFUND;
  }

  isTransfer(txn: Transaction): boolean {
    return (
      txn.type === TransactionType.TRANSFER ||
      txn.type === TransactionType.TRANSFER_IN ||
      txn.type === TransactionType.TRANSFER_OUT
    );
  }

  onSort(field: string): void {
    const initial: string = field === 'merchant.name' ? 'asc' : 'desc';
    const direction: string =
      field === this.sortField() ? (this.sortDirection() === 'desc' ? 'asc' : 'desc') : initial;
    this.sortChange.emit(`${field},${direction}`);
  }

  onCardSortField(field: string): void {
    if (field === 'date') {
      this.onShowByDate();
    } else {
      this.onSort(field);
    }
  }

  onShowByDate(): void {
    this.sortChange.emit('date,desc');
  }

  onToggleDateOrder(): void {
    this.sortChange.emit(`date,${this.sortDirection() === 'desc' ? 'asc' : 'desc'}`);
  }

  onRowCheckbox(index: number, event: MouseEvent): void {
    const rows: Transaction[] = this.transactions();
    const id: number = rows[index].id;
    const current: number[] = this.selectedIds();

    if (event.shiftKey && this.lastClickedIndex !== null) {
      const from: number = Math.min(this.lastClickedIndex, index);
      const to: number = Math.max(this.lastClickedIndex, index);
      const range: number[] = rows.slice(from, to + 1).map((t) => t.id);
      this.selectionChange.emit([...new Set([...current, ...range])]);
    } else {
      this.selectionChange.emit(
        current.includes(id) ? current.filter((x) => x !== id) : [...current, id],
      );
    }
    this.lastClickedIndex = index;
  }

  coverText(coverage: RuleCoverage): string {
    if (coverage.categoryRuleCovers && coverage.merchantRuleCovers) {
      return 'Covered by a category rule and a merchant rule';
    }
    return coverage.categoryRuleCovers
      ? 'Covered by a category rule'
      : 'Covered by a merchant rule';
  }

  missingCategory(txn: Transaction): boolean {
    return this.highlights().noCategory && !txn.category && !this.isTransfer(txn);
  }

  missingMerchant(txn: Transaction): boolean {
    return this.highlights().noMerchant && !txn.merchant;
  }

  onHeaderCheckbox(): void {
    this.selectionChange.emit(this.allSelected() ? [] : this.transactions().map((t) => t.id));
  }

  onPickCategory(txn: Transaction, event: Event): void {
    event.stopPropagation();
    this.pickCategory.emit(txn);
  }

  indexOf(txn: Transaction): number {
    return this.transactions().indexOf(txn);
  }
}
