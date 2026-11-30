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

@Component({
  selector: 'app-merchant-overview',
  standalone: true,
  templateUrl: './merchant-overview.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MerchantOverviewComponent {
  readonly merchantCount: InputSignal<number> = input.required<number>();
  readonly unlinkedCount: InputSignal<number | null> = input.required<number | null>();
  readonly hasTransactions: InputSignal<boolean> = input.required<boolean>();
  readonly statsFailed: InputSignal<boolean> = input<boolean>(false);

  readonly linkDescriptions: OutputEmitterRef<void> = output<void>();
  readonly retryStats: OutputEmitterRef<void> = output<void>();

  readonly unlinkedText: Signal<string | null> = computed((): string | null => {
    const count: number | null = this.unlinkedCount();
    return count === null ? null : unlinkedLabel(count);
  });
  readonly showCreateHint: Signal<boolean> = computed(
    (): boolean => this.merchantCount() === 0 && this.hasTransactions(),
  );
  readonly statusText: Signal<string> = computed((): string =>
    this.statsFailed() && this.unlinkedText() === null
      ? "Couldn't load the description totals."
      : '',
  );

  readonly canLink: Signal<boolean> = computed((): boolean => {
    const unlinked: number | null = this.unlinkedCount();
    return this.merchantCount() > 0 && (unlinked === null || unlinked > 0);
  });

  private readonly root: Signal<ElementRef<HTMLElement> | undefined> =
    viewChild<ElementRef<HTMLElement>>('root');

  onRetryStats(): void {
    this.retryStats.emit();
    this.root()?.nativeElement.focus();
  }
}
