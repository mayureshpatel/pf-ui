import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  InputSignal,
  output,
  OutputEmitterRef,
  Signal,
  viewChild,
} from '@angular/core';
import { unlinkedLabel } from '../../utils/merchant-helpers';

/**
 * The panel's default mode: how much is still unlinked, and the Link descriptions action. The
 * merchant count sits above the list instead (PF-986), so it stays in view while a merchant is open.
 */
@Component({
  selector: 'app-merchant-overview',
  standalone: true,
  templateUrl: './merchant-overview.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MerchantOverviewComponent {
  readonly merchantCount: InputSignal<number> = input.required<number>();
  /** Descriptions with no merchant link, or null while that figure is still loading. */
  readonly unlinkedCount: InputSignal<number | null> = input.required<number | null>();
  readonly hasTransactions: InputSignal<boolean> = input.required<boolean>();
  /** The description totals could not be loaded (so the figure above will not arrive). */
  readonly statsFailed: InputSignal<boolean> = input<boolean>(false);

  readonly linkDescriptions: OutputEmitterRef<void> = output<void>();
  /** Asks the page to load the description totals again. */
  readonly retryStats: OutputEmitterRef<void> = output<void>();

  readonly unlinkedText: Signal<string | null> = computed((): string | null => {
    const count: number | null = this.unlinkedCount();
    return count === null ? null : unlinkedLabel(count);
  });
  readonly showCreateHint: Signal<boolean> = computed(
    (): boolean => this.merchantCount() === 0 && this.hasTransactions(),
  );
  /** What the always-present status region says: only a failed load of the totals (PF-987). */
  readonly statusText: Signal<string> = computed((): string =>
    this.statsFailed() && this.unlinkedText() === null
      ? "Couldn't load the description totals."
      : '',
  );

  /**
   * Whether "Link descriptions" shows: there are merchants, and the unlinked figure is above zero
   * or not known yet (still loading, or failed), so the way in never waits on the totals (PF-964).
   */
  readonly canLink: Signal<boolean> = computed((): boolean => {
    const unlinked: number | null = this.unlinkedCount();
    return this.merchantCount() > 0 && (unlinked === null || unlinked > 0);
  });

  private readonly root: Signal<ElementRef<HTMLElement> | undefined> =
    viewChild<ElementRef<HTMLElement>>('root');

  /**
   * "Try again" on the totals. The button goes away as the load starts, so focus moves to the
   * card, which stays whatever the load returns ("Link descriptions" goes at zero) (PF-987).
   */
  onRetryStats(): void {
    this.retryStats.emit();
    this.root()?.nativeElement.focus();
  }
}
