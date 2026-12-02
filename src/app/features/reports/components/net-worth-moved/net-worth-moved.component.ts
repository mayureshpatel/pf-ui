import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  InputSignal,
  Signal,
} from '@angular/core';
import { NetWorthMoved } from '../../models/reports.model';
import { movedRows } from '../../utils/net-worth-helpers';

const DOLLARS = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});
const CENTS = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

interface MovedRowView {
  label: string;
  amount: string;
  direction: 'down' | null;
  total: boolean;
}

@Component({
  selector: 'app-net-worth-moved',
  standalone: true,
  templateUrl: './net-worth-moved.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetWorthMovedComponent {
  readonly moved: InputSignal<NetWorthMoved> = input.required<NetWorthMoved>();
  readonly asOfLabel: InputSignal<string | null> = input<string | null>(null);
  readonly compareLabel: InputSignal<string | null> = input.required<string | null>();

  protected readonly heading: Signal<string> = computed((): string => {
    const label: string | null = this.compareLabel();
    const asOf: string | null = this.asOfLabel();
    if (asOf) return `What moved it: whole range, not just ${asOf}`;
    return `What moved it (${label ? `vs ${label}` : 'over the range'})`;
  });

  protected readonly rows: Signal<MovedRowView[]> = computed((): MovedRowView[] =>
    movedRows(this.moved()).map((row, index): MovedRowView => {
      const sign: string = row.amount < 0 ? '-' : '+';
      return {
        label: row.label,
        amount: `${sign}${(Math.abs(row.amount) > 0 && Math.abs(row.amount) < 0.5 ? CENTS : DOLLARS).format(Math.abs(row.amount))}`,
        direction: row.amount < 0 ? 'down' : null,
        total: index === 2,
      };
    }),
  );
}
