import { DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  input,
  InputSignal,
  output,
  OutputEmitterRef,
} from '@angular/core';
import { Category, CategoryType } from '@models/category.model';
import { getCategoryColor } from '@shared/utils/category.utils';
import { CategoryNode, isUnused } from '../../utils/category-helpers';

@Component({
  selector: 'app-category-tree',
  standalone: true,
  imports: [DecimalPipe],
  templateUrl: './category-tree.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CategoryTreeComponent {
  readonly nodes: InputSignal<CategoryNode[]> = input.required<CategoryNode[]>();
  readonly expandedIds: InputSignal<ReadonlySet<number>> = input.required<ReadonlySet<number>>();
  readonly selectedCategoryId: InputSignal<number | null> = input.required<number | null>();
  readonly tickable: InputSignal<ReadonlySet<number>> = input.required<ReadonlySet<number>>();
  readonly ticked: InputSignal<ReadonlySet<number>> = input.required<ReadonlySet<number>>();
  readonly reasons: InputSignal<ReadonlyMap<number, string>> = input<ReadonlyMap<number, string>>(
    new Map(),
  );
  readonly showChecks: InputSignal<boolean> = input.required<boolean>();
  readonly loading: InputSignal<boolean> = input.required<boolean>();
  readonly filtering: InputSignal<boolean> = input<boolean>(false);

  readonly openCategory: OutputEmitterRef<Category> = output<Category>();
  readonly toggleExpand: OutputEmitterRef<number> = output<number>();
  readonly toggleTick: OutputEmitterRef<number> = output<number>();
  readonly expandAll: OutputEmitterRef<void> = output<void>();
  readonly collapseAll: OutputEmitterRef<void> = output<void>();

  readonly color = (category: Category): string =>
    category.color || getCategoryColor(category.name);

  parentCount(node: CategoryNode): number | null {
    return node.children.length === 0 && node.totalCount === 0 ? null : node.totalCount;
  }

  typeLabel(category: Category): string | null {
    switch (category.type) {
      case CategoryType.INCOME:
        return 'Income';
      case CategoryType.BOTH:
        return 'Both';
      case CategoryType.TRANSFER:
        return 'Transfer';
      default:
        return null;
    }
  }

  reason(category: Category): string | null {
    return this.tickable().has(category.id) ? null : (this.reasons().get(category.id) ?? null);
  }

  checkLabel(category: Category): string {
    const why: string | null = this.reason(category);
    return why ? `Select ${category.name} (not available: ${why})` : `Select ${category.name}`;
  }

  childCount(category: Category): number | null {
    return isUnused(category) ? null : (category.transactionCount ?? 0);
  }

  onTick(event: Event, id: number): void {
    (event.target as HTMLInputElement).checked = this.ticked().has(id);
    this.toggleTick.emit(id);
  }

  unit(count: number | null): string {
    return count === 1 ? ' transaction' : ' transactions';
  }

  subcategoryLabel(count: number): string {
    return count === 1 ? '1 subcategory' : `${count} subcategories`;
  }
}
