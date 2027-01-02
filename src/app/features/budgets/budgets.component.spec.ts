import { vi, Mock, Mocked } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { NEVER, BehaviorSubject, of, Subject, throwError } from 'rxjs';
import { Confirmation, ConfirmationService } from 'primeng/api';

import { BudgetsComponent } from './budgets.component';
import { BudgetApiService } from './services/budget-api.service';
import { BudgetCategoryViewComponent } from './components/budget-category-view/budget-category-view.component';
import { CategoryApiService } from '@features/categories/services/category-api.service';
import { ToastService } from '@core/services/toast.service';
import { Budget, BudgetStatus } from '@models/budget.model';
import { Category, CategoryType } from '@models/category.model';
import { SKIP_TOAST_OPTIONS } from '@core/auth/error-toast';

interface MockActivatedRoute {
  snapshot: { queryParams: Params };
  queryParams: BehaviorSubject<Params>;
}

const cat = (id: number, name: string): Category =>
  ({
    id,
    userId: 1,
    name,
    type: CategoryType.EXPENSE,
    parent: null,
    icon: 'pi-tag',
    color: '#3B82F6',
  }) as Category;

const status = (category: Category, budgeted: number, spent: number): BudgetStatus => ({
  category,
  budgetedAmount: budgeted,
  spentAmount: spent,
  remainingAmount: budgeted - spent,
  percentageUsed: budgeted ? (spent / budgeted) * 100 : 0,
});

const budget = (id: number, category: Category, amount: number, month = 10): Budget => ({
  id,
  userId: 1,
  category,
  amount,
  month,
  year: 2026,
});

describe('BudgetsComponent', () => {
  let component: BudgetsComponent;
  let fixture: ComponentFixture<BudgetsComponent>;
  let mockBudgetApi: Mocked<
    Pick<
      BudgetApiService,
      'getBudgetStatus' | 'getBudgets' | 'createBudget' | 'updateBudget' | 'deleteBudget'
    >
  >;
  let mockCategoryApi: Mocked<Pick<CategoryApiService, 'getCategories'>>;
  let mockToast: Mocked<Pick<ToastService, 'success' | 'error'>>;
  let mockConfirmationService: { confirm: Mock<(confirmation: Confirmation) => void> };
  let mockRouter: Mocked<Pick<Router, 'navigate'>>;
  let mockActivatedRoute: MockActivatedRoute;

  const groceries = cat(1, 'Groceries');
  const dining = cat(2, 'Dining out');
  const transport = cat(3, 'Transport');
  const travel = cat(4, 'Travel');
  const allCategories = [groceries, dining, transport, travel];
  const statuses = [
    status(groceries, 450, 512),
    status(dining, 200, 184),
    status(transport, 250, 96),
  ];
  const thisMonth = [
    budget(11, groceries, 450),
    budget(12, dining, 200),
    budget(13, transport, 250),
  ];
  const lastMonth = [
    budget(21, groceries, 450, 9),
    budget(22, dining, 180, 9),
    budget(23, travel, 100, 9),
  ];

  const confirmAccept = (index = 0): void =>
    mockConfirmationService.confirm.mock.calls[index][0].accept!();
  const dirtyCategoryForm = (): void => {
    fixture.detectChanges();
    const view = fixture.debugElement.query(By.directive(BudgetCategoryViewComponent))
      .componentInstance as BudgetCategoryViewComponent;
    view.form.markAsDirty();
  };

  let wideViewport: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    mockBudgetApi = {
      getBudgetStatus: vi.fn().mockReturnValue(of(statuses)),
      getBudgets: vi
        .fn()
        .mockImplementation((month: number) => of(month === 10 ? thisMonth : lastMonth)),
      createBudget: vi.fn().mockReturnValue(of(99)),
      updateBudget: vi.fn().mockReturnValue(of(11)),
      deleteBudget: vi.fn().mockReturnValue(of(undefined)),
    };
    mockCategoryApi = { getCategories: vi.fn().mockReturnValue(of(allCategories)) };
    mockToast = { success: vi.fn(), error: vi.fn() };
    mockConfirmationService = { confirm: vi.fn() };
    mockRouter = { navigate: vi.fn() };
    mockActivatedRoute = {
      snapshot: { queryParams: { month: '10', year: '2026' } },
      queryParams: new BehaviorSubject<Params>({ month: '10', year: '2026' }),
    };

    await TestBed.configureTestingModule({
      imports: [BudgetsComponent, NoopAnimationsModule],
      providers: [
        { provide: BudgetApiService, useValue: mockBudgetApi },
        { provide: CategoryApiService, useValue: mockCategoryApi },
        { provide: ToastService, useValue: mockToast },
        {
          provide: ConfirmationService,
          useValue: { ...mockConfirmationService, requireConfirmation$: NEVER },
        },
        { provide: Router, useValue: mockRouter },
        { provide: ActivatedRoute, useValue: mockActivatedRoute },
      ],
    }).compileComponents();

    wideViewport = vi.spyOn(window, 'matchMedia').mockReturnValue({
      matches: true,
      addEventListener: (): void => undefined,
      removeEventListener: (): void => undefined,
    } as unknown as MediaQueryList);

    fixture = TestBed.createComponent(BudgetsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => wideViewport.mockRestore());

  describe('loading', () => {
    it('should load the status, this month and last month together for the URL month', () => {
      expect(mockBudgetApi.getBudgetStatus).toHaveBeenCalledWith(10, 2026);
      expect(mockBudgetApi.getBudgets).toHaveBeenCalledWith(10, 2026);
      expect(mockBudgetApi.getBudgets).toHaveBeenCalledWith(9, 2026);
      expect(component.statuses()).toEqual(statuses);
      expect(component.loadedOnce()).toBe(true);
      expect(component.canCopy()).toBe(true);
    });

    it('should flag the error, with no message, when the first load fails', () => {
      mockBudgetApi.getBudgetStatus.mockReturnValue(throwError(() => new Error('down')));

      fixture = TestBed.createComponent(BudgetsComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();

      expect(mockToast.error).not.toHaveBeenCalled();
      expect(component.loadError()).toBe(true);
      expect(component.loading()).toBe(false);
    });
  });

  describe('modes and navigation', () => {
    it('should start in overview with the month totals and nothing selected', () => {
      expect(component.panelMode()).toBe('overview');
      expect(component.selectedCategoryId()).toBeNull();
      expect(component.panelTitle()).toBe('Overview');
      expect(component.totals().budgeted).toBe(900);
    });

    it('should open a category with its name as the panel title, and Back or Close return to overview', () => {
      component.openCategory(component.rows()[0]);

      expect(component.panelMode()).toBe('category');
      expect(component.panelTitle()).toBe('Groceries');

      component.onPanelClose();

      expect(component.panelMode()).toBe('overview');
      expect(component.selectedCategoryId()).toBeNull();

      component.openCategory(component.rows()[0]);
      component.onPanelClose();

      expect(component.panelMode()).toBe('overview');
    });

    it('should do nothing on Close or Escape in overview', () => {
      component.onPanelClose();

      expect(component.panelMode()).toBe('overview');
    });

    it('should open add and return from it with Back', () => {
      component.startAdd();

      expect(component.panelMode()).toBe('add');
      expect(component.panelTitle()).toBe('Add budget');

      component.onPanelClose();

      expect(component.panelMode()).toBe('overview');
    });

    it('should offer only categories without a budget this month in the add form', () => {
      expect(component.availableCategories().map((c) => c.id)).toEqual([4]);
    });
  });

  describe('month', () => {
    it('should cross the year boundary and write the new month to the URL once', () => {
      mockActivatedRoute.snapshot.queryParams = { month: '12', year: '2026' };
      component.selectedMonth.set(12);
      component.selectedYear.set(2026);
      mockRouter.navigate.mockClear();

      component.nextMonth();

      expect(component.selectedMonth()).toBe(1);
      expect(component.selectedYear()).toBe(2027);
      expect(mockRouter.navigate).toHaveBeenCalledTimes(1);
      expect(mockRouter.navigate.mock.calls[0][1]).toMatchObject({
        queryParams: { month: 1, year: 2027 },
      });
    });

    it('should return the panel to overview and reload when the month changes', () => {
      component.openCategory(component.rows()[0]);
      mockBudgetApi.getBudgetStatus.mockClear();

      component.previousMonth();

      expect(component.panelMode()).toBe('overview');
      expect(component.selectedCategoryId()).toBeNull();
      expect(component.selectedMonth()).toBe(9);
      expect(mockBudgetApi.getBudgetStatus).toHaveBeenCalledWith(9, 2026);
    });

    it('should jump back to the current month with This month', () => {
      component.thisMonth();
      const now = new Date();

      expect(component.selectedMonth()).toBe(now.getMonth() + 1);
      expect(component.selectedYear()).toBe(now.getFullYear());
      expect(component.isCurrentMonth()).toBe(true);
    });

    it('should not reload twice when the router echoes our own URL (PF-819), but reload on an external change', () => {
      mockBudgetApi.getBudgetStatus.mockClear();

      mockActivatedRoute.queryParams.next({ month: '10', year: '2026' });

      expect(mockBudgetApi.getBudgetStatus).not.toHaveBeenCalled();

      mockActivatedRoute.queryParams.next({ month: '3', year: '2025' });

      expect(mockBudgetApi.getBudgetStatus).toHaveBeenCalledTimes(1);
      expect(mockBudgetApi.getBudgetStatus).toHaveBeenCalledWith(3, 2025);
    });

    it('should ignore a month outside 1 to 12 in the URL instead of showing it', () => {
      mockBudgetApi.getBudgetStatus.mockClear();

      mockActivatedRoute.queryParams.next({ month: '13', year: '2026' });

      expect(component.selectedMonth()).toBe(10);
      expect(component.monthLabel()).toBe('October 2026');
      expect(mockBudgetApi.getBudgetStatus).not.toHaveBeenCalled();
    });
  });

  describe('save limit', () => {
    it('should update an existing budget by id once, toast, reload and stay on the category', () => {
      component.openCategory(component.rows()[0]);
      mockBudgetApi.getBudgetStatus.mockClear();

      component.saveLimit(500);

      expect(mockBudgetApi.updateBudget).toHaveBeenCalledWith(11, 500);
      expect(mockBudgetApi.createBudget).not.toHaveBeenCalled();
      expect(mockToast.success).toHaveBeenCalledWith('Budget updated');
      expect(mockBudgetApi.getBudgetStatus).toHaveBeenCalledTimes(1);
      expect(component.panelMode()).toBe('category');
    });

    describe('a category with no budget yet', () => {
      const travelRow = (): void => {
        mockBudgetApi.getBudgetStatus.mockReturnValue(of([...statuses, status(travel, 0, 30)]));
        component.loadMonth();
        component.openCategory(component.rows().find((r) => r.status.category.id === 4)!);
      };

      it('should create the budget and say "Budget added"', () => {
        travelRow();

        component.saveLimit(100);

        expect(mockBudgetApi.createBudget).toHaveBeenCalledWith(4, 100, 10, 2026);
        expect(mockToast.success).toHaveBeenCalledWith('Budget added');
        expect(mockToast.success).not.toHaveBeenCalledWith('Budget updated');
      });

      it('should reload the month on a "budget already exists" error so the next save updates by id', () => {
        travelRow();
        mockBudgetApi.createBudget.mockReturnValue(
          throwError(() => ({
            error: {
              detail: 'A budget already exists for this category in the specified month and year.',
            },
          })),
        );
        mockBudgetApi.getBudgetStatus.mockClear();

        component.saveLimit(100);

        expect(mockToast.error).toHaveBeenCalledWith(
          'A budget already exists for this category in the specified month and year.',
        );
        expect(mockBudgetApi.getBudgetStatus).toHaveBeenCalledTimes(1);
      });

      it('should not reload after some other failure', () => {
        travelRow();
        mockBudgetApi.createBudget.mockReturnValue(throwError(() => ({ error: {} })));
        mockBudgetApi.getBudgetStatus.mockClear();

        component.saveLimit(100);

        expect(mockToast.error).toHaveBeenCalledWith('Failed to save budget');
        expect(mockBudgetApi.getBudgetStatus).not.toHaveBeenCalled();
      });
    });

    it('should ignore a second save while the first is in flight', () => {
      component.openCategory(component.rows()[0]);
      mockBudgetApi.updateBudget.mockReturnValue(new Subject<number>());

      component.saveLimit(500);
      component.saveLimit(600);

      expect(mockBudgetApi.updateBudget).toHaveBeenCalledTimes(1);
      expect(component.saving()).toBe(true);
    });

    it('should toast the API message and keep the panel when saving fails', () => {
      component.openCategory(component.rows()[0]);
      mockBudgetApi.updateBudget.mockReturnValue(
        throwError(() => ({ error: { detail: 'Budget conflict' } })),
      );

      component.saveLimit(500);

      expect(mockToast.error).toHaveBeenCalledWith('Budget conflict');
      expect(component.panelMode()).toBe('category');
      expect(component.saving()).toBe(false);
    });
  });

  describe('save limit without a known budget id', () => {
    it('should create the budget when the id could not be found', () => {
      mockBudgetApi.getBudgets.mockImplementation((month: number) =>
        of(month === 10 ? [] : lastMonth),
      );
      component.loadMonth();
      component.openCategory(component.rows()[0]);

      component.saveLimit(500);

      expect(mockBudgetApi.createBudget).toHaveBeenCalledWith(1, 500, 10, 2026);
      expect(mockBudgetApi.updateBudget).not.toHaveBeenCalled();
    });
  });

  describe('add budget', () => {
    it('should create the budget, open its category and reload', () => {
      component.startAdd();
      mockBudgetApi.getBudgetStatus.mockClear();
      mockBudgetApi.getBudgetStatus.mockReturnValue(of([...statuses, status(travel, 120, 0)]));

      component.addBudget({ categoryId: 4, amount: 120 });

      expect(mockBudgetApi.createBudget).toHaveBeenCalledWith(4, 120, 10, 2026);
      expect(mockToast.success).toHaveBeenCalledWith('Budget added');
      expect(component.panelMode()).toBe('category');
      expect(component.selectedCategoryId()).toBe(4);
      expect(mockBudgetApi.getBudgetStatus).toHaveBeenCalledTimes(1);
    });

    it('should still open the add form when every category already has a budget', () => {
      mockBudgetApi.getBudgets.mockImplementation(() =>
        of(allCategories.map((c, i) => budget(30 + i, c, 10))),
      );
      component.loadMonth();

      component.startAdd();

      expect(component.availableCategories()).toEqual([]);
      expect(component.panelMode()).toBe('add');
    });
  });

  describe('remove budget', () => {
    it('should confirm by name and month, then delete, toast, close and reload', () => {
      component.openCategory(component.rows()[0]);
      mockBudgetApi.getBudgetStatus.mockClear();

      component.removeBudget();

      expect(mockConfirmationService.confirm.mock.calls[0][0].message).toContain('Groceries');
      expect(mockConfirmationService.confirm.mock.calls[0][0].message).toContain('October');
      expect(mockBudgetApi.deleteBudget).not.toHaveBeenCalled();

      confirmAccept();

      expect(mockBudgetApi.deleteBudget).toHaveBeenCalledWith(11);
      expect(mockToast.success).toHaveBeenCalledWith('Budget removed');
      expect(component.panelMode()).toBe('overview');
      expect(mockBudgetApi.getBudgetStatus).toHaveBeenCalledTimes(1);
    });

    it('should never delete when the budget id is unknown', () => {
      mockBudgetApi.getBudgets.mockImplementation((month: number) =>
        of(month === 10 ? [] : lastMonth),
      );
      component.loadMonth();
      component.openCategory(component.rows()[0]);

      component.removeBudget();

      expect(component.rows()[0].budgetId).toBeNull();
      expect(mockConfirmationService.confirm).not.toHaveBeenCalled();
      expect(mockBudgetApi.deleteBudget).not.toHaveBeenCalled();
    });

    it('should toast and keep the category when removing fails', () => {
      component.openCategory(component.rows()[0]);
      mockBudgetApi.deleteBudget.mockReturnValue(throwError(() => ({})));

      component.removeBudget();
      confirmAccept();

      expect(mockToast.error).toHaveBeenCalledWith('Failed to remove budget');
      expect(component.panelMode()).toBe('category');
    });
  });

  describe('a category that disappears', () => {
    it('should return to overview and say so when the selected category is gone after a reload', () => {
      component.openCategory(component.rows()[0]);
      mockBudgetApi.getBudgetStatus.mockReturnValue(of([status(dining, 200, 184)]));

      component.loadMonth();

      expect(component.panelMode()).toBe('overview');
      expect(component.selectedCategoryId()).toBeNull();
      expect(mockToast.error).toHaveBeenCalledWith('That budget no longer exists.');
    });

    it('should leave the add form open across a reload', () => {
      component.startAdd();

      component.loadMonth();

      expect(component.panelMode()).toBe('add');
    });
  });

  describe('unsaved edits', () => {
    it('should ask before leaving the page only while there are unsaved edits', async () => {
      component.openCategory(component.rows()[0]);
      fixture.detectChanges();
      const clean = await component.canLeave();
      dirtyCategoryForm();
      const kept = component.canLeave();
      mockConfirmationService.confirm.mock.calls[0][0].reject!();

      expect(clean).toBe(true);
      expect(await kept).toBe(false);
      expect(mockConfirmationService.confirm).toHaveBeenCalledTimes(1);
    });

    it('should ask before leaving a dirty category form by any route, and not when pristine', () => {
      component.openCategory(component.rows()[0]);
      fixture.detectChanges();

      component.openCategory(component.rows()[1]);

      expect(mockConfirmationService.confirm).not.toHaveBeenCalled();
      expect(component.selectedCategoryId()).toBe(dining.id);

      dirtyCategoryForm();

      component.openCategory(component.rows()[0]);
      component.onPanelClose();
      component.onPanelClose();
      component.nextMonth();
      component.startAdd();
      component.viewTransactions();
      expect(mockConfirmationService.confirm).toHaveBeenCalledTimes(6);
      expect(component.panelMode()).toBe('category');
      expect(component.selectedMonth()).toBe(10);
      expect(mockRouter.navigate).not.toHaveBeenCalledWith(['/transactions'], expect.anything());
    });

    it('should proceed when the user chooses Discard', () => {
      component.openCategory(component.rows()[0]);
      dirtyCategoryForm();
      component.nextMonth();

      confirmAccept();

      expect(component.selectedMonth()).toBe(11);
      expect(component.panelMode()).toBe('overview');
    });
  });

  describe('view transactions', () => {
    it('should open Transactions for the category and the whole month', () => {
      component.openCategory(component.rows()[0]);

      component.viewTransactions();

      expect(mockRouter.navigate).toHaveBeenCalledWith(['/transactions'], {
        queryParams: {
          categoryId: 1,
          categoryName: 'Groceries',
          startDate: '2026-10-01',
          endDate: '2026-10-31',
        },
      });
    });
  });

  describe('copy last month', () => {
    const overviewButton = (name: string): HTMLButtonElement | undefined =>
      Array.from<HTMLButtonElement>(
        fixture.nativeElement.querySelectorAll('app-budget-overview button'),
      ).find((b) => b.textContent?.trim() === name);

    it('should open the dialog from the overview with counts of what would be added and overwritten', () => {
      overviewButton("Copy last month's limits")?.click();
      fixture.detectChanges();

      expect(component.copyDialogVisible()).toBe(true);
      expect(component.copyCounts()).toEqual({ add: 1, overwrite: 1 });
      expect(component.copyPreview().adds.map((r) => r.name)).toEqual(['Travel']);
      expect(component.copyPreview().overwrites).toEqual([
        expect.objectContaining({ name: 'Dining out', from: 200, to: 180 }),
      ]);
      expect(component.previousMonthLabel()).toBe('September 2026');
    });

    it('should hide Copy when last month has no budgets', () => {
      mockBudgetApi.getBudgets.mockImplementation((month: number) =>
        of(month === 10 ? thisMonth : []),
      );

      component.loadMonth();
      fixture.detectChanges();

      expect(component.canCopy()).toBe(false);
      expect(overviewButton("Copy last month's limits")).toBeUndefined();
    });

    it('should fill gaps only: add missing categories and never touch an existing limit', () => {
      mockBudgetApi.getBudgetStatus.mockClear();

      component.runCopy('fill');

      expect(mockBudgetApi.createBudget).toHaveBeenCalledTimes(1);
      expect(mockBudgetApi.createBudget).toHaveBeenCalledWith(4, 100, 10, 2026);
      expect(mockToast.success).toHaveBeenCalledWith('Added 1 limit');
      expect(mockBudgetApi.getBudgetStatus).toHaveBeenCalledTimes(1);
      expect(component.panelMode()).toBe('overview');
    });

    it('should replace all: also overwrite differing limits, skip identical ones, and never remove this-month-only ones', () => {
      component.runCopy('replace');

      expect(mockBudgetApi.createBudget).toHaveBeenCalledTimes(1);
      expect(mockBudgetApi.createBudget).toHaveBeenCalledWith(4, 100, 10, 2026);
      expect(mockBudgetApi.updateBudget).toHaveBeenCalledTimes(1);
      expect(mockBudgetApi.updateBudget).toHaveBeenCalledWith(12, 180);
      expect(mockBudgetApi.deleteBudget).not.toHaveBeenCalled();
      expect(mockToast.success).toHaveBeenCalledWith('Added 1 limit, updated 1 limit');
    });

    it('should count overwrites in the toast: "Updated N limits" when nothing new is added', () => {
      mockBudgetApi.getBudgets.mockImplementation((month: number) =>
        of(month === 10 ? thisMonth : [budget(22, dining, 180, 9)]),
      );
      component.loadMonth();

      component.runCopy('replace');

      expect(mockBudgetApi.createBudget).not.toHaveBeenCalled();
      expect(mockToast.success).toHaveBeenCalledWith('Updated 1 limit');
    });

    it('should report a partial failure, still reload and not claim full success', () => {
      mockBudgetApi.updateBudget.mockReturnValue(throwError(() => ({})));
      mockBudgetApi.getBudgetStatus.mockClear();

      component.runCopy('replace');

      expect(mockToast.error).toHaveBeenCalledWith('Added 1 limit, 1 failed');
      expect(mockToast.success).not.toHaveBeenCalled();
      expect(mockBudgetApi.getBudgetStatus).toHaveBeenCalledTimes(1);
      expect(component.saving()).toBe(false);
    });

    it('should ignore a second copy while the first is still running', () => {
      mockBudgetApi.createBudget.mockReturnValue(new Subject<number>());

      component.runCopy('fill');
      component.runCopy('fill');

      expect(mockBudgetApi.createBudget).toHaveBeenCalledTimes(1);
      expect(component.saving()).toBe(true);
    });

    it('should just reload when there is nothing to copy', () => {
      mockBudgetApi.getBudgets.mockImplementation(() => of(thisMonth));
      component.loadMonth();
      mockBudgetApi.getBudgetStatus.mockClear();

      component.runCopy('fill');

      expect(mockBudgetApi.createBudget).not.toHaveBeenCalled();
      expect(mockBudgetApi.getBudgetStatus).toHaveBeenCalledTimes(1);
    });
  });

  describe('layout and states', () => {
    const aside = (): HTMLElement => fixture.nativeElement.querySelector('app-side-panel aside');

    it('should put the panel before the list in the page so a phone reads in the order it shows', () => {
      const panel: Node = fixture.nativeElement.querySelector('app-side-panel');
      const list: Node = fixture.nativeElement.querySelector('app-budget-list');
      expect(panel.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('should title the panel with an h2 so the page outline goes h1 then h2', () => {
      expect(aside().querySelector('h2')).toBeTruthy();
      expect(aside().querySelector('h3')).toBeNull();
    });

    it('should give the month arrows a hover and a dark-mode style', () => {
      for (const label of ['Previous month', 'Next month']) {
        const arrow: HTMLElement = fixture.nativeElement.querySelector(`[aria-label="${label}"]`);
        expect(arrow.classList.contains('hover:bg-surface-100')).toBe(true);
        expect(arrow.classList.contains('dark:hover:bg-surface-800')).toBe(true);
      }
    });

    it('should hide the add form footer button when every category already has a budget', () => {
      mockBudgetApi.getBudgets.mockImplementation(() =>
        of(allCategories.map((c, i) => budget(30 + i, c, 10))),
      );
      component.loadMonth();
      const footerButtons = (): string[] =>
        Array.from<HTMLElement>(
          fixture.nativeElement.querySelectorAll('app-side-panel aside button'),
        ).map((b) => b.textContent?.trim() ?? '');

      component.startAdd();
      fixture.detectChanges();

      expect(component.panelMode()).toBe('add');
      expect(footerButtons()).not.toContain('Add budget');
    });

    it('should still show the add form footer button while some category has no budget', () => {
      component.startAdd();
      fixture.detectChanges();

      const labels = Array.from<HTMLElement>(
        fixture.nativeElement.querySelectorAll('app-side-panel aside button'),
      ).map((b) => b.textContent?.trim());
      expect(labels).toContain('Add budget');
    });

    it('should always render the panel, showing the overview with what is left to spend', () => {
      expect(aside().getAttribute('aria-label')).toBe('Overview');
      expect(
        fixture.nativeElement.querySelector('[data-testid="over-amount"]').textContent,
      ).toContain('$62.00 over');
      expect(
        fixture.nativeElement.querySelector('[data-testid="remaining"]').textContent,
      ).toContain('$170.00 left in the other');
    });

    it('should show the full skeleton on the first load only, with no panel yet', () => {
      const first = TestBed.createComponent(BudgetsComponent);
      mockBudgetApi.getBudgetStatus.mockReturnValue(new Subject<BudgetStatus[]>());

      first.detectChanges();

      expect(first.nativeElement.querySelector('[aria-busy="true"] p-skeleton')).toBeTruthy();
      expect(first.nativeElement.querySelector('app-side-panel')).toBeNull();
    });

    it('should keep the same panel element mounted across a month change and a save', () => {
      const panel = fixture.nativeElement.querySelector('app-side-panel');

      component.nextMonth();
      fixture.detectChanges();
      component.openCategory(component.rows()[0]);
      component.saveLimit(1);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('app-side-panel')).toBe(panel);
    });

    it('should show a skeleton in the panel body for a just-added category that has not loaded yet', () => {
      mockBudgetApi.getBudgetStatus.mockReturnValue(NEVER);
      component.addBudget({ categoryId: 4, amount: 100 });

      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('app-side-panel p-skeleton')).toBeTruthy();
    });

    it('should offer copying in the empty month message only when last month has limits', () => {
      mockBudgetApi.getBudgetStatus.mockReturnValue(of([]));
      mockBudgetApi.getBudgets.mockImplementation(() => of([]));

      component.loadMonth();
      fixture.detectChanges();

      expect(
        fixture.nativeElement.querySelector('[data-testid="empty-hint"]').textContent.trim(),
      ).toBe('Set a limit for each category you want to track.');

      mockBudgetApi.getBudgets.mockImplementation((month: number) =>
        of(month === 9 ? lastMonth : []),
      );

      component.loadMonth();
      fixture.detectChanges();

      expect(
        fixture.nativeElement.querySelector('[data-testid="empty-hint"]').textContent.trim(),
      ).toBe("Set a limit for each category you want to track, or copy last month's limits.");
    });

    it('should show the empty month message and keep Add budget available', () => {
      mockBudgetApi.getBudgetStatus.mockReturnValue(of([]));
      mockBudgetApi.getBudgets.mockImplementation(() => of([]));

      component.loadMonth();
      fixture.detectChanges();

      expect(fixture.nativeElement.textContent).toContain('No budgets for October');
      expect(fixture.nativeElement.querySelector('app-budget-list')).toBeNull();
      expect(fixture.nativeElement.querySelector('app-budget-overview')).toBeTruthy();
    });

    it('should show the empty month message above spending that has no limit, and keep it out of the totals', () => {
      mockBudgetApi.getBudgetStatus.mockReturnValue(of([status(travel, 0, 120)]));
      mockBudgetApi.getBudgets.mockImplementation(() => of([]));

      component.loadMonth();
      fixture.detectChanges();

      expect(fixture.nativeElement.textContent).toContain('No budgets for October');
      expect(fixture.nativeElement.querySelector('app-budget-list')).toBeTruthy();
      expect(component.totals()).toMatchObject({ budgeted: 0, spent: 0, left: 0, unbudgeted: 120 });
    });

    it('should show the error state with retry when nothing could be loaded', () => {
      mockBudgetApi.getBudgetStatus.mockReturnValue(throwError(() => new Error('down')));

      fixture = TestBed.createComponent(BudgetsComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
      fixture.detectChanges();
      mockBudgetApi.getBudgetStatus.mockReturnValue(of(statuses));
      fixture.nativeElement.querySelector('app-page-error-state button')?.click();
      fixture.detectChanges();

      expect(component.loadError()).toBe(false);
      expect(component.statuses()).toEqual(statuses);
    });

    it('should no longer offer the old Manage all view, summary cards or paginator', () => {
      const text: string = fixture.nativeElement.textContent;
      expect(text).not.toContain('Manage All');
      expect(text).not.toContain('Total Budgeted');
      expect(fixture.nativeElement.querySelector('p-paginator')).toBeNull();
      expect(fixture.nativeElement.querySelector('p-table')).toBeNull();
    });
  });

  describe('focus', () => {
    const aside = (): HTMLElement => fixture.nativeElement.querySelector('app-side-panel aside');
    const rowButton = (): HTMLButtonElement =>
      fixture.nativeElement.querySelector('[data-testid="open-budget"]');

    it('should not take focus on page load', async () => {
      await fixture.whenStable();

      expect(document.activeElement).not.toBe(aside());
    });

    it('should move focus into the panel when a row is opened and back to that row on return', async () => {
      const row = rowButton();
      row.focus();

      component.openCategory(component.rows()[0]);
      fixture.detectChanges();
      await fixture.whenStable();

      expect(document.activeElement).toBe(aside());

      component.closePanel();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(document.activeElement).toBe(row);
    });

    it('should focus the panel instead when the element that opened it is gone', async () => {
      rowButton().focus();
      component.openCategory(component.rows()[0]);
      fixture.detectChanges();
      await fixture.whenStable();

      component.statuses.set([status(dining, 200, 184)]);
      fixture.detectChanges();
      component.closePanel();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(document.activeElement).toBe(aside());
    });

    it('should leave focus on the month button when the month changes while already on the overview', async () => {
      const next = Array.from<HTMLButtonElement>(
        fixture.nativeElement.querySelectorAll('button'),
      ).find((b) => b.getAttribute('aria-label') === 'Next month')!;
      next.focus();

      component.nextMonth();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(document.activeElement).toBe(next);
    });

    it('should move focus into the panel when add opens', async () => {
      (document.activeElement as HTMLElement | null)?.blur();

      component.startAdd();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(document.activeElement).toBe(aside());
    });
  });

  describe('review fixes', () => {
    it('should ignore a slower response for an earlier month (out-of-order responses)', () => {
      const pending: Subject<BudgetStatus[]>[] = [];
      mockBudgetApi.getBudgetStatus.mockImplementation(() => {
        const request = new Subject<BudgetStatus[]>();
        pending.push(request);
        return request;
      });

      component.nextMonth();
      component.nextMonth();
      pending[1].next([status(travel, 100, 10)]);
      pending[1].complete();
      pending[0].next([status(dining, 5, 1)]);
      pending[0].complete();

      expect(component.selectedMonth()).toBe(12);
      expect(component.statuses().map((s) => s.category.id)).toEqual([4]);
      expect(component.loading()).toBe(false);
    });

    it('should not copy, save, add or remove while a month is still loading', () => {
      component.openCategory(component.rows()[0]);
      component.loading.set(true);

      component.runCopy('fill');
      component.saveLimit(500);
      component.addBudget({ categoryId: 4, amount: 10 });
      component.removeBudget();
      component.openCopyDialog();

      expect(mockBudgetApi.createBudget).not.toHaveBeenCalled();
      expect(mockBudgetApi.updateBudget).not.toHaveBeenCalled();
      expect(mockConfirmationService.confirm).not.toHaveBeenCalled();
      expect(component.copyDialogVisible()).toBe(false);
    });

    it('should not keep the old month under the new label when a reload fails', () => {
      expect(component.statuses().length).toBe(3);
      mockBudgetApi.getBudgetStatus.mockReturnValue(throwError(() => new Error('down')));

      component.nextMonth();
      fixture.detectChanges();

      expect(component.statuses()).toEqual([]);
      expect(component.budgets()).toEqual([]);
      expect(component.previousBudgets()).toEqual([]);
      expect(component.loadError()).toBe(true);
      expect(fixture.nativeElement.querySelector('app-page-error-state')).toBeTruthy();
    });

    it('should leave focus on the month button when the month changes from a category', async () => {
      const row = fixture.nativeElement.querySelector(
        '[data-testid="open-budget"]',
      ) as HTMLButtonElement;
      row.focus();
      component.openCategory(component.rows()[0]);
      fixture.detectChanges();
      await fixture.whenStable();
      const next = Array.from<HTMLButtonElement>(
        fixture.nativeElement.querySelectorAll('button'),
      ).find((b) => b.getAttribute('aria-label') === 'Next month')!;
      next.focus();

      component.nextMonth();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(component.panelMode()).toBe('overview');
      expect(document.activeElement).toBe(next);
    });

    it("should show the server's reason when removing is refused", () => {
      component.openCategory(component.rows()[0]);
      mockBudgetApi.deleteBudget.mockReturnValue(
        throwError(() => ({ error: { detail: 'Budget is locked' } })),
      );

      component.removeBudget();
      confirmAccept();

      expect(mockToast.error).toHaveBeenCalledWith('Budget is locked');
      expect(component.panelMode()).toBe('category');
    });

    it('should finish every save after the page closes and say how it went', () => {
      const open = (): void => component.openCategory(component.rows()[0]);
      const saves: [
        string,
        { mockReturnValue(value: never): unknown },
        () => void,
        string,
        string,
      ][] = [
        [
          'edit',
          mockBudgetApi.updateBudget,
          () => {
            open();
            component.saveLimit(500);
          },
          'Budget updated',
          'Refused',
        ],
        [
          'add',
          mockBudgetApi.createBudget,
          () => component.addBudget({ categoryId: 4, amount: 5 }),
          'Budget added',
          'Refused',
        ],
        [
          'remove',
          mockBudgetApi.deleteBudget,
          () => {
            open();
            component.removeBudget();
            mockConfirmationService.confirm.mock.calls.at(-1)![0].accept!();
          },
          'Budget removed',
          'Refused',
        ],
        [
          'copy',
          mockBudgetApi.createBudget,
          () => component.runCopy('fill'),
          'Added 1 limit',
          'No limits copied, 1 failed',
        ],
      ];
      for (const [name, request, start, done, refused] of saves) {
        for (const fails of [false, true]) {
          fixture = TestBed.createComponent(BudgetsComponent);
          component = fixture.componentInstance;
          fixture.detectChanges();
          const pending = new Subject<unknown>();
          request.mockReturnValue(pending as never);
          start();
          mockToast.success.mockClear();
          mockToast.error.mockClear();
          mockBudgetApi.getBudgetStatus.mockClear();

          fixture.destroy();
          if (fails) pending.error({ status: 400, error: { detail: 'Refused' } });
          else pending.next(1);
          pending.complete();

          expect(mockToast.success.mock.calls, name).toEqual(fails ? [] : [[done]]);
          expect(mockToast.error.mock.calls, name).toEqual(fails ? [[refused]] : []);
          expect(mockBudgetApi.getBudgetStatus, name).not.toHaveBeenCalled();
        }
      }
    });

    it('should block a second remove while the first is in flight', () => {
      component.openCategory(component.rows()[0]);
      mockBudgetApi.deleteBudget.mockReturnValue(new Subject<void>());

      component.removeBudget();
      confirmAccept(0);
      component.removeBudget();

      expect(mockConfirmationService.confirm).toHaveBeenCalledTimes(1);
      expect(mockBudgetApi.deleteBudget).toHaveBeenCalledTimes(1);
      expect(component.saving()).toBe(true);
    });
  });

  describe('PF-960: R-14 leftovers', () => {
    const text = (): string => fixture.nativeElement.textContent.replace(/\s+/g, ' ');

    it('should swap the old month for skeleton rows while another month loads', () => {
      mockBudgetApi.getBudgetStatus.mockReturnValue(new Subject<BudgetStatus[]>());

      component.nextMonth();
      fixture.detectChanges();

      expect(component.rows()).toEqual([]);
      expect(component.canCopy()).toBe(false);
      expect(text()).not.toContain('No budgets for');
      expect(fixture.nativeElement.querySelector('[data-testid="list-skeleton"]')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="open-budget"]')).toBeNull();
    });

    it('should show the page error and no toast when a month fails to load', () => {
      mockBudgetApi.getBudgetStatus.mockReturnValue(throwError(() => new Error('down')));

      component.nextMonth();
      fixture.detectChanges();

      expect(component.loadError()).toBe(true);
      expect(mockToast.error).not.toHaveBeenCalled();
      expect(fixture.nativeElement.querySelector('app-page-error-state')).toBeTruthy();
    });

    it('should hold the category warning during an outage and reload categories on Retry', () => {
      mockBudgetApi.getBudgetStatus.mockReturnValue(throwError(() => new Error('down')));
      mockCategoryApi.getCategories.mockReturnValue(throwError(() => new Error('down')));
      const outage = TestBed.createComponent(BudgetsComponent);
      outage.detectChanges();

      expect(mockToast.error).not.toHaveBeenCalled();
      expect(mockCategoryApi.getCategories).toHaveBeenLastCalledWith(SKIP_TOAST_OPTIONS);

      mockBudgetApi.getBudgetStatus.mockReturnValue(of(statuses));
      mockCategoryApi.getCategories.mockReturnValue(of(allCategories));
      mockCategoryApi.getCategories.mockClear();
      outage.componentInstance.retryLoad();

      expect(mockCategoryApi.getCategories).toHaveBeenCalledTimes(1);
      expect(mockToast.error).not.toHaveBeenCalled();
    });

    it('should warn when only the categories fail', () => {
      mockCategoryApi.getCategories.mockReturnValue(throwError(() => new Error('down')));
      TestBed.createComponent(BudgetsComponent).detectChanges();

      expect(mockToast.error).toHaveBeenCalledExactlyOnceWith(
        'Failed to load categories',
        undefined,
        expect.objectContaining({ label: 'Retry' }),
      );
    });

    it('should not open the Add panel from the error state, and disable the button', () => {
      mockBudgetApi.getBudgetStatus.mockReturnValue(throwError(() => new Error('down')));
      component.nextMonth();
      fixture.detectChanges();

      component.startAdd();
      fixture.detectChanges();

      expect(component.panelMode()).toBe('overview');
      const add = Array.from<HTMLButtonElement>(
        fixture.nativeElement.querySelectorAll('button'),
      ).find((b) => b.textContent?.includes('Add budget'))!;
      expect(add.disabled).toBe(true);
    });

    it('should put focus on Retry when a month fails to load', async () => {
      document.body.appendChild(fixture.nativeElement);
      mockBudgetApi.getBudgetStatus.mockReturnValue(throwError(() => new Error('down')));

      component.nextMonth();
      fixture.detectChanges();
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve));

      const retry = fixture.nativeElement.querySelector('app-page-error-state button');
      expect(document.activeElement).toBe(retry);
      fixture.nativeElement.remove();
    });

    it('should name the month with its year in the category panel', () => {
      component.openCategory(component.rows()[0]);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('app-budget-category-view').textContent).toContain(
        'October 2026',
      );
    });

    it('should name the month in the month button so voice control can say it', () => {
      const button = fixture.nativeElement.querySelector('[aria-haspopup="dialog"]');

      expect(button.getAttribute('aria-label')).toContain('October 2026');
    });

    it('should jump to a month picked from the month label', () => {
      mockBudgetApi.getBudgetStatus.mockClear();

      component.onPickMonth(new Date(2025, 2, 1));

      expect(component.selectedMonth()).toBe(3);
      expect(component.selectedYear()).toBe(2025);
      expect(mockBudgetApi.getBudgetStatus).toHaveBeenCalledWith(3, 2025);
    });

    it('should not step before January 2000 or far past the current year', () => {
      component.selectedMonth.set(1);
      component.selectedYear.set(2000);
      fixture.detectChanges();
      expect(component.canGoPrevious()).toBe(false);
      component.previousMonth();
      expect(component.selectedYear()).toBe(2000);

      const last = new Date().getFullYear() + 5;
      component.selectedMonth.set(12);
      component.selectedYear.set(last);
      fixture.detectChanges();
      expect(component.canGoNext()).toBe(false);
      component.nextMonth();
      expect(component.selectedYear()).toBe(last);
    });

    it('should say that refunds are not netted from spent', () => {
      expect(text()).toContain('Refunds are not netted from spent');
    });

    it('should give the month chevrons and rows the shared focus ring', () => {
      const prev = fixture.nativeElement.querySelector('[aria-label="Previous month"]');
      const row = fixture.nativeElement.querySelector('[data-testid="open-budget"]');

      for (const target of [prev, row] as HTMLElement[]) {
        target.focus();
        const style = getComputedStyle(target);
        expect(document.activeElement).toBe(target);
        expect(parseFloat(style.outlineWidth)).toBeGreaterThanOrEqual(2);
        expect(style.outlineStyle).not.toBe('none');
      }
    });

    it('should stack the amounts under the name on a phone', () => {
      const row = fixture.nativeElement.querySelector('[data-testid="open-budget"]');

      expect(getComputedStyle(row).flexWrap).toBe('wrap');
    });
  });

  it('should keep the data and offer a retry when a refresh of the same view fails (PF-1068)', () => {
    mockBudgetApi.getBudgetStatus.mockClear();
    mockBudgetApi.getBudgetStatus.mockReturnValueOnce(throwError(() => new Error('down')));
    component.loadMonth();
    fixture.detectChanges();

    expect(component.statuses()).toEqual(statuses);
    expect(fixture.nativeElement.querySelector('app-page-error-state')).toBeNull();
    expect(mockToast.error).toHaveBeenCalledExactlyOnceWith(
      "Couldn't refresh",
      'Showing what was loaded before.',
      expect.objectContaining({ label: 'Retry' }),
    );

    mockToast.error.mock.calls[0][2]!.run();
    fixture.detectChanges();

    expect(mockBudgetApi.getBudgetStatus).toHaveBeenCalledTimes(2);
  });

  describe('a slow save that finishes after another panel was opened (PF-1185)', () => {
    it.each(['change', 'add', 'remove'] as const)(
      'should leave the other panel and its edits alone after %s',
      (action) => {
        const response = new Subject<never>();
        mockBudgetApi.updateBudget.mockReturnValue(response);
        mockBudgetApi.createBudget.mockReturnValue(response);
        mockBudgetApi.deleteBudget.mockReturnValue(response);
        const [first, second] = component.rows().filter((r) => r.budgetId !== null);
        if (action === 'add') {
          component.startAdd();
          component.addBudget({ categoryId: 4, amount: 50 });
        } else {
          component.openCategory(first);
          if (action === 'change') component.saveLimit(10);
          else {
            component.removeBudget();
            confirmAccept();
          }
        }
        component.openCategory(second);
        fixture.detectChanges();
        const form = fixture.debugElement.query(By.directive(BudgetCategoryViewComponent))
          .componentInstance.form;
        form.markAsDirty();
        mockBudgetApi.getBudgetStatus.mockClear();

        response.next(1 as never);
        response.complete();

        expect(component.panelMode()).toBe('category');
        expect(component.selectedCategoryId()).toBe(second.status.category.id);
        expect(form.dirty).toBe(true);
        expect(mockToast.success).toHaveBeenCalledTimes(1);
        expect(mockBudgetApi.getBudgetStatus).toHaveBeenCalledTimes(1);
      },
    );
  });
});
