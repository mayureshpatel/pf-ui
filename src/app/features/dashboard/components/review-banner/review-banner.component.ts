import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  InputSignal,
  Signal,
} from '@angular/core';
import { Router } from '@angular/router';
import { ActionItem, ActionType } from '@models/dashboard.model';

const NOUNS: Record<ActionType, { one: string; other: string }> = {
  [ActionType.TRANSFER_REVIEW]: { one: 'possible transfer', other: 'possible transfers' },
  [ActionType.UNCATEGORIZED]: { one: 'uncategorized expense', other: 'uncategorized expenses' },
  [ActionType.STALE_DATA]: { one: 'account with stale data', other: 'accounts with stale data' },
};

interface BannerEntry {
  item: ActionItem;
  label: string;
}

@Component({
  selector: 'app-review-banner',
  standalone: true,
  templateUrl: './review-banner.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReviewBannerComponent {
  private readonly router: Router = inject(Router);

  readonly items: InputSignal<ActionItem[]> = input.required<ActionItem[]>();

  readonly entries: Signal<BannerEntry[]> = computed((): BannerEntry[] =>
    this.items().map((item: ActionItem): BannerEntry => ({ item, label: this.labelFor(item) })),
  );

  open(item: ActionItem): void {
    if (item.route) {
      void this.router.navigateByUrl(item.route);
    }
  }

  private labelFor(item: ActionItem): string {
    if (item.count <= 0) {
      return item.message;
    }
    const noun: { one: string; other: string } = NOUNS[item.type];
    return `${item.count.toLocaleString('en-US')} ${item.count === 1 ? noun.one : noun.other}`;
  }
}
