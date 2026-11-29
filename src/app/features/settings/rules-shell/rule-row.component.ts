import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  InputSignal,
  Signal,
} from '@angular/core';
import { amountLimitText } from '../utils/settings-helpers';

/** The slice of a rule the row shows; both rule kinds satisfy it. */
export interface RuleRowData {
  keywords: string[];
  matchType: string;
  minAmount: number | null;
  maxAmount: number | null;
  priority: number;
  /** Distinct descriptions the rule matches, when the list carries counts (merchant rules). */
  matchedDescriptionCount?: number | null;
  /** Transactions the rule matches, same terms. */
  matchedTransactionCount?: number | null;
}

const plural = (count: number, noun: string): string =>
  `${count.toLocaleString()} ${noun}${count === 1 ? '' : 's'}`;

/**
 * "Matches 3 descriptions · 12 transactions" (PF-985), "Matches nothing yet", or empty when the
 * rule carries no counts.
 */
export function matchCountText(rule: RuleRowData): string {
  const descriptions: number | null | undefined = rule.matchedDescriptionCount;
  const transactions: number | null | undefined = rule.matchedTransactionCount;
  if (descriptions == null || transactions == null) return '';
  if (transactions === 0) return 'Matches nothing yet';
  return `Matches ${plural(descriptions, 'description')} · ${plural(transactions, 'transaction')}`;
}

/**
 * One rule in the Category or Merchant rules list: its keywords, the target (projected, since a
 * category and a merchant look different), the amount limits, the match counts when the list has
 * them and, when it is not the default, the priority. The button's accessible name reads as
 * sentences, not a run of chips. A list that is already about one target (a merchant's own panel)
 * hides the target.
 */
@Component({
  selector: 'app-rule-row',
  standalone: true,
  templateUrl: './rule-row.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RuleRowComponent {
  readonly rule: InputSignal<RuleRowData> = input.required<RuleRowData>();
  readonly selected: InputSignal<boolean> = input<boolean>(false);
  /** Spoken before the projected target, e.g. "Category". */
  readonly targetLabel: InputSignal<string> = input.required<string>();
  /** False where the target is obvious, as in one merchant's panel. */
  readonly showTarget: InputSignal<boolean> = input<boolean>(true);

  protected readonly limits: Signal<string> = computed((): string =>
    amountLimitText(this.rule().minAmount, this.rule().maxAmount),
  );
  protected readonly matches: Signal<string> = computed((): string => matchCountText(this.rule()));
}
