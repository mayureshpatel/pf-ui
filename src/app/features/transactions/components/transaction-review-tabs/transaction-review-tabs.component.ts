import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  InputSignal,
  output,
  OutputEmitterRef,
  Signal,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';

export const TRANSACTIONS_TABPANEL_ID = 'transactions-tabpanel';

export type ReviewTab = 'ALL' | 'NEEDS_CATEGORY';

export function reviewTabId(tab: ReviewTab): string {
  return tab === 'ALL' ? 'transaction-tab-all' : 'transaction-tab-needs-category';
}

@Component({
  selector: 'app-transaction-review-tabs',
  standalone: true,
  imports: [DecimalPipe],
  templateUrl: './transaction-review-tabs.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransactionReviewTabsComponent {
  readonly activeTab: InputSignal<ReviewTab> = input.required<ReviewTab>();

  readonly uncategorizedCount: InputSignal<number> = input.required<number>();

  readonly transferCount: InputSignal<number> = input.required<number>();

  readonly visibleTabs: Signal<ReviewTab[]> = computed((): ReviewTab[] =>
    this.uncategorizedCount() > 0 || this.activeTab() === 'NEEDS_CATEGORY'
      ? ['ALL', 'NEEDS_CATEGORY']
      : ['ALL'],
  );

  protected readonly tabPanelId: string = TRANSACTIONS_TABPANEL_ID;
  protected readonly tabId: (tab: ReviewTab) => string = reviewTabId;

  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);

  readonly tabChange: OutputEmitterRef<ReviewTab> = output<ReviewTab>();

  readonly reviewTransfers: OutputEmitterRef<void> = output<void>();

  onTabKeydown(event: KeyboardEvent): void {
    const tabs: ReviewTab[] = this.visibleTabs();
    const index: number = tabs.indexOf(this.activeTab());
    let next: number;
    switch (event.key) {
      case 'ArrowRight':
        next = (index + 1) % tabs.length;
        break;
      case 'ArrowLeft':
        next = (index - 1 + tabs.length) % tabs.length;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = tabs.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    if (tabs[next] === this.activeTab()) return;
    this.tabChange.emit(tabs[next]);
    this.host.nativeElement.querySelector<HTMLElement>(`#${reviewTabId(tabs[next])}`)?.focus();
  }
}
