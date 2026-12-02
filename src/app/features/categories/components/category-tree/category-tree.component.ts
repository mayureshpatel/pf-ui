import { DecimalPipe } from '@angular/common';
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
  signal,
  WritableSignal,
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

  private readonly host: ElementRef<HTMLElement> = inject(ElementRef<HTMLElement>);
  private readonly focusedId: WritableSignal<number | null> = signal(null);

  readonly stopId: Signal<number | null> = computed((): number | null => {
    const visible = new Set<number>();
    for (const node of this.nodes()) {
      visible.add(node.parent.id);
      if (this.expandedIds().has(node.parent.id)) node.children.forEach((c) => visible.add(c.id));
    }
    for (const id of [this.focusedId(), this.selectedCategoryId()]) {
      if (id !== null && visible.has(id)) return id;
    }
    return this.nodes()[0]?.parent.id ?? null;
  });

  private rowButtons(): HTMLButtonElement[] {
    return Array.from(this.host.nativeElement.querySelectorAll<HTMLButtonElement>('[data-cat-id]'));
  }

  private focusRow(button: HTMLButtonElement | undefined): void {
    if (!button) return;
    this.focusedId.set(Number(button.dataset['catId']));
    button.focus();
  }

  onRowFocus(id: number): void {
    this.focusedId.set(id);
  }

  onRowKeydown(event: KeyboardEvent, id: number): void {
    const rows: HTMLButtonElement[] = this.rowButtons();
    const index: number = rows.findIndex((r) => Number(r.dataset['catId']) === id);
    const current: HTMLButtonElement | undefined = rows[index];
    if (!current) return;
    const node: CategoryNode | undefined = this.nodes().find((n) => n.parent.id === id);
    const hasKids: boolean = !!node && node.children.length > 0;
    const open: boolean = this.expandedIds().has(id);
    switch (event.key) {
      case 'ArrowDown':
        this.focusRow(rows[index + 1]);
        break;
      case 'ArrowUp':
        this.focusRow(rows[index - 1]);
        break;
      case 'Home':
        this.focusRow(rows[0]);
        break;
      case 'End':
        this.focusRow(rows[rows.length - 1]);
        break;
      case 'ArrowRight':
        if (!hasKids || this.filtering()) return;
        if (open) this.focusRow(rows[index + 1]);
        else this.toggleExpand.emit(id);
        break;
      case 'ArrowLeft':
        if (hasKids && open && !this.filtering()) {
          this.toggleExpand.emit(id);
        } else if (current.dataset['parentId']) {
          this.focusRow(rows.find((r) => r.dataset['catId'] === current.dataset['parentId']));
        }
        break;
      case ' ':
        if (!this.showChecks()) return;
        this.toggleTick.emit(id);
        break;
      default:
        return;
    }
    event.preventDefault();
  }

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

  visibleReason(category: Category): string | null {
    const why: string | null = this.reason(category);
    return why && why !== 'it has transactions' ? why : null;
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
