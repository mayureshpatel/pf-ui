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
import { Params } from '@angular/router';
import { NetWorthGroup, NetWorthStory } from '../../models/reports.model';
import { accountExplorerQuery } from '../../utils/net-worth-helpers';
import { NetWorthState } from '../../utils/net-worth-state';

const DOLLARS = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});

@Component({
  selector: 'app-net-worth-story',
  standalone: true,
  templateUrl: './net-worth-story.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetWorthStoryComponent {
  readonly group: InputSignal<NetWorthGroup> = input.required<NetWorthGroup>();
  readonly state: InputSignal<NetWorthState> = input.required<NetWorthState>();
  readonly openExplorer: OutputEmitterRef<Params> = output<Params>();
  readonly openAccounts: OutputEmitterRef<number> = output<number>();

  protected readonly dollars = (value: number): string => DOLLARS.format(value);

  protected readonly story: Signal<NetWorthStory | null> = computed(
    (): NetWorthStory | null => this.group().story,
  );

  protected readonly addedInRange: Signal<boolean> = computed((): boolean => {
    const story: NetWorthStory | null = this.story();
    return !!story && this.group().previousBalance === 0 && story.openingBalance !== 0;
  });
  protected readonly outflow = (value: number): string => `-${DOLLARS.format(Math.abs(value))}`;
  protected readonly inflow = (value: number): string => `+${DOLLARS.format(Math.abs(value))}`;

  protected readonly quiet: Signal<boolean> = computed((): boolean => {
    const story: NetWorthStory | null = this.story();
    return (
      !!story &&
      story.deposits === 0 &&
      story.withdrawals === 0 &&
      story.interestAndAdjustments === 0
    );
  });

  protected readonly reconciles: Signal<boolean> = computed((): boolean => {
    const story: NetWorthStory | null = this.story();
    if (!story) return false;
    const parts: number =
      story.deposits - Math.abs(story.withdrawals) + story.interestAndAdjustments;
    return Math.abs(story.closingBalance - story.openingBalance - parts) < 1;
  });

  protected readonly change: Signal<string> = computed((): string => {
    const story: NetWorthStory | null = this.story();
    const value: number = story ? story.closingBalance - story.openingBalance : 0;
    return `${value < 0 ? '-' : '+'}${DOLLARS.format(Math.abs(value))}`;
  });

  protected readonly signed: Signal<string> = computed((): string => {
    const value: number = this.story()?.interestAndAdjustments ?? 0;
    return `${value < 0 ? '-' : '+'}${DOLLARS.format(Math.abs(value))}`;
  });

  protected onExplorer(): void {
    this.openExplorer.emit(accountExplorerQuery(this.group(), this.state()));
  }

  protected onAccounts(): void {
    this.openAccounts.emit(Number(this.group().key));
  }
}
