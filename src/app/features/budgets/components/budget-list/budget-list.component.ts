import {
  ChangeDetectionStrategy,
  Component,
  input,
  InputSignal,
  output,
  OutputEmitterRef,
} from '@angular/core';
import { FormatCurrencyPipe } from '@shared/pipes/format-currency.pipe';
import { getCategoryColor } from '@shared/utils/category.utils';
import { toCents } from '@shared/utils/money.utils';
import {
  BudgetGroupKey,
  BudgetRow,
  BudgetRowGroup,
  isUnbudgeted,
  usedPercent,
} from '../../utils/budget-helpers';

@Component({
  selector: 'app-budget-list',
  standalone: true,
  imports: [FormatCurrencyPipe],
  templateUrl: './budget-list.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BudgetListComponent {
  readonly groups: InputSignal<BudgetRowGroup[]> = input.required<BudgetRowGroup[]>();
  readonly selectedCategoryId: InputSignal<number | null> = input.required<number | null>();
  readonly loading: InputSignal<boolean> = input.required<boolean>();

  readonly openCategory: OutputEmitterRef<BudgetRow> = output<BudgetRow>();

  readonly categoryColor = getCategoryColor;
  readonly isUnbudgeted = isUnbudgeted;

  left(row: BudgetRow): number {
    return toCents(row.status.budgetedAmount - row.status.spentAmount);
  }

  width(row: BudgetRow): number {
    return Math.min(usedPercent(row.status), 100);
  }

  barClass(key: BudgetGroupKey): string {
    return key === 'OVER'
      ? 'bg-rose-700 dark:bg-rose-400'
      : key === 'CLOSE'
        ? 'bg-amber-700 dark:bg-amber-400'
        : 'bg-emerald-700 dark:bg-emerald-400';
  }
}
