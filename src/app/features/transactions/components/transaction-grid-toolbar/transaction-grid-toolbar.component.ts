import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  InputSignal,
  signal,
  Signal,
  WritableSignal,
  output,
  OutputEmitterRef,
} from '@angular/core';
import { Transaction, TransactionType } from '@models/transaction.model';
import { GridHighlights, NO_HIGHLIGHTS } from '../../utils/grid-highlights';

@Component({
  selector: 'app-transaction-grid-toolbar',
  standalone: true,
  templateUrl: './transaction-grid-toolbar.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransactionGridToolbarComponent {
  readonly selectionCount: InputSignal<number> = input.required<number>();

  readonly highlights: InputSignal<GridHighlights> = input<GridHighlights>(NO_HIGHLIGHTS);

  readonly transactions: InputSignal<Transaction[]> = input<Transaction[]>([]);

  readonly toolsOpen: WritableSignal<boolean> = signal(false);

  readonly highlightOptions: { key: keyof GridHighlights; label: string; testId: string }[] = [
    { key: 'noCategory', label: 'No category', testId: 'toolbar-highlight-no-category' },
    { key: 'noMerchant', label: 'No merchant', testId: 'toolbar-highlight-no-merchant' },
    { key: 'ruleCovers', label: 'Rule covers it', testId: 'toolbar-highlight-rule-covers' },
  ];

  readonly counts: Signal<Record<keyof GridHighlights, number | null>> = computed(() => {
    const rows: Transaction[] = this.transactions();
    const isTransfer = (txn: Transaction): boolean =>
      txn.type === TransactionType.TRANSFER ||
      txn.type === TransactionType.TRANSFER_IN ||
      txn.type === TransactionType.TRANSFER_OUT;
    return {
      noCategory: rows.filter((txn) => !txn.category && !isTransfer(txn)).length,
      noMerchant: rows.filter((txn) => !txn.merchant).length,
      ruleCovers: null,
    };
  });

  readonly highlightsChange: OutputEmitterRef<GridHighlights> = output<GridHighlights>();

  readonly createRule: OutputEmitterRef<void> = output<void>();

  onCreateRule(): void {
    if (this.selectionCount() > 0) {
      this.createRule.emit();
    }
  }

  toggle(key: keyof GridHighlights): void {
    this.highlightsChange.emit({ ...this.highlights(), [key]: !this.highlights()[key] });
  }
}
