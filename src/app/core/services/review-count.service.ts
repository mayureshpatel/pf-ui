import { DestroyRef, inject, Injectable, Signal, signal, WritableSignal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { DashboardApiService } from '@features/dashboard/services/dashboard-api.service';
import { ActionItem, ActionType } from '@models/dashboard.model';

@Injectable({ providedIn: 'root' })
export class ReviewCountService {
  private readonly dashboardApi: DashboardApiService = inject(DashboardApiService);
  private readonly destroyRef: DestroyRef = inject(DestroyRef);

  private readonly count: WritableSignal<number> = signal(0);

  readonly uncategorized: Signal<number> = this.count.asReadonly();

  refresh(): void {
    this.dashboardApi
      .getActionItems()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (items: ActionItem[]): void =>
          this.count.set(
            items.find((i: ActionItem): boolean => i.type === ActionType.UNCATEGORIZED)?.count ?? 0,
          ),
        error: (): void => this.count.set(0),
      });
  }

  set(count: number): void {
    this.count.set(Math.max(0, count));
  }
}
