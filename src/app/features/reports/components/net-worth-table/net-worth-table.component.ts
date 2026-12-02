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
import { NetWorthGroup, NetWorthMeasure } from '../../models/reports.model';
import {
  ChangeTone,
  changeForGroup,
  shareOfAssets,
  sparkline,
} from '../../utils/net-worth-helpers';

const DOLLARS = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});

interface GroupView {
  group: NetWorthGroup;
  balance: string;
  width: number;
  share: string;
  change: { text: string; tone: ChangeTone };
  trend: string;
}

@Component({
  selector: 'app-net-worth-table',
  standalone: true,
  templateUrl: './net-worth-table.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetWorthTableComponent {
  readonly measure: InputSignal<NetWorthMeasure> = input<NetWorthMeasure>('NET_WORTH');
  readonly groups: InputSignal<NetWorthGroup[]> = input.required<NetWorthGroup[]>();
  readonly groupBy: InputSignal<'TYPE' | 'ACCOUNT'> = input.required<'TYPE' | 'ACCOUNT'>();
  readonly totalAssets: InputSignal<number> = input.required<number>();
  readonly totalDebts: InputSignal<number> = input<number>(0);
  readonly compareLabel: InputSignal<string | null> = input.required<string | null>();
  readonly openGroup: OutputEmitterRef<NetWorthGroup> = output<NetWorthGroup>();

  protected readonly firstHeading: Signal<string> = computed((): string =>
    this.groupBy() === 'TYPE' ? 'Account type' : 'Account',
  );
  protected readonly tableName: Signal<string> = computed((): string =>
    this.groupBy() === 'TYPE' ? 'Balances by account type' : 'Balances by account',
  );
  protected readonly changeHeading: Signal<string> = computed((): string => {
    const label: string | null = this.compareLabel();
    return label ? `vs ${label}` : 'over the range';
  });

  private readonly shown: Signal<NetWorthGroup[]> = computed((): NetWorthGroup[] => {
    const measure: NetWorthMeasure = this.measure();
    if (measure === 'NET_WORTH') return this.groups();
    const kind: NetWorthGroup['kind'] = measure === 'DEBTS' ? 'DEBT' : 'ASSET';
    return this.groups().filter((g: NetWorthGroup) => g.kind === kind);
  });

  protected readonly legend: Signal<string> = computed((): string =>
    this.measure() === 'DEBTS'
      ? "Bars: a debt's share of all debts."
      : this.measure() === 'ASSETS'
        ? "Bars: an asset's share of all assets."
        : "Bars: an asset's share of all assets, a debt's share of all debts.",
  );

  protected readonly views: Signal<GroupView[]> = computed((): GroupView[] => {
    const debts: number =
      this.totalDebts() > 0
        ? this.totalDebts()
        : this.groups()
            .filter((g: NetWorthGroup) => g.kind === 'DEBT')
            .reduce((sum: number, g: NetWorthGroup) => sum + Math.abs(g.balance), 0);
    return this.shown().map((group: NetWorthGroup): GroupView => {
      const width: number =
        group.kind === 'DEBT'
          ? debts === 0
            ? 0
            : Math.min(100, (Math.abs(group.balance) / debts) * 100)
          : shareOfAssets(group, this.totalAssets());
      const rounded: number = Math.round(width);
      return {
        group,
        balance: DOLLARS.format(group.balance),
        width,
        share: `${width > 0 && rounded === 0 ? '<1' : rounded}% of ${group.kind === 'DEBT' ? 'debts' : 'assets'}`,
        change: changeForGroup(group),
        trend: sparkline(group.series),
      };
    });
  });

  protected toneClass(tone: ChangeTone): string {
    return tone === 'bad'
      ? 'text-amber-700 dark:text-amber-400'
      : tone === 'good'
        ? 'text-primary-700 dark:text-primary-400'
        : 'text-muted-color';
  }
}
