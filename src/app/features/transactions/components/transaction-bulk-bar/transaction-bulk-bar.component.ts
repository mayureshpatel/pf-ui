import {
  ChangeDetectionStrategy,
  Component,
  input,
  InputSignal,
  output,
  OutputEmitterRef,
} from '@angular/core';

@Component({
  selector: 'app-transaction-bulk-bar',
  standalone: true,
  templateUrl: './transaction-bulk-bar.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransactionBulkBarComponent {
  readonly selectionCount: InputSignal<number> = input.required<number>();

  readonly allTransfers: InputSignal<boolean> = input.required<boolean>();

  readonly busy: InputSignal<boolean> = input.required<boolean>();

  readonly setCategory: OutputEmitterRef<void> = output<void>();
  readonly markTransfer: OutputEmitterRef<void> = output<void>();
  readonly unmarkTransfer: OutputEmitterRef<void> = output<void>();
  readonly editMore: OutputEmitterRef<void> = output<void>();
  readonly clear: OutputEmitterRef<void> = output<void>();
}
