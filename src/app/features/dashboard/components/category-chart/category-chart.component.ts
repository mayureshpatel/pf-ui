import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  InputSignal,
  Signal,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { Params, RouterLink } from '@angular/router';
import { CardModule } from 'primeng/card';
import { CategoryBreakdown } from '@models/dashboard.model';
import { FormatCurrencyPipe } from '@shared/pipes/format-currency.pipe';
import { CategoryType } from '@models/category.model';
import { getCategoryColor } from '@shared/utils/category.utils';

export interface CategoryBarRow {
  name: string;
  filterName: string;
  amount: number;
  color: string;
  uncategorized: boolean;
  widthPct: number;
  shareLabel: string;
}

@Component({
  selector: 'app-category-chart',
  standalone: true,
  imports: [CardModule, NgTemplateOutlet, RouterLink, FormatCurrencyPipe],
  templateUrl: './category-chart.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CategoryChartComponent {
  readonly title: InputSignal<string> = input<string>('Spending by Category');

  readonly categories: InputSignal<CategoryBreakdown[]> = input.required<CategoryBreakdown[]>();

  readonly link: InputSignal<Params | null> = input<Params | null>(null);

  readonly topX: InputSignal<number> = input<number>(5);

  private static isTransfer(item: CategoryBreakdown): boolean {
    return item.category?.type === CategoryType.TRANSFER;
  }

  readonly transferTotal: Signal<number> = computed((): number =>
    this.categories()
      .filter(CategoryChartComponent.isTransfer)
      .reduce((sum: number, item: CategoryBreakdown): number => sum + Math.abs(item.total), 0),
  );

  readonly rows: Signal<CategoryBarRow[]> = computed((): CategoryBarRow[] => {
    const ranked: CategoryBreakdown[] = this.categories()
      .filter((item: CategoryBreakdown): boolean => !CategoryChartComponent.isTransfer(item))
      .sort(
        (a: CategoryBreakdown, b: CategoryBreakdown): number =>
          Math.abs(b.total) - Math.abs(a.total),
      );
    const topItems: CategoryBreakdown[] = ranked.slice(0, this.topX());
    const total: number = ranked.reduce(
      (sum: number, item: CategoryBreakdown): number => sum + Math.abs(item.total),
      0,
    );

    return topItems.map((item: CategoryBreakdown): CategoryBarRow => {
      const name: string = item.category?.name || 'Uncategorized';
      const amount: number = Math.abs(item.total);
      const share: number = total > 0 ? (amount / total) * 100 : 0;
      return {
        name,
        filterName: item.category?.name || 'null',
        amount,
        uncategorized: !item.category,
        color: item.category?.color || getCategoryColor(item.category?.name || ''),
        widthPct: share,
        shareLabel: share > 0 && share < 1 ? '<1%' : `${Math.round(share)}%`,
      };
    });
  });

  linkFor(row: CategoryBarRow): Params | null {
    const base: Params | null = this.link();
    return base ? { ...base, categoryName: row.filterName } : null;
  }

  readonly hasData: Signal<boolean> = computed((): boolean => this.rows().length > 0);
}
