import {
  computed,
  DestroyRef,
  inject,
  Injectable,
  Signal,
  signal,
  WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';

import { DashboardApiService } from '@features/dashboard/services/dashboard-api.service';
import { ActionItem, ActionType } from '@models/dashboard.model';

const FRESH_FOR_MS = 10_000;

interface ReviewCounts {
  uncategorized: number;
  transfers: number;
}

const NO_COUNTS: ReviewCounts = { uncategorized: 0, transfers: 0 };

@Injectable({ providedIn: 'root' })
export class ReviewCountService {
  private readonly dashboardApi: DashboardApiService = inject(DashboardApiService);
  private readonly destroyRef: DestroyRef = inject(DestroyRef);

  private readonly counts: WritableSignal<ReviewCounts> = signal(NO_COUNTS);
  private request: Subscription | null = null;
  private loadedAt: number | null = null;

  readonly uncategorized: Signal<number> = computed((): number => this.counts().uncategorized);

  readonly transfers: Signal<number> = computed((): number => this.counts().transfers);

  refresh(): void {
    this.request?.unsubscribe();
    this.loadedAt = null;
    this.request = this.dashboardApi
      .getActionItems()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (items: ActionItem[]): void => {
          this.counts.set({
            uncategorized: countOf(items, ActionType.UNCATEGORIZED),
            transfers: countOf(items, ActionType.TRANSFER_REVIEW),
          });
          this.loadedAt = Date.now();
        },
        error: (): void => this.counts.set(NO_COUNTS),
      });
  }

  refreshIfStale(): void {
    const loading: boolean = this.request !== null && !this.request.closed;
    const fresh: boolean = this.loadedAt !== null && Date.now() - this.loadedAt <= FRESH_FOR_MS;
    if (loading || fresh) return;
    this.refresh();
  }
}

function countOf(items: ActionItem[], type: ActionType): number {
  return items.find((i: ActionItem): boolean => i.type === type)?.count ?? 0;
}
