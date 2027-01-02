import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  OnInit,
  Signal,
  signal,
  untracked,
  viewChild,
  WritableSignal,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import {
  catchError,
  concat,
  defer,
  finalize,
  forkJoin,
  map,
  Observable,
  of,
  Subscription,
  tap,
  toArray,
} from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { SkeletonModule } from 'primeng/skeleton';
import { ConfirmationService } from 'primeng/api';

import {
  Category,
  CategoryBatchRequest,
  CategoryBatchResult,
  CategoryCreateRequest,
  CategoryType,
  CategoryUpdateRequest,
} from '@models/category.model';
import { CategoryApiService } from './services/category-api.service';
import { TransactionApiService } from '@features/transactions/services/transaction-api.service';
import { PagePanel } from '@core/services/page-panel';
import { PageSave } from '@core/services/page-save';
import { ToastService } from '@core/services/toast.service';
import { ScreenToolbarComponent } from '@shared/components/screen-toolbar/screen-toolbar';
import { SidePanelComponent } from '@shared/components/side-panel/side-panel.component';
import { focusAfterClear } from '@shared/utils/focus-after-clear';
import { EmptyStateComponent } from '@shared/components/empty-state/empty-state.component';
import { PageErrorStateComponent } from '@shared/components/page-error-state/page-error-state.component';
import { CategoryFiltersComponent } from './components/category-filters/category-filters.component';
import { CategoryTreeComponent } from './components/category-tree/category-tree.component';
import { CategoryOverviewComponent } from './components/category-overview/category-overview.component';
import { CategoryEditFormComponent } from './components/category-edit-form/category-edit-form.component';
import { CategoryBulkFormComponent } from './components/category-bulk-form/category-bulk-form.component';
import { CategoryStarterFormComponent } from './components/category-starter-form/category-starter-form.component';
import { categoryCount } from './utils/category-bulk';
import {
  availableTypes,
  buildNodes,
  CategoryFilter,
  CategoryNode,
  CategoryStats,
  categoryStats,
  deleteOrder,
  filterNodes,
  isFiltering,
  isTickable,
  tickReason,
  isUnused,
  NO_FILTER,
} from './utils/category-helpers';
import { SKIP_TOAST_OPTIONS } from '@core/auth/error-toast';
import { LoadedView } from '@shared/utils/loaded-view';

export type CategoryPanelMode = 'overview' | 'category' | 'add' | 'bulk' | 'starter' | 'selection';

const TYPE_WORDS: Record<CategoryType, string> = {
  [CategoryType.EXPENSE]: 'expense',
  [CategoryType.INCOME]: 'income',
  [CategoryType.BOTH]: 'income-and-expense',
  [CategoryType.TRANSFER]: 'transfer',
};

interface DeleteOutcome {
  ok: boolean;
  message: string;
}

function createdMessage(result: CategoryBatchResult): string | null {
  const { createdCount, createdParents, createdSubcategories } = result;
  if (createdCount === 0) return null;
  const parents = `${createdParents} ${createdParents === 1 ? 'parent' : 'parents'}`;
  const children = `${createdSubcategories} ${createdSubcategories === 1 ? 'subcategory' : 'subcategories'}`;
  return `Created ${categoryCount(createdCount)} (${parents}, ${children})`;
}

@Component({
  selector: 'app-categories',
  standalone: true,
  imports: [
    ButtonModule,
    SkeletonModule,
    ScreenToolbarComponent,
    PageErrorStateComponent,
    EmptyStateComponent,
    SidePanelComponent,
    CategoryFiltersComponent,
    CategoryTreeComponent,
    CategoryOverviewComponent,
    CategoryEditFormComponent,
    CategoryBulkFormComponent,
    CategoryStarterFormComponent,
  ],
  templateUrl: './categories.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CategoriesComponent implements OnInit {
  private readonly categoryApi: CategoryApiService = inject(CategoryApiService);
  private readonly transactionApi: TransactionApiService = inject(TransactionApiService);
  private readonly toast: ToastService = inject(ToastService);
  private readonly confirmationService: ConfirmationService = inject(ConfirmationService);
  private readonly router: Router = inject(Router);
  private readonly destroyRef: DestroyRef = inject(DestroyRef);

  readonly categories: WritableSignal<Category[]> = signal([]);
  readonly loading: WritableSignal<boolean> = signal(false);
  readonly skeletonRows: number[] = [0, 1, 2, 3, 4];
  readonly loadError: WritableSignal<boolean> = signal(false);
  readonly loadedOnce: WritableSignal<boolean> = signal(false);
  private readonly changes: PageSave = new PageSave();
  readonly saving: Signal<boolean> = this.changes.saving;

  private readonly host: ElementRef<HTMLElement> = inject(ElementRef<HTMLElement>);
  readonly filter: WritableSignal<CategoryFilter> = signal(NO_FILTER);
  readonly expandedIds: WritableSignal<ReadonlySet<number>> = signal(new Set<number>());
  readonly tickedIds: WritableSignal<ReadonlySet<number>> = signal(new Set<number>());

  private readonly pagePanel: PagePanel<CategoryPanelMode> = new PagePanel<CategoryPanelMode>({
    closed: 'overview',
    dirty: (mode: CategoryPanelMode): boolean => this.hasUnsavedEdits(mode),
    focus: (mode: CategoryPanelMode): void => this.focusPanel(mode),
    saving: (): boolean => this.saving(),
  });
  readonly panelMode: Signal<CategoryPanelMode> = this.pagePanel.mode;
  readonly selectedCategoryId: WritableSignal<number | null> = signal(null);
  readonly addParentId: WritableSignal<number | null> = signal(null);
  readonly bulkResult: WritableSignal<CategoryBatchResult | null> = signal(null);
  readonly bulkError: WritableSignal<string | null> = signal(null);

  readonly nodes: Signal<CategoryNode[]> = computed((): CategoryNode[] =>
    buildNodes(this.categories(), this.categories()),
  );
  readonly visibleNodes: Signal<CategoryNode[]> = computed((): CategoryNode[] =>
    filterNodes(this.nodes(), this.filter()),
  );
  readonly filtering: Signal<boolean> = computed((): boolean => isFiltering(this.filter()));
  readonly stats: Signal<CategoryStats> = computed((): CategoryStats =>
    categoryStats(this.categories()),
  );
  readonly topLevelCategories: Signal<Category[]> = computed((): Category[] =>
    this.categories().filter((c: Category): boolean => !c.parent),
  );
  readonly types = computed(() => availableTypes(this.categories()));

  readonly expandedForTree: Signal<ReadonlySet<number>> = computed((): ReadonlySet<number> =>
    this.filtering()
      ? new Set<number>(
          this.visibleNodes()
            .filter((n: CategoryNode): boolean => n.children.length > 0)
            .map((n: CategoryNode): number => n.parent.id),
        )
      : this.expandedIds(),
  );

  readonly showChecks: Signal<boolean> = computed((): boolean => this.filter().unusedOnly);
  readonly tickReasons: Signal<ReadonlyMap<number, string>> = computed(
    (): ReadonlyMap<number, string> => {
      const ticked: ReadonlySet<number> = this.tickedIds();
      const reasons = new Map<number, string>();
      for (const node of this.nodes()) {
        for (const category of [node.parent, ...node.children]) {
          const why: string | null = tickReason(category, this.nodes(), ticked);
          if (why) reasons.set(category.id, why);
        }
      }
      return reasons;
    },
  );

  readonly tickableIds: Signal<ReadonlySet<number>> = computed((): ReadonlySet<number> => {
    const ticked: ReadonlySet<number> = this.tickedIds();
    const ids = new Set<number>();
    for (const node of this.visibleNodes()) {
      for (const category of [node.parent, ...node.children]) {
        if (isTickable(category, this.nodes(), ticked)) ids.add(category.id);
      }
    }
    return ids;
  });

  readonly selectedCategory: Signal<Category | null> = computed(
    (): Category | null =>
      this.categories().find((c: Category): boolean => c.id === this.selectedCategoryId()) ?? null,
  );
  readonly selectedCategories: Signal<Category[]> = computed((): Category[] =>
    this.categories().filter((c: Category): boolean => this.tickedIds().has(c.id)),
  );

  readonly onlyAddMode: Signal<boolean> = computed(
    (): boolean => this.categories().length === 0 && !this.loading() && this.panelMode() === 'add',
  );
  readonly isEmpty: Signal<boolean> = computed(
    (): boolean =>
      this.loadedOnce() && this.categories().length === 0 && !this.loading() && !this.loadError(),
  );

  readonly panelTitle: Signal<string> = computed((): string => {
    switch (this.panelMode()) {
      case 'add':
        return 'New category';
      case 'bulk':
        return 'Add several categories';
      case 'starter':
        return 'Add a starter set';
      case 'category':
        return this.selectedCategory()?.name ?? 'Category';
      case 'selection':
        return `${this.tickedIds().size} selected`;
      default:
        return 'Overview';
    }
  });

  readonly deleteBlockedReason: Signal<string | null> = computed((): string | null => {
    const category: Category | null = this.selectedCategory();
    return category ? this.blockedReasonFor(category) : null;
  });

  private readonly injector: Injector = inject(Injector);
  private readonly panel = viewChild(SidePanelComponent);

  private loadSubscription: Subscription | null = null;
  private readonly editForm = viewChild<CategoryEditFormComponent>('editForm');
  private readonly bulkForm = viewChild(CategoryBulkFormComponent);
  private readonly starterForm = viewChild(CategoryStarterFormComponent);

  readonly bulkEditing: Signal<boolean> = computed(
    (): boolean => this.panelMode() === 'bulk' && this.bulkResult() === null,
  );
  readonly bulkValid: Signal<boolean> = computed((): boolean => !!this.bulkForm()?.canSubmit());
  readonly starterValid: Signal<boolean> = computed(
    (): boolean => !!this.starterForm()?.canSubmit(),
  );

  canLeave(): Promise<boolean> {
    return this.pagePanel.canLeave();
  }

  constructor() {
    effect((): void => {
      if (
        this.isEmpty() &&
        this.panelMode() !== 'add' &&
        this.panelMode() !== 'bulk' &&
        this.panelMode() !== 'starter'
      ) {
        untracked((): void => this.pagePanel.go('add', false));
      }
    });
  }

  private readonly loadedView = new LoadedView(this.toast);

  ngOnInit(): void {
    this.loadData();
  }

  loadData(): void {
    this.loadSubscription?.unsubscribe();
    this.loading.set(true);
    this.loadError.set(false);
    this.loadSubscription = forkJoin({
      categories: this.categoryApi.getCategories(SKIP_TOAST_OPTIONS),
      counts: this.transactionApi.getCountsByCategory(),
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => this.loading.set(false)),
      )
      .subscribe({
        next: ({ categories, counts }): void => {
          const nodes: CategoryNode[] = buildNodes(categories, counts);
          this.categories.set(
            nodes.flatMap((n: CategoryNode): Category[] => [n.parent, ...n.children]),
          );
          this.loadedOnce.set(true);
          this.loadedView.loaded('categories');
          this.pruneTicks();
          if (this.panelMode() === 'selection' && this.tickedIds().size === 0) {
            this.closePanel(false);
          }
          this.closePanelIfCategoryGone();
        },
        error: (err: unknown): void => {
          console.error('Failed to load category data:', err);
          if (this.loadedView.keepAfterFailure('categories', (): void => this.loadData())) return;
          this.categories.set([]);
          this.loadError.set(true);
        },
      });
  }

  setFilter(filter: CategoryFilter): void {
    this.filter.set(filter);
    this.pruneTicks();
    if (this.panelMode() === 'selection' && this.tickedIds().size === 0) {
      this.closePanel(false);
    }
  }

  readonly noMatchTitle: Signal<string> = computed((): string => {
    const { search, type, unusedOnly } = this.filter();
    const typeWord: string = type === 'ALL' ? '' : `${TYPE_WORDS[type]} `;
    const what = `${unusedOnly ? 'unused ' : ''}${typeWord}categories`;
    return search.trim() ? `No ${what} match "${search.trim()}"` : `No ${what} match these filters`;
  });

  readonly summaryLine: Signal<string> = computed((): string => {
    const { categories, unused } = this.stats();
    const total = categories === 1 ? '1 category' : `${categories} categories`;
    return `${total}, ${unused} unused`;
  });

  readonly filterStatus: Signal<string> = computed((): string => {
    if (!this.filtering()) return '';
    const shown: number = this.visibleNodes().reduce(
      (sum: number, n: CategoryNode): number => sum + 1 + n.children.length,
      0,
    );
    return `${shown === 1 ? '1 category' : `${shown} categories`} shown`;
  });

  toggleCleanUp(): void {
    const current: CategoryFilter = this.filter();
    this.setFilter({ ...current, unusedOnly: !current.unusedOnly });
  }

  clearFilters(): void {
    this.setFilter(NO_FILTER);
    afterNextRender((): void => focusAfterClear(this.host.nativeElement), {
      injector: this.injector,
    });
  }

  toggleExpand(id: number): void {
    const next = new Set<number>(this.expandedIds());
    if (!next.delete(id)) next.add(id);
    this.expandedIds.set(next);
  }

  expandAll(): void {
    this.expandedIds.set(
      new Set<number>(
        this.nodes()
          .filter((n: CategoryNode): boolean => n.children.length > 0)
          .map((n: CategoryNode): number => n.parent.id),
      ),
    );
  }

  collapseAll(): void {
    this.expandedIds.set(new Set<number>());
  }

  toggleTick(id: number): void {
    const isTicked: boolean = this.tickedIds().has(id);
    if (!isTicked && !this.tickableIds().has(id)) return;
    this.pagePanel.confirmDiscard((): void => {
      const next = new Set<number>(this.tickedIds());
      if (isTicked) next.delete(id);
      else next.add(id);
      this.tickedIds.set(next);
      this.pruneTicks();
      if (this.tickedIds().size === 0) {
        this.closePanel();
      } else {
        this.selectedCategoryId.set(null);
        if (this.panelMode() !== 'selection') this.pagePanel.go('selection');
      }
    });
  }

  openCategory(category: Category): void {
    if (this.panelMode() === 'category' && this.selectedCategoryId() === category.id) return;
    this.pagePanel.confirmDiscard((): void => {
      this.selectedCategoryId.set(category.id);
      this.pagePanel.go('category');
    });
  }

  startAdd(parentId?: number): void {
    if (this.panelMode() === 'add' && this.addParentId() === (parentId ?? null)) return;
    this.pagePanel.confirmDiscard((): void => {
      this.addParentId.set(parentId ?? null);
      if (parentId === undefined) this.selectedCategoryId.set(null);
      this.pagePanel.go('add');
    });
  }

  startBulkAdd(): void {
    if (this.panelMode() === 'bulk') return;
    this.pagePanel.confirmDiscard((): void => {
      this.bulkResult.set(null);
      this.bulkError.set(null);
      this.selectedCategoryId.set(null);
      this.pagePanel.go('bulk');
    });
  }

  startStarter(): void {
    if (this.panelMode() === 'starter') return;
    this.pagePanel.confirmDiscard((): void => {
      this.bulkResult.set(null);
      this.bulkError.set(null);
      this.selectedCategoryId.set(null);
      this.pagePanel.go('starter');
    });
  }

  back(): void {
    const mode: CategoryPanelMode = this.panelMode();
    if (mode === 'overview') return;
    this.pagePanel.confirmDiscard((): void => {
      if (mode === 'add' && this.selectedCategory() !== null) {
        this.pagePanel.go('category');
      } else {
        this.clearTicksIfSelecting();
        this.closePanel();
      }
    });
  }

  closePanel(moveFocus = true): void {
    this.selectedCategoryId.set(null);
    this.pagePanel.go('overview', moveFocus);
  }

  onPanelClose(): void {
    if (this.panelMode() === 'overview' || this.onlyAddMode()) return;
    this.pagePanel.confirmDiscard((): void => {
      this.clearTicksIfSelecting();
      this.closePanel();
    });
  }

  onPanelSave(): void {
    if (this.panelMode() === 'bulk') this.bulkForm()?.submit();
    else if (this.panelMode() === 'starter') this.starterForm()?.submit();
    else this.editForm()?.submit();
  }

  saveCategory(request: CategoryCreateRequest | CategoryUpdateRequest): void {
    if (this.loading()) return;
    const stillHere: () => boolean = this.pagePanel.watchSession();
    if ('id' in request) {
      this.changes.run(() => this.categoryApi.updateCategory(request.id, request), {
        success: 'Category updated',
        fallback: 'Failed to save category',
        onDone: (): void => {
          if (stillHere()) this.editForm()?.form.markAsPristine();
          this.loadData();
        },
      });
      return;
    }
    this.changes.run(() => this.categoryApi.createCategory(request), {
      success: 'Category added',
      fallback: 'Failed to save category',
      onDone: (newId: number): void => {
        if (request.parentId !== undefined) {
          this.expandedIds.set(new Set<number>(this.expandedIds()).add(request.parentId));
        }
        if (stillHere()) {
          this.editForm()?.form.markAsPristine();
          this.selectedCategoryId.set(newId);
          this.pagePanel.go('category');
        }
        this.loadData();
      },
    });
  }

  saveBulk(request: CategoryBatchRequest): void {
    if (this.saving() || this.loading()) return;
    this.bulkError.set(null);
    const stillHere: () => boolean = this.pagePanel.watchSession();
    this.changes.run(() => this.categoryApi.createCategoriesBatch(request), {
      success: createdMessage,
      fallback: 'Failed to create categories.',
      onDone: (result: CategoryBatchResult): void => {
        this.loadData();
        if (!stillHere()) return;
        const skipped: CategoryBatchResult['skipped'] = result.skipped ?? [];
        this.bulkForm()?.form.markAsPristine();
        this.starterForm()?.markPristine();
        if (skipped.length === 0) {
          this.closePanel();
        } else {
          this.bulkResult.set({ ...result, skipped });
          if (this.panelMode() === 'starter') this.pagePanel.go('bulk');
        }
      },
      onFail: (_error: HttpErrorResponse, message: string): boolean => {
        if (stillHere()) this.bulkError.set(message);
        return false;
      },
    });
  }

  deleteCategory(category: Category | null = this.selectedCategory()): void {
    if (!category || this.blockedReasonFor(category) !== null || this.saving() || this.loading()) {
      return;
    }
    this.confirmationService.confirm({
      header: 'Delete category?',
      message: `Delete the ${category.name} category?`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-danger',
      accept: (): void => {
        if (this.loading()) return;
        const stillHere: () => boolean = this.pagePanel.watchSession();
        this.changes.run(() => this.categoryApi.deleteCategory(category.id), {
          success: 'Category deleted',
          fallback: 'Failed to delete category',
          onDone: (): void => {
            if (stillHere()) this.closePanel();
            this.loadData();
          },
        });
      },
    });
  }

  clearSelection(): void {
    this.tickedIds.set(new Set<number>());
    this.closePanel();
  }

  deleteSelected(): void {
    const selected: Category[] = this.selectedCategories();
    if (selected.length === 0 || this.saving() || this.loading()) return;
    const shown: string[] = selected.slice(0, 8).map((c: Category): string => c.name);
    const more: number = selected.length - shown.length;
    const names: string = more > 0 ? `${shown.join(', ')} and ${more} more` : shown.join(', ');
    this.confirmationService.confirm({
      header: selected.length === 1 ? 'Delete category?' : 'Delete categories?',
      message: `Delete ${selected.length === 1 ? '1 category' : `${selected.length} categories`}: ${names}?`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-danger',
      accept: (): void => this.runBulkDelete(),
    });
  }

  private runBulkDelete(): void {
    if (this.loading()) return;
    const categories: Category[] = this.categories();
    const failedIds = new Set<number>();
    const stillHere: () => boolean = this.pagePanel.watchSession();

    const deleteOne = (id: number): Observable<DeleteOutcome> => {
      const blockedByChild: boolean = categories.some(
        (c: Category): boolean => c.parent?.id === id && failedIds.has(c.id),
      );
      if (blockedByChild) {
        failedIds.add(id);
        return of({ ok: false, message: 'Its subcategories could not all be deleted.' });
      }
      return this.categoryApi.deleteCategory(id).pipe(
        map((): DeleteOutcome => ({ ok: true, message: '' })),
        catchError((error: HttpErrorResponse) =>
          of({ ok: false, message: error.error?.detail || 'Failed to delete category' }),
        ),
        tap((result): void => {
          if (!result.ok) failedIds.add(id);
        }),
      );
    };

    const levels: Observable<DeleteOutcome[]>[] = deleteOrder(
      [...this.tickedIds()],
      categories,
    ).map((level: number[]) => defer(() => forkJoin(level.map(deleteOne))));

    this.changes.run(
      () =>
        concat(...levels).pipe(
          toArray(),
          map((perLevel): DeleteOutcome[] => perLevel.flat()),
        ),
      {
        success: (results: DeleteOutcome[]): string =>
          `Deleted ${results.length} ${results.length === 1 ? 'category' : 'categories'}`,
        incomplete: (results: DeleteOutcome[]): string | null => {
          const failed: DeleteOutcome[] = results.filter((r): boolean => !r.ok);
          if (failed.length === 0) return null;
          return `Deleted ${results.length - failed.length}, ${failed.length} failed: ${failed[0].message}`;
        },
        fallback: 'Failed to delete categories',
        onDone: (): void => {
          if (stillHere()) {
            this.tickedIds.set(new Set<number>());
            this.closePanel();
          }
          this.loadData();
        },
      },
    );
  }

  viewTransactions(category: Category | null = this.selectedCategory()): void {
    if (!category) return;
    this.pagePanel.confirmDiscard((): void => {
      void this.router.navigate(['/transactions'], {
        queryParams: { categoryId: category.id, categoryName: category.name, period: 'all' },
      });
    });
  }

  private hasUnsavedEdits(mode: CategoryPanelMode): boolean {
    if (mode === 'bulk') return this.bulkEditing() && !!this.bulkForm()?.form.dirty;
    if (mode === 'starter') return !!this.starterForm()?.dirty();
    return (mode === 'category' || mode === 'add') && !!this.editForm()?.form.dirty;
  }

  private focusPanel(mode: CategoryPanelMode): void {
    if (mode === 'add') document.getElementById('category-name')?.focus();
    else if (mode === 'bulk' || mode === 'starter') return;
    else if (mode !== 'selection' || !this.ticking()) this.panel()?.focus();
  }

  private ticking(): boolean {
    const active: Element | null = document.activeElement;
    return active instanceof HTMLInputElement && active.type === 'checkbox';
  }

  private blockedReasonFor(category: Category): string | null {
    const count: number = category.transactionCount ?? 0;
    if (count > 0) return `It has ${count} ${count === 1 ? 'transaction' : 'transactions'}.`;
    if (this.categories().some((c: Category): boolean => c.parent?.id === category.id)) {
      return 'Move or delete its subcategories first.';
    }
    return null;
  }

  private clearTicksIfSelecting(): void {
    if (this.panelMode() === 'selection') this.tickedIds.set(new Set<number>());
  }

  private pruneTicks(): void {
    if (!this.filter().unusedOnly) {
      if (this.tickedIds().size > 0) this.tickedIds.set(new Set<number>());
      return;
    }
    const visible = new Set<number>(
      this.visibleNodes().flatMap((n: CategoryNode): number[] => [
        n.parent.id,
        ...n.children.map((c: Category): number => c.id),
      ]),
    );
    let next = new Set<number>(
      [...this.tickedIds()].filter((id: number): boolean => visible.has(id)),
    );
    let changed = true;
    while (changed) {
      changed = false;
      for (const id of [...next]) {
        const category: Category | undefined = this.categories().find((c: Category) => c.id === id);
        if (!category || !isUnused(category) || !isTickable(category, this.nodes(), next)) {
          next = new Set<number>([...next].filter((other: number): boolean => other !== id));
          changed = true;
        }
      }
    }
    this.tickedIds.set(next);
  }

  private closePanelIfCategoryGone(): void {
    const id: number | null = this.selectedCategoryId();
    if (this.panelMode() !== 'category' || id === null) return;
    if (this.categories().some((c: Category): boolean => c.id === id)) return;
    this.closePanel();
    this.toast.error('That category no longer exists.');
  }
}
