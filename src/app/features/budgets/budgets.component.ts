import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  OnInit,
  Signal,
  signal,
  viewChild,
  WritableSignal,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { catchError, finalize, forkJoin, map, Observable, of, skip, Subscription } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { DatePickerModule } from 'primeng/datepicker';
import { PopoverModule } from 'primeng/popover';
import { SkeletonModule } from 'primeng/skeleton';
import { ConfirmationService } from 'primeng/api';

import { Budget, BudgetStatus } from '@models/budget.model';
import { Category } from '@models/category.model';
import { BudgetApiService } from './services/budget-api.service';
import { CategoryApiService } from '@features/categories/services/category-api.service';
import { ToastService } from '@core/services/toast.service';
import { ScreenToolbarComponent } from '@shared/components/screen-toolbar/screen-toolbar';
import { SidePanelComponent } from '@shared/components/side-panel/side-panel.component';
import { PageErrorStateComponent } from '@shared/components/page-error-state/page-error-state.component';
import { toLocalDateString } from '@shared/utils/transaction.utils';
import { BudgetListComponent } from './components/budget-list/budget-list.component';
import { BudgetOverviewComponent } from './components/budget-overview/budget-overview.component';
import { BudgetCopyDialogComponent } from './components/budget-copy-dialog/budget-copy-dialog.component';
import { BudgetCategoryViewComponent } from './components/budget-category-view/budget-category-view.component';
import { BudgetAddFormComponent } from './components/budget-add-form/budget-add-form.component';
import {
  BudgetRow,
  BudgetRowGroup,
  BudgetTotals,
  CopyPreview,
  CopyPreviewRow,
  budgetRows,
  budgetTotals,
  copyPlan,
  groupBudgetRows,
  isSameMonth,
  monthLabel,
  monthName,
  parseMonthParam,
  parseYearParam,
  shiftMonth,
  unbudgetedCategories,
} from './utils/budget-helpers';
import { LookupWarnings } from '@shared/utils/lookup-warnings';

type BudgetPanelMode = 'overview' | 'category' | 'add';

@Component({
  selector: 'app-budgets',
  standalone: true,
  imports: [
    ButtonModule,
    FormsModule,
    DatePickerModule,
    PopoverModule,
    SkeletonModule,
    ScreenToolbarComponent,
    PageErrorStateComponent,
    SidePanelComponent,
    BudgetListComponent,
    BudgetOverviewComponent,
    BudgetCategoryViewComponent,
    BudgetAddFormComponent,
    BudgetCopyDialogComponent,
  ],
  templateUrl: './budgets.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BudgetsComponent implements OnInit {
  private readonly budgetApi: BudgetApiService = inject(BudgetApiService);
  private readonly categoryApi: CategoryApiService = inject(CategoryApiService);
  private readonly toast: ToastService = inject(ToastService);
  private readonly confirmationService: ConfirmationService = inject(ConfirmationService);
  private readonly destroyRef: DestroyRef = inject(DestroyRef);
  private readonly route: ActivatedRoute = inject(ActivatedRoute);
  private readonly router: Router = inject(Router);

  readonly statuses: WritableSignal<BudgetStatus[]> = signal([]);
  readonly budgets: WritableSignal<Budget[]> = signal([]);
  readonly previousBudgets: WritableSignal<Budget[]> = signal([]);
  readonly categories: WritableSignal<Category[]> = signal([]);

  readonly loading: WritableSignal<boolean> = signal(false);
  readonly loadError: WritableSignal<boolean> = signal(false);
  readonly loadedOnce: WritableSignal<boolean> = signal(false);
  readonly saving: WritableSignal<boolean> = signal(false);

  readonly selectedMonth: WritableSignal<number> = signal(new Date().getMonth() + 1);
  readonly selectedYear: WritableSignal<number> = signal(new Date().getFullYear());

  readonly panelMode: WritableSignal<BudgetPanelMode> = signal('overview');
  readonly selectedCategoryId: WritableSignal<number | null> = signal(null);

  readonly rows: Signal<BudgetRow[]> = computed((): BudgetRow[] =>
    budgetRows(this.statuses(), this.budgets()),
  );
  readonly groups: Signal<BudgetRowGroup[]> = computed((): BudgetRowGroup[] =>
    groupBudgetRows(this.rows()),
  );
  readonly totals: Signal<BudgetTotals> = computed((): BudgetTotals => budgetTotals(this.rows()));
  readonly monthName: Signal<string> = computed((): string => monthName(this.selectedMonth()));
  readonly monthLabel: Signal<string> = computed((): string =>
    monthLabel(this.selectedMonth(), this.selectedYear()),
  );
  readonly isCurrentMonth: Signal<boolean> = computed((): boolean =>
    isSameMonth(this.selectedMonth(), this.selectedYear()),
  );
  readonly selectedRow: Signal<BudgetRow | null> = computed(
    (): BudgetRow | null =>
      this.rows().find(
        (row: BudgetRow): boolean => row.status.category.id === this.selectedCategoryId(),
      ) ?? null,
  );
  readonly availableCategories: Signal<Category[]> = computed((): Category[] =>
    unbudgetedCategories(this.categories(), this.budgets()),
  );
  readonly showPanelFooter: Signal<boolean> = computed(
    (): boolean =>
      this.panelMode() !== 'overview' &&
      !(this.panelMode() === 'add' && this.availableCategories().length === 0),
  );
  readonly copyDialogVisible: WritableSignal<boolean> = signal(false);
  readonly copyCounts: Signal<{ add: number; overwrite: number }> = computed(
    (): { add: number; overwrite: number } => {
      const plan = copyPlan(this.previousBudgets(), this.budgets());
      return { add: plan.add.length, overwrite: plan.overwrite.length };
    },
  );
  readonly copyPreview: Signal<CopyPreview> = computed((): CopyPreview => {
    const plan = copyPlan(this.previousBudgets(), this.budgets());
    const current = new Map<number, number>(
      this.budgets().map((b: Budget): [number, number] => [b.category.id, b.amount]),
    );
    return {
      adds: plan.add.map((b: Budget): CopyPreviewRow => ({ name: b.category.name, to: b.amount })),
      overwrites: plan.overwrite.map((b: Budget): CopyPreviewRow => ({
        name: b.category.name,
        from: current.get(b.category.id),
        to: b.amount,
      })),
    };
  });
  readonly emptyHint: Signal<string> = computed((): string =>
    this.canCopy()
      ? "Set a limit for each category you want to track, or copy last month's limits."
      : 'Set a limit for each category you want to track.',
  );
  readonly previousMonthLabel: Signal<string> = computed((): string => {
    const previous = shiftMonth(this.selectedMonth(), this.selectedYear(), -1);
    return monthLabel(previous.month, previous.year);
  });
  readonly canCopy: Signal<boolean> = computed(
    (): boolean => this.previousBudgets().length > 0 && !this.loading(),
  );
  readonly minPickerDate: Date = new Date(2000, 0, 1);
  readonly maxPickerDate: Date = new Date(new Date().getFullYear() + 5, 11, 1);
  readonly pickedMonth: Signal<Date> = computed(
    (): Date => new Date(this.selectedYear(), this.selectedMonth() - 1, 1),
  );
  readonly canGoPrevious: Signal<boolean> = computed(
    (): boolean => this.pickedMonth().getTime() > this.minPickerDate.getTime(),
  );
  readonly canGoNext: Signal<boolean> = computed(
    (): boolean => this.pickedMonth().getTime() < this.maxPickerDate.getTime(),
  );
  readonly hasSubcategories: Signal<boolean> = computed((): boolean => {
    const id: number | undefined = this.selectedRow()?.status.category.id;
    return (
      id !== undefined && this.categories().some((c: Category): boolean => c.parent?.id === id)
    );
  });

  readonly panelTitle: Signal<string> = computed((): string => {
    switch (this.panelMode()) {
      case 'add':
        return 'Add budget';
      case 'category':
        return this.selectedRow()?.status.category.name ?? 'Budget';
      default:
        return 'Overview';
    }
  });

  private readonly injector: Injector = inject(Injector);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef<HTMLElement>);
  private readonly panel = viewChild(SidePanelComponent);

  private focusReturn: HTMLElement | null = null;

  private loadSubscription: Subscription | null = null;

  private readonly categoryView = viewChild<BudgetCategoryViewComponent>('categoryView');
  private readonly addForm = viewChild<BudgetAddFormComponent>('addForm');

  private readonly lookups = new LookupWarnings(
    (message: string): void => this.toast.error(message),
    (): boolean => this.loadedOnce() && !this.loadError(),
  );

  ngOnInit(): void {
    this.hydrateFromParams(this.route.snapshot.queryParams);
    this.loadCategories();
    this.updateUrlParams();
    this.loadMonth();

    this.route.queryParams
      .pipe(skip(1), takeUntilDestroyed(this.destroyRef))
      .subscribe((params: Params): void => {
        if (this.hydrateFromParams(params)) {
          this.closePanel(false);
          this.loadMonth();
        }
      });
  }

  loadMonth(): void {
    const month: number = this.selectedMonth();
    const year: number = this.selectedYear();
    const previous: { month: number; year: number } = shiftMonth(month, year, -1);
    this.loadSubscription?.unsubscribe();
    this.loading.set(true);
    this.loadError.set(false);
    this.loadSubscription = forkJoin({
      statuses: this.budgetApi.getBudgetStatus(month, year),
      budgets: this.budgetApi.getBudgets(month, year),
      previousBudgets: this.budgetApi.getBudgets(previous.month, previous.year),
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => this.loading.set(false)),
      )
      .subscribe({
        next: ({ statuses, budgets, previousBudgets }): void => {
          this.statuses.set(statuses);
          this.budgets.set(budgets);
          this.previousBudgets.set(previousBudgets);
          this.loadedOnce.set(true);
          this.lookups.flush();
          this.closePanelIfCategoryGone();
        },
        error: (err: unknown): void => {
          console.error('Failed to load budget data:', err);
          this.statuses.set([]);
          this.budgets.set([]);
          this.previousBudgets.set([]);
          this.loadError.set(true);
          this.focusRetry();
        },
      });
  }

  retryLoad(): void {
    this.lookups.retry();
    this.loadMonth();
  }

  onPickMonth(date: Date): void {
    this.goToMonth(date.getMonth() + 1, date.getFullYear());
  }

  previousMonth(): void {
    if (!this.canGoPrevious()) return;
    const target = shiftMonth(this.selectedMonth(), this.selectedYear(), -1);
    this.goToMonth(target.month, target.year);
  }

  nextMonth(): void {
    if (!this.canGoNext()) return;
    const target = shiftMonth(this.selectedMonth(), this.selectedYear(), 1);
    this.goToMonth(target.month, target.year);
  }

  thisMonth(): void {
    const now: Date = new Date();
    this.goToMonth(now.getMonth() + 1, now.getFullYear());
  }

  goToMonth(month: number, year: number): void {
    this.confirmDiscardIfDirty((): void => {
      this.selectedMonth.set(month);
      this.selectedYear.set(year);
      this.closePanel(false);
      this.clearMonthData();
      this.updateUrlParams();
      this.loadMonth();
    });
  }

  private clearMonthData(): void {
    this.statuses.set([]);
    this.budgets.set([]);
    this.previousBudgets.set([]);
  }

  private focusRetry(): void {
    afterNextRender(
      (): void => {
        const retry: HTMLElement | null = this.host.nativeElement.querySelector(
          'app-page-error-state button',
        );
        retry?.focus();
      },
      { injector: this.injector },
    );
  }

  openCopyDialog(): void {
    if (this.loading()) return;
    this.copyDialogVisible.set(true);
  }

  runCopy(mode: 'fill' | 'replace'): void {
    if (this.saving() || this.loading()) return;
    const plan = copyPlan(this.previousBudgets(), this.budgets());
    const items: Budget[] = mode === 'fill' ? plan.add : [...plan.add, ...plan.overwrite];
    if (items.length === 0) {
      this.loadMonth();
      return;
    }
    this.saving.set(true);
    const month: number = this.selectedMonth();
    const year: number = this.selectedYear();
    const currentIds = new Map<number, number>(
      this.budgets().map((b: Budget): [number, number] => [b.category.id, b.id]),
    );
    const kinds: ('added' | 'updated')[] = items.map((item: Budget): 'added' | 'updated' =>
      currentIds.has(item.category.id) ? 'updated' : 'added',
    );
    const limits = (count: number): string => `${count} ${count === 1 ? 'limit' : 'limits'}`;
    const calls: Observable<boolean>[] = items.map((item: Budget): Observable<boolean> => {
      const existingId: number | undefined = currentIds.get(item.category.id);
      const request: Observable<number> =
        existingId !== undefined
          ? this.budgetApi.updateBudget(existingId, item.amount)
          : this.budgetApi.createBudget(item.category.id, item.amount, month, year);
      return request.pipe(
        map((): boolean => true),
        catchError((): Observable<boolean> => of(false)),
      );
    });
    forkJoin(calls)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => this.saving.set(false)),
      )
      .subscribe((results: boolean[]): void => {
        const done = (kind: 'added' | 'updated'): number =>
          results.filter((ok: boolean, i: number): boolean => ok && kinds[i] === kind).length;
        const failed: number = results.filter((ok: boolean): boolean => !ok).length;
        const parts: string[] = [];
        if (done('added') > 0) parts.push(`Added ${limits(done('added'))}`);
        if (done('updated') > 0) {
          parts.push(`${parts.length === 0 ? 'Updated' : 'updated'} ${limits(done('updated'))}`);
        }
        if (failed === 0) {
          this.toast.success(parts.join(', '));
        } else {
          this.toast.error(
            [...(parts.length > 0 ? parts : ['No limits copied']), `${failed} failed`].join(', '),
          );
        }
        this.loadMonth();
      });
  }

  openCategory(row: BudgetRow): void {
    if (this.panelMode() === 'category' && this.selectedCategoryId() === row.status.category.id) {
      return;
    }
    this.confirmDiscardIfDirty((): void => {
      this.selectedCategoryId.set(row.status.category.id);
      this.go('category');
    });
  }

  startAdd(): void {
    if (this.panelMode() === 'add' || this.loadError()) return;
    this.confirmDiscardIfDirty((): void => {
      this.selectedCategoryId.set(null);
      this.go('add');
    });
  }

  closePanel(moveFocus = true): void {
    this.selectedCategoryId.set(null);
    this.go('overview', moveFocus);
  }

  onPanelClose(): void {
    if (this.panelMode() === 'overview') return;
    this.confirmDiscardIfDirty((): void => this.closePanel());
  }

  onPanelSave(): void {
    if (this.panelMode() === 'category') {
      this.categoryView()?.submit();
    } else if (this.panelMode() === 'add') {
      this.addForm()?.submit();
    }
  }

  saveLimit(amount: number): void {
    const row: BudgetRow | null = this.selectedRow();
    if (!row || this.saving() || this.loading()) return;
    this.saving.set(true);
    const request: Observable<number> =
      row.budgetId !== null
        ? this.budgetApi.updateBudget(row.budgetId, amount)
        : this.budgetApi.createBudget(
            row.status.category.id,
            amount,
            this.selectedMonth(),
            this.selectedYear(),
          );
    request
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => this.saving.set(false)),
      )
      .subscribe({
        next: (): void => {
          this.toast.success(row.budgetId !== null ? 'Budget updated' : 'Budget added');
          this.categoryView()?.form.markAsPristine();
          this.loadMonth();
        },
        error: (error: HttpErrorResponse): void => {
          console.error('Error saving budget:', error);
          this.toast.error(error.error?.detail || 'Failed to save budget');
          this.reloadIfBudgetExists(error);
        },
      });
  }

  addBudget(request: { categoryId: number; amount: number }): void {
    if (this.saving() || this.loading()) return;
    this.saving.set(true);
    this.budgetApi
      .createBudget(request.categoryId, request.amount, this.selectedMonth(), this.selectedYear())
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => this.saving.set(false)),
      )
      .subscribe({
        next: (): void => {
          this.toast.success('Budget added');
          this.addForm()?.form.markAsPristine();
          this.selectedCategoryId.set(request.categoryId);
          this.go('category');
          this.loadMonth();
        },
        error: (error: HttpErrorResponse): void => {
          console.error('Error adding budget:', error);
          this.toast.error(error.error?.detail || 'Failed to add budget');
          this.reloadIfBudgetExists(error);
        },
      });
  }

  private reloadIfBudgetExists(error: HttpErrorResponse): void {
    if (String(error.error?.detail ?? '').includes('already exists')) {
      this.loadMonth();
    }
  }

  removeBudget(): void {
    const row: BudgetRow | null = this.selectedRow();
    if (!row || row.budgetId === null || this.saving() || this.loading()) return;
    const budgetId: number = row.budgetId;
    this.confirmationService.confirm({
      header: 'Remove budget?',
      message: `Remove the ${row.status.category.name} budget for ${this.monthLabel()}?`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Remove',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-danger',
      accept: (): void => {
        if (this.saving()) return;
        this.saving.set(true);
        this.budgetApi
          .deleteBudget(budgetId)
          .pipe(
            takeUntilDestroyed(this.destroyRef),
            finalize((): void => this.saving.set(false)),
          )
          .subscribe({
            next: (): void => {
              this.toast.success('Budget removed');
              this.closePanel();
              this.loadMonth();
            },
            error: (error: unknown): void => {
              console.error('Failed to remove budget:', error);
              this.toast.error('Failed to remove budget');
            },
          });
      },
    });
  }

  viewTransactions(): void {
    const row: BudgetRow | null = this.selectedRow();
    if (!row) return;
    this.confirmDiscardIfDirty((): void => {
      const month: number = this.selectedMonth();
      const year: number = this.selectedYear();
      void this.router.navigate(['/transactions'], {
        queryParams: {
          categoryId: row.status.category.id,
          categoryName: row.status.category.name,
          startDate: toLocalDateString(new Date(year, month - 1, 1)),
          endDate: toLocalDateString(new Date(year, month, 0)),
        },
      });
    });
  }

  private go(mode: BudgetPanelMode, moveFocus = true): void {
    if (!moveFocus) {
      this.focusReturn = null;
      this.panelMode.set(mode);
      return;
    }
    if (mode === 'overview' && this.panelMode() === 'overview') return;
    if (this.panelMode() === 'overview' && mode !== 'overview') {
      this.focusReturn = document.activeElement as HTMLElement | null;
    }
    this.panelMode.set(mode);
    afterNextRender(
      (): void => {
        const target: HTMLElement | null = this.focusReturn;
        if (mode === 'overview' && target?.isConnected) {
          target.focus();
        } else {
          this.panel()?.focus();
        }
        if (mode === 'overview') this.focusReturn = null;
      },
      { injector: this.injector },
    );
  }

  private closePanelIfCategoryGone(): void {
    const id: number | null = this.selectedCategoryId();
    if (this.panelMode() !== 'category' || id === null) return;
    if (this.rows().some((row: BudgetRow): boolean => row.status.category.id === id)) return;
    this.closePanel();
    this.toast.error('That budget no longer exists.');
  }

  private confirmDiscardIfDirty(proceed: () => void): void {
    const mode: BudgetPanelMode = this.panelMode();
    const dirty: boolean =
      (mode === 'category' && !!this.categoryView()?.form.dirty) ||
      (mode === 'add' && !!this.addForm()?.form.dirty);
    if (!dirty) {
      proceed();
      return;
    }
    this.confirmationService.confirm({
      header: 'Discard changes?',
      message: 'You have unsaved changes. Discard them?',
      acceptLabel: 'Discard',
      rejectLabel: 'Keep editing',
      acceptButtonStyleClass: 'p-button-danger',
      accept: proceed,
    });
  }

  private hydrateFromParams(params: Params): boolean {
    const month: number | undefined = parseMonthParam(params['month']);
    const year: number | undefined = parseYearParam(params['year']);
    let changed = false;
    if (month !== undefined && month !== this.selectedMonth()) {
      this.selectedMonth.set(month);
      changed = true;
    }
    if (year !== undefined && year !== this.selectedYear()) {
      this.selectedYear.set(year);
      changed = true;
    }
    return changed;
  }

  private updateUrlParams(): void {
    void this.router.navigate([], {
      queryParams: { month: this.selectedMonth(), year: this.selectedYear() },
      queryParamsHandling: 'replace',
      replaceUrl: true,
    });
  }

  private loadCategories(): void {
    this.categoryApi
      .getCategories(true)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (categories: Category[]): void => this.categories.set(categories),
        error: (err: unknown): void => {
          console.error('Failed to load categories:', err);
          this.lookups.fail('Failed to load categories', (): void => this.loadCategories());
        },
      });
  }
}
