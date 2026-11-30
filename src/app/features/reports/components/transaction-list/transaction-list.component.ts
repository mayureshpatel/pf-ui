import {
  ChangeDetectionStrategy,
  Component,
  input,
  InputSignal,
  output,
  OutputEmitterRef,
} from '@angular/core';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { PageResponse } from '@models/transaction.model';
import { fromLocalDateString } from '@shared/utils/transaction.utils';
import { ExploreTransaction } from '../../models/reports.model';

@Component({
  selector: 'app-transaction-list',
  standalone: true,
  imports: [CurrencyPipe, DatePipe],
  templateUrl: './transaction-list.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransactionListComponent {
  readonly page: InputSignal<PageResponse<ExploreTransaction> | null> =
    input.required<PageResponse<ExploreTransaction> | null>();
  readonly linkable: InputSignal<{ ok: boolean; reason?: string }> = input.required<{
    ok: boolean;
    reason?: string;
  }>();
  readonly loading: InputSignal<boolean> = input.required<boolean>();
  readonly pageChange: OutputEmitterRef<number> = output<number>();
  readonly openInTransactions: OutputEmitterRef<void> = output<void>();

  protected asDate(value: string): Date {
    return fromLocalDateString(value);
  }
}
