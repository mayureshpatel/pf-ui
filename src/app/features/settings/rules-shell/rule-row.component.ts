import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  InputSignal,
  output,
  OutputEmitterRef,
  Signal,
} from '@angular/core';
import { amountLimitText } from '../utils/settings-helpers';

export interface RuleRowData {
  keywords: string[];
  matchType: string;
  minAmount: number | null;
  maxAmount: number | null;
  priority: number;
  matchedDescriptionCount?: number | null;
  matchedTransactionCount?: number | null;
}

const plural = (count: number, noun: string): string =>
  `${count.toLocaleString()} ${noun}${count === 1 ? '' : 's'}`;

export function matchCountText(rule: RuleRowData): string {
  const descriptions: number | null | undefined = rule.matchedDescriptionCount;
  const transactions: number | null | undefined = rule.matchedTransactionCount;
  if (descriptions == null || transactions == null) return '';
  if (transactions === 0) return 'Matches nothing yet';
  return `Matches ${plural(descriptions, 'description')} · ${plural(transactions, 'transaction')}`;
}

@Component({
  selector: 'app-rule-row',
  standalone: true,
  templateUrl: './rule-row.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RuleRowComponent {
  readonly rule: InputSignal<RuleRowData> = input.required<RuleRowData>();
  readonly selected: InputSignal<boolean> = input<boolean>(false);
  readonly targetLabel: InputSignal<string> = input.required<string>();
  readonly showTarget: InputSignal<boolean> = input<boolean>(true);
  readonly activate: OutputEmitterRef<void> = output<void>();

  protected readonly limits: Signal<string> = computed((): string =>
    amountLimitText(this.rule().minAmount, this.rule().maxAmount),
  );
  protected readonly matches: Signal<string> = computed((): string => matchCountText(this.rule()));
}
