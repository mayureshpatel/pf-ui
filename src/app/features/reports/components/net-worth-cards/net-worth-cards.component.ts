import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  InputSignal,
  Signal,
} from '@angular/core';
import {
  NetWorthComparison,
  NetWorthCompareMode,
  NetWorthPoint,
  NetWorthSummary,
} from '../../models/reports.model';
import { debtPaidDownText, monthsCoveredText } from '../../utils/net-worth-helpers';

const DOLLARS = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});

const percent = (value: number): string => `${Number(Math.abs(value).toFixed(1))}%`;

@Component({
  selector: 'app-net-worth-cards',
  standalone: true,
  templateUrl: './net-worth-cards.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetWorthCardsComponent {
  readonly summary: InputSignal<NetWorthSummary> = input.required<NetWorthSummary>();
  readonly opening: InputSignal<NetWorthPoint> = input.required<NetWorthPoint>();
  readonly comparison: InputSignal<NetWorthComparison | null> =
    input.required<NetWorthComparison | null>();
  readonly compareMode: InputSignal<NetWorthCompareMode> = input.required<NetWorthCompareMode>();
  readonly asOfLabel: InputSignal<string | null> = input<string | null>(null);
  readonly hasLiquid: InputSignal<boolean> = input<boolean>(true);

  protected readonly dollars = (value: number): string => DOLLARS.format(value);

  private readonly against: Signal<string> = computed((): string => {
    const comparison: NetWorthComparison | null = this.comparison();
    if (comparison) return `vs ${comparison.label}`;
    return this.asOfLabel() ? 'since the range started' : 'over the range';
  });

  private readonly base: Signal<{ netWorth: number; assets: number; debts: number }> = computed(
    () => {
      const comparison: NetWorthComparison | null = this.comparison();
      return comparison ?? this.opening();
    },
  );

  protected readonly netWorthChange: Signal<string> = computed((): string => {
    const diff: number = this.summary().netWorth - this.base().netWorth;
    if (diff === 0) return `no change ${this.against()}`;
    const size: string = this.sizeOf(diff, this.base().netWorth, true);
    return `${diff > 0 ? '▲ up' : '▼ down'} ${size} ${this.against()}`;
  });

  protected readonly assetsChange: Signal<string> = computed((): string => {
    const diff: number = this.summary().assets - this.base().assets;
    if (diff === 0) return `no change ${this.against()}`;
    return `${diff > 0 ? '▲ up' : '▼ down'} ${this.sizeOf(diff, this.base().assets, false)} ${this.against()}`;
  });

  protected readonly debtsChange: Signal<string> = computed((): string => {
    const decrease: number = this.base().debts - this.summary().debts;
    if (decrease === 0) return `no change ${this.against()}`;
    const base: number = this.base().debts;
    if (base === 0) return `▲ ${debtPaidDownText(decrease)} ${this.against()}`;
    const share: string = this.sizeOf(decrease, base, false);
    return `${decrease > 0 ? '▼ down' : '▲ up'} ${share} (${debtPaidDownText(decrease)}) ${this.against()}`;
  });

  protected readonly liquidValue: Signal<string> = computed((): string =>
    this.hasLiquid() ? DOLLARS.format(this.summary().liquidCash) : 'n/a',
  );

  protected readonly liquidChange: Signal<string> = computed((): string =>
    this.hasLiquid()
      ? monthsCoveredText(this.summary().monthsCovered)
      : 'No checking, savings or cash accounts in this view',
  );

  private sizeOf(diff: number, base: number, withDollars: boolean): string {
    const dollars: string = DOLLARS.format(Math.abs(diff));
    if (base === 0) return dollars;
    const pct: string = percent((diff / base) * 100);
    return withDollars ? `${dollars} (${pct})` : pct;
  }
}
