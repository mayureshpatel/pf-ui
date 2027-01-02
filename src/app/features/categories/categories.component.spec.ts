import { vi, Mock, Mocked } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { Router } from '@angular/router';
import { NEVER, of, Subject, throwError } from 'rxjs';
import { Confirmation, ConfirmationService } from 'primeng/api';

import { CategoriesComponent } from './categories.component';
import { CategoryApiService } from './services/category-api.service';
import { CategoryBulkFormComponent } from './components/category-bulk-form/category-bulk-form.component';
import { CategoryStarterFormComponent } from './components/category-starter-form/category-starter-form.component';
import { CategoryEditFormComponent } from './components/category-edit-form/category-edit-form.component';
import { NO_FILTER } from './utils/category-helpers';
import { TransactionApiService } from '@features/transactions/services/transaction-api.service';
import { ToastService } from '@core/services/toast.service';
import { Category, CategoryType } from '@models/category.model';
import { CategoryBatchRequest } from '@models/category.model';

const cat = (
  id: number,
  name: string,
  parent: Category | null = null,
  type: CategoryType = CategoryType.EXPENSE,
): Category =>
  ({ id, userId: 1, name, type, parent, icon: 'pi-tag', color: '#3B82F6' }) as Category;

const food = cat(1, 'Food');
const groceries = cat(2, 'Groceries', food);
const dining = cat(3, 'Dining out', food);
const coffee = cat(4, 'Coffee', food);
const housing = cat(5, 'Housing');
const travel = cat(6, 'Travel');
const income = cat(7, 'Income', null, CategoryType.INCOME);
const paycheck = cat(8, 'Paycheck', income, CategoryType.INCOME);
const flat = [food, groceries, dining, coffee, housing, travel, income, paycheck];
const counts = [
  { ...groceries, transactionCount: 301 },
  { ...dining, transactionCount: 98 },
  { ...housing, transactionCount: 12 },
  { ...paycheck, transactionCount: 24 },
];

describe('CategoriesComponent', () => {
  let component: CategoriesComponent;
  let fixture: ComponentFixture<CategoriesComponent>;
  let mockCategoryApi: Mocked<
    Pick<
      CategoryApiService,
      | 'getCategories'
      | 'createCategory'
      | 'updateCategory'
      | 'deleteCategory'
      | 'createCategoriesBatch'
    >
  >;
  let mockTransactionApi: Mocked<Pick<TransactionApiService, 'getCountsByCategory'>>;
  let mockToast: Mocked<Pick<ToastService, 'success' | 'error'>>;
  let mockConfirmationService: { confirm: Mock<(confirmation: Confirmation) => void> };
  let mockRouter: Mocked<Pick<Router, 'navigate'>>;

  const confirmAccept = (index = 0): void =>
    mockConfirmationService.confirm.mock.calls[index][0].accept!();
  const openByName = (name: string): void =>
    component.openCategory(component.categories().find((c) => c.name === name)!);
  const dirtyForm = (): void => {
    fixture.detectChanges();
    const form = fixture.debugElement.query(By.directive(CategoryEditFormComponent))
      .componentInstance as CategoryEditFormComponent;
    form.form.markAsDirty();
  };
  const loadWith = (categories: Category[], withCounts: Category[] = counts): void => {
    mockCategoryApi.getCategories.mockReturnValue(of(categories));
    mockTransactionApi.getCountsByCategory.mockReturnValue(of(withCounts));
    component.loadData();
    fixture.detectChanges();
  };

  beforeEach(async () => {
    mockCategoryApi = {
      getCategories: vi.fn().mockReturnValue(of(flat)),
      createCategory: vi.fn().mockReturnValue(of(99)),
      updateCategory: vi.fn().mockReturnValue(of(1)),
      deleteCategory: vi.fn().mockReturnValue(of(undefined)),
      createCategoriesBatch: vi
        .fn()
        .mockReturnValue(
          of({ createdCount: 3, createdParents: 1, createdSubcategories: 2, skipped: [] }),
        ),
    };
    mockTransactionApi = { getCountsByCategory: vi.fn().mockReturnValue(of(counts)) };
    mockToast = { success: vi.fn(), error: vi.fn() };
    mockConfirmationService = { confirm: vi.fn() };
    mockRouter = { navigate: vi.fn() };

    await TestBed.configureTestingModule({
      imports: [CategoriesComponent, NoopAnimationsModule],
      providers: [
        { provide: CategoryApiService, useValue: mockCategoryApi },
        { provide: TransactionApiService, useValue: mockTransactionApi },
        { provide: ToastService, useValue: mockToast },
        {
          provide: ConfirmationService,
          useValue: { ...mockConfirmationService, requireConfirmation$: NEVER },
        },
        { provide: Router, useValue: mockRouter },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CategoriesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  describe('loading', () => {
    it('should load categories and counts together and give each category its own count', () => {
      expect(component.categories().length).toBe(8);
      expect(component.categories().find((c) => c.name === 'Groceries')?.transactionCount).toBe(
        301,
      );
      expect(component.categories().find((c) => c.name === 'Travel')?.transactionCount).toBe(0);
      expect(component.loadedOnce()).toBe(true);
    });

    it('should flag the error and show the error page when the first load fails', () => {
      mockCategoryApi.getCategories.mockReturnValue(throwError(() => new Error('down')));

      fixture = TestBed.createComponent(CategoriesComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
      fixture.detectChanges();

      expect(mockToast.error).not.toHaveBeenCalled();
      expect(component.categories()).toEqual([]);
      expect(component.loadError()).toBe(true);
      expect(fixture.nativeElement.querySelectorAll('[role="alert"]').length).toBe(1);
    });

    it('should turn Add category and Add several off while the list failed to load', () => {
      mockCategoryApi.getCategories.mockReturnValue(throwError(() => new Error('down')));

      fixture = TestBed.createComponent(CategoriesComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
      fixture.detectChanges();

      const buttons: HTMLButtonElement[] = [
        ...fixture.nativeElement.querySelectorAll('app-screen-toolbar button'),
      ].filter((b: HTMLButtonElement) => /Add category|Add several/.test(b.textContent ?? ''));
      expect(buttons.length).toBe(2);
      expect(buttons.every((b: HTMLButtonElement) => b.disabled)).toBe(true);
    });

    it('should drop a slower response from an earlier load', () => {
      const pending: Subject<Category[]>[] = [];
      mockCategoryApi.getCategories.mockImplementation(() => {
        const request = new Subject<Category[]>();
        pending.push(request);
        return request;
      });

      component.loadData();
      component.loadData();
      pending[1].next([travel]);
      pending[1].complete();
      pending[0].next([food]);
      pending[0].complete();

      expect(component.categories().map((c) => c.name)).toEqual(['Travel']);
      expect(component.loading()).toBe(false);
    });
  });

  describe('leaving during a save', () => {
    const confirmLast = (): void => mockConfirmationService.confirm.mock.calls.at(-1)![0].accept!();
    const batch = { createdCount: 3, createdParents: 1, createdSubcategories: 2, skipped: [] };

    it('should finish every save after the page closes and say how it went', () => {
      const saves: [
        string,
        { mockReturnValue(value: never): unknown },
        () => void,
        unknown,
        string,
        string,
      ][] = [
        [
          'add',
          mockCategoryApi.createCategory,
          () => component.saveCategory({ name: 'Pets', type: CategoryType.EXPENSE } as never),
          99,
          'Category added',
          'Refused',
        ],
        [
          'edit',
          mockCategoryApi.updateCategory,
          () =>
            component.saveCategory({ id: 6, name: 'Trips', type: CategoryType.EXPENSE } as never),
          1,
          'Category updated',
          'Refused',
        ],
        [
          'add several',
          mockCategoryApi.createCategoriesBatch,
          () => component.saveBulk({} as never),
          batch,
          'Created 3 categories (1 parent, 2 subcategories)',
          'Refused',
        ],
        [
          'delete',
          mockCategoryApi.deleteCategory,
          () => {
            openByName('Travel');
            component.deleteCategory();
            confirmLast();
          },
          undefined,
          'Category deleted',
          'Refused',
        ],
        [
          'delete several',
          mockCategoryApi.deleteCategory,
          () => {
            component.tickedIds.set(new Set([2, 4]));
            component.deleteSelected();
            confirmLast();
          },
          undefined,
          'Deleted 2 categories',
          'Deleted 0, 2 failed: Refused',
        ],
      ];
      for (const [name, request, start, result, done, refused] of saves) {
        for (const fails of [false, true]) {
          fixture = TestBed.createComponent(CategoriesComponent);
          component = fixture.componentInstance;
          fixture.detectChanges();
          const pending = new Subject<unknown>();
          request.mockReturnValue(pending as never);
          start();
          mockToast.success.mockClear();
          mockToast.error.mockClear();
          mockCategoryApi.getCategories.mockClear();

          fixture.destroy();
          if (fails) pending.error({ status: 400, error: { detail: 'Refused' } });
          else pending.next(result);
          pending.complete();

          expect(mockToast.success.mock.calls, name).toEqual(fails ? [] : [[done]]);
          expect(mockToast.error.mock.calls, name).toEqual(fails ? [[refused]] : []);
          expect(mockCategoryApi.getCategories, name).not.toHaveBeenCalled();
        }
      }
    });

    it('should still delete a parent after its subcategory when the page closes in between', () => {
      const child = new Subject<void>();
      mockCategoryApi.deleteCategory.mockImplementation((id) => (id === 4 ? child : of(undefined)));
      component.tickedIds.set(new Set([4, 1]));
      component.deleteSelected();
      confirmLast();

      fixture.destroy();
      child.next();
      child.complete();

      expect(mockCategoryApi.deleteCategory.mock.calls.map(([id]) => id)).toEqual([4, 1]);
      expect(mockToast.success).toHaveBeenCalledExactlyOnceWith('Deleted 2 categories');
    });
  });

  describe('modes and navigation', () => {
    it('should start in overview with the stats and nothing selected', () => {
      expect(component.panelMode()).toBe('overview');
      expect(component.panelTitle()).toBe('Overview');
      expect(component.selectedCategoryId()).toBeNull();
      expect(component.stats()).toEqual({ categories: 8, groups: 4, transactions: 435, unused: 2 });
    });

    it('should open a category with its name as the title, and Back or Close return to overview', () => {
      openByName('Groceries');

      expect(component.panelMode()).toBe('category');
      expect(component.panelTitle()).toBe('Groceries');

      component.back();

      expect(component.panelMode()).toBe('overview');
      expect(component.selectedCategoryId()).toBeNull();

      openByName('Groceries');
      component.onPanelClose();

      expect(component.panelMode()).toBe('overview');
    });

    it('should do nothing on Close or Escape in overview', () => {
      component.onPanelClose();

      expect(component.panelMode()).toBe('overview');
    });

    it('should open add from the header with no parent, and from a parent with that parent', () => {
      component.startAdd();

      expect(component.panelMode()).toBe('add');
      expect(component.panelTitle()).toBe('New category');
      expect(component.addParentId()).toBeNull();

      openByName('Food');
      component.startAdd(1);

      expect(component.addParentId()).toBe(1);
      expect(component.selectedCategoryId()).toBe(1);

      component.back();

      expect(component.panelMode()).toBe('category');
    });
  });

  describe('save, add and delete', () => {
    it('should update by id, toast, reload and stay on the category', () => {
      openByName('Travel');
      mockCategoryApi.getCategories.mockClear();

      component.saveCategory({ id: 6, name: 'Trips', type: 'EXPENSE' });

      expect(mockCategoryApi.updateCategory).toHaveBeenCalledWith(6, {
        id: 6,
        name: 'Trips',
        type: 'EXPENSE',
      });
      expect(mockToast.success).toHaveBeenCalledWith('Category updated');
      expect(mockCategoryApi.getCategories).toHaveBeenCalledTimes(1);
      expect(component.panelMode()).toBe('category');
    });

    it('should create, toast, open the new category, expand its parent and reload', () => {
      component.startAdd(1);
      mockCategoryApi.getCategories.mockReturnValue(of([...flat, cat(99, 'Snacks', food)]));

      component.saveCategory({ name: 'Snacks', type: 'EXPENSE', parentId: 1 });

      expect(mockCategoryApi.createCategory).toHaveBeenCalledWith({
        name: 'Snacks',
        type: 'EXPENSE',
        parentId: 1,
      });
      expect(mockToast.success).toHaveBeenCalledWith('Category added');
      expect(component.panelMode()).toBe('category');
      expect(component.selectedCategoryId()).toBe(99);
      expect(component.expandedIds().has(1)).toBe(true);
    });

    it('should toast the API message, or a fallback, and keep the form when saving fails', () => {
      openByName('Travel');
      mockCategoryApi.updateCategory.mockReturnValue(
        throwError(() => ({ error: { detail: 'Name taken' } })),
      );

      component.saveCategory({ id: 6, name: 'x', type: 'EXPENSE' });

      expect(mockToast.error).toHaveBeenCalledWith('Name taken');
      expect(component.panelMode()).toBe('category');

      mockCategoryApi.updateCategory.mockReturnValue(throwError(() => ({})));

      component.saveCategory({ id: 6, name: 'x', type: 'EXPENSE' });

      expect(mockToast.error).toHaveBeenCalledWith('Failed to save category');
    });

    it('should explain why a category cannot be deleted', () => {
      openByName('Groceries');
      expect(component.deleteBlockedReason()).toBe('It has 301 transactions.');
      openByName('Food');
      expect(component.deleteBlockedReason()).toBe('Move or delete its subcategories first.');
      openByName('Travel');
      expect(component.deleteBlockedReason()).toBeNull();
    });

    it('should confirm by name, delete, toast, return to overview and reload', () => {
      openByName('Travel');
      mockCategoryApi.getCategories.mockClear();

      component.deleteCategory();

      expect(mockConfirmationService.confirm.mock.calls[0][0].message).toContain('Travel');
      expect(mockCategoryApi.deleteCategory).not.toHaveBeenCalled();

      confirmAccept();

      expect(mockCategoryApi.deleteCategory).toHaveBeenCalledWith(6);
      expect(mockToast.success).toHaveBeenCalledWith('Category deleted');
      expect(component.panelMode()).toBe('overview');
      expect(mockCategoryApi.getCategories).toHaveBeenCalledTimes(1);
    });

    it('should never delete a blocked category', () => {
      openByName('Groceries');

      component.deleteCategory();

      expect(mockConfirmationService.confirm).not.toHaveBeenCalled();
    });

    it("should toast the server's refusal and keep the category", () => {
      openByName('Travel');
      mockCategoryApi.deleteCategory.mockReturnValue(
        throwError(() => ({ error: { detail: "Category 'Travel' is used by a rule" } })),
      );

      component.deleteCategory();
      confirmAccept();

      expect(mockToast.error).toHaveBeenCalledWith("Category 'Travel' is used by a rule");
      expect(component.panelMode()).toBe('category');
    });

    it('should return to overview with a toast when the shown category is gone after a reload', () => {
      openByName('Travel');

      loadWith(flat.filter((c) => c.id !== 6));

      expect(component.panelMode()).toBe('overview');
      expect(mockToast.error).toHaveBeenCalledWith('That category no longer exists.');
    });

    it('should leave the add form open across a reload', () => {
      component.startAdd();

      loadWith(flat);

      expect(component.panelMode()).toBe('add');
    });

    it('should refuse to delete the category it is given when that one has transactions, whatever is open', () => {
      openByName('Travel');
      const groceriesRow = component.categories().find((c) => c.name === 'Groceries')!;

      component.deleteCategory(groceriesRow);

      expect(mockConfirmationService.confirm).not.toHaveBeenCalled();
    });

    it('should not run a confirmed single delete that is accepted while a reload is loading', () => {
      openByName('Travel');
      component.deleteCategory();
      component.loading.set(true);

      confirmAccept();

      expect(mockCategoryApi.deleteCategory).not.toHaveBeenCalled();
      expect(component.saving()).toBe(false);
    });

    it('should return to the overview from Back when the parent being added under was deleted elsewhere', () => {
      openByName('Food');
      component.startAdd(1);
      expect(component.panelMode()).toBe('add');

      loadWith([housing, travel], []);
      component.back();
      fixture.detectChanges();

      expect(component.panelMode()).toBe('overview');
      expect(fixture.nativeElement.querySelector('app-side-panel p-skeleton')).toBeNull();
    });

    it('should ignore save, add and delete while loading or saving', () => {
      openByName('Travel');
      component.loading.set(true);

      component.saveCategory({ id: 6, name: 'x', type: 'EXPENSE' });
      component.deleteCategory();

      expect(mockCategoryApi.updateCategory).not.toHaveBeenCalled();
      expect(mockConfirmationService.confirm).not.toHaveBeenCalled();

      component.loading.set(false);
      mockCategoryApi.updateCategory.mockReturnValue(new Subject<number>());

      component.saveCategory({ id: 6, name: 'x', type: 'EXPENSE' });
      component.saveCategory({ id: 6, name: 'y', type: 'EXPENSE' });

      expect(mockCategoryApi.updateCategory).toHaveBeenCalledTimes(1);
      expect(component.saving()).toBe(true);
    });
  });

  describe('filters', () => {
    it('should narrow the visible tree by type, Unused and search, and clear them', () => {
      component.setFilter({ ...NO_FILTER, search: 'coff' });

      expect(component.visibleNodes().map((n) => [n.parent.name, n.children.length])).toEqual([
        ['Food', 1],
      ]);

      component.setFilter({ ...NO_FILTER, type: CategoryType.INCOME });

      expect(component.visibleNodes().map((n) => n.parent.name)).toEqual(['Income']);

      component.clearFilters();

      expect(component.visibleNodes().length).toBe(4);
      expect(component.filtering()).toBe(false);
    });

    it('should show matching children expanded while filtering, and use its own state otherwise', () => {
      component.setFilter({ ...NO_FILTER, search: 'coff' });

      expect(component.expandedForTree().has(1)).toBe(true);

      component.clearFilters();

      expect(component.expandedForTree().has(1)).toBe(false);
      component.toggleExpand(1);
      expect(component.expandedForTree().has(1)).toBe(true);
      component.collapseAll();
      expect(component.expandedForTree().size).toBe(0);
      component.expandAll();
      expect(component.expandedForTree().has(1)).toBe(true);
      expect(component.expandedForTree().has(7)).toBe(true);
    });

    it('should turn on checkboxes with the Unused pill, open selection on a tick and return when the last is unticked', () => {
      component.setFilter({ ...NO_FILTER, unusedOnly: true });

      expect(component.showChecks()).toBe(true);
      expect([...component.tickableIds()].sort()).toEqual([4, 6]);

      component.toggleTick(6);

      expect(component.panelMode()).toBe('selection');
      expect(component.panelTitle()).toBe('1 selected');

      component.toggleTick(6);

      expect(component.panelMode()).toBe('overview');
    });

    it('should clear the ticks when Unused is turned off, and drop ticks that are no longer visible', () => {
      component.setFilter({ ...NO_FILTER, unusedOnly: true });
      component.toggleTick(6);
      component.toggleTick(4);

      component.setFilter({ ...NO_FILTER, unusedOnly: true, search: 'coff' });

      expect([...component.tickedIds()]).toEqual([4]);

      component.setFilter({ ...NO_FILTER, search: 'coff' });

      expect(component.tickedIds().size).toBe(0);
      expect(component.panelMode()).toBe('overview');
    });

    it('should only allow a parent to be ticked once all its subcategories are', () => {
      loadWith([food, coffee, travel], []);
      component.setFilter({ ...NO_FILTER, unusedOnly: true });

      expect(component.tickableIds().has(1)).toBe(false);

      component.toggleTick(4);

      expect(component.tickableIds().has(1)).toBe(true);

      component.toggleTick(1);
      component.toggleTick(4);

      expect(component.tickedIds().size).toBe(0);
    });
  });

  describe('bulk add', () => {
    const request = {
      groups: [
        { name: 'Fun', type: 'EXPENSE', color: '#3B82F6', subcategories: ['Games', 'Film'] },
      ],
    };
    const bulkForm = (): CategoryBulkFormComponent =>
      fixture.debugElement.query(By.directive(CategoryBulkFormComponent)).componentInstance;

    it('should open the panel in bulk mode from the Add several button and close it again', () => {
      fixture.nativeElement.querySelector('[data-testid="add-several"] button').click();
      fixture.detectChanges();

      expect(component.panelMode()).toBe('bulk');
      expect(component.panelTitle()).toBe('Add several categories');
      expect(fixture.nativeElement.querySelector('app-category-bulk-form')).toBeTruthy();

      component.onPanelClose();
      fixture.detectChanges();

      expect(component.panelMode()).toBe('overview');
      expect(fixture.nativeElement.querySelector('app-category-bulk-form')).toBeNull();
    });

    it('should create, toast the counts, reload and close when nothing was skipped', () => {
      component.startBulkAdd();
      fixture.detectChanges();
      mockCategoryApi.getCategories.mockClear();

      component.saveBulk(request);

      expect(mockCategoryApi.createCategoriesBatch).toHaveBeenCalledWith(request);
      expect(mockToast.success).toHaveBeenCalledWith(
        'Created 3 categories (1 parent, 2 subcategories)',
      );
      expect(mockCategoryApi.getCategories).toHaveBeenCalledTimes(1);
      expect(component.panelMode()).toBe('overview');
    });

    it('should switch to the result view when names were skipped, and close on Done', () => {
      const skipped = [{ name: 'Games', parentName: 'Fun', reason: 'Already exists' }];
      mockCategoryApi.createCategoriesBatch.mockReturnValue(
        of({ createdCount: 1, createdParents: 0, createdSubcategories: 1, skipped }),
      );
      component.startBulkAdd();
      fixture.detectChanges();

      component.saveBulk(request);
      fixture.detectChanges();

      expect(mockToast.success).toHaveBeenCalledWith(
        'Created 1 category (0 parents, 1 subcategory)',
      );
      expect(component.panelMode()).toBe('bulk');
      expect(
        fixture.nativeElement.querySelector('[data-testid="skipped-list"]').textContent,
      ).toContain('Already exists');

      bulkForm().done.emit();
      fixture.detectChanges();

      expect(mockConfirmationService.confirm).not.toHaveBeenCalled();
      expect(component.panelMode()).toBe('overview');
    });

    it('should keep the panel and input and report the error when the request fails', () => {
      mockCategoryApi.createCategoriesBatch.mockReturnValue(
        throwError(() => ({ error: { detail: 'Too many names.' } })),
      );
      component.startBulkAdd();
      fixture.detectChanges();

      component.saveBulk(request);
      fixture.detectChanges();

      expect(mockToast.error).toHaveBeenCalledWith('Too many names.');
      expect(component.panelMode()).toBe('bulk');
      expect(component.bulkResult()).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="bulk-error"]')).toBeTruthy();
      expect(component.saving()).toBe(false);
    });

    it('should ask before discarding typed input, and not when untouched', () => {
      component.startBulkAdd();
      fixture.detectChanges();

      component.onPanelClose();

      expect(mockConfirmationService.confirm).not.toHaveBeenCalled();

      component.startBulkAdd();
      fixture.detectChanges();
      bulkForm().form.markAsDirty();

      component.onPanelClose();

      expect(mockConfirmationService.confirm).toHaveBeenCalledTimes(1);
      expect(component.panelMode()).toBe('bulk');
      confirmAccept();
      expect(component.panelMode()).toBe('overview');
    });

    it('should stay in bulk mode on an empty page instead of jumping to the add form', () => {
      loadWith([]);

      component.startBulkAdd();
      fixture.detectChanges();

      expect(component.panelMode()).toBe('bulk');
    });
  });

  describe('starter set', () => {
    const starterButton = (): HTMLElement | null =>
      fixture.nativeElement.querySelector('[data-testid="add-starter-empty"] button');
    const starterForm = (): CategoryStarterFormComponent =>
      fixture.debugElement.query(By.directive(CategoryStarterFormComponent)).componentInstance;

    it('should offer the starter set only when there are no categories', () => {
      expect(starterButton()).toBeNull();

      loadWith([], []);

      expect(starterButton()).toBeTruthy();

      mockCategoryApi.getCategories.mockReturnValue(of([cat(99, 'First')]));
      component.loadData();
      fixture.detectChanges();

      expect(starterButton()).toBeNull();
    });

    it('should not offer it while loading failed', () => {
      mockCategoryApi.getCategories.mockReturnValue(throwError(() => new Error('down')));
      component.loadData();
      fixture.detectChanges();

      expect(starterButton()).toBeNull();
    });

    it('should open the checklist on an empty page, and Close returns to the add form', () => {
      loadWith([], []);

      starterButton()!.click();
      fixture.detectChanges();

      expect(component.panelMode()).toBe('starter');
      expect(component.panelTitle()).toBe('Add a starter set');
      expect(fixture.nativeElement.querySelector('app-category-starter-form')).toBeTruthy();

      component.onPanelClose();
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('app-category-starter-form')).toBeNull();
      expect(component.panelMode()).toBe('add');
    });

    it('should offer it as an outlined button in the empty state of an empty page', () => {
      loadWith([], []);

      const button: HTMLElement = fixture.nativeElement.querySelector(
        '[data-testid="add-starter-empty"] button',
      );
      button.click();
      fixture.detectChanges();

      expect(button.className).toContain('p-button-outlined');
      expect(component.panelMode()).toBe('starter');
    });

    it('should create only the ticked items, toast, reload and close', () => {
      loadWith([], []);
      component.startStarter();
      fixture.detectChanges();
      fixture.nativeElement.querySelector('[data-testid="starter-select-none"]').click();
      fixture.nativeElement.querySelector('[data-testid="starter-child-1-0"]').click();
      fixture.detectChanges();
      mockCategoryApi.getCategories.mockClear();
      mockCategoryApi.getCategories.mockReturnValue(of([cat(50, 'Housing')]));

      component.onPanelSave();

      const request = mockCategoryApi.createCategoriesBatch.mock.calls[0][0];
      expect(request.groups.length).toBe(1);
      expect(request.groups[0].name).toBe('Housing');
      expect(request.groups[0].subcategories).toEqual(['Rent or mortgage']);
      expect(mockToast.success).toHaveBeenCalledWith(
        'Created 3 categories (1 parent, 2 subcategories)',
      );
      expect(mockCategoryApi.getCategories).toHaveBeenCalledTimes(1);
      expect(component.panelMode()).toBe('overview');
    });

    it('should keep the checklist and show the error when the request fails', () => {
      mockCategoryApi.createCategoriesBatch.mockReturnValue(
        throwError(() => ({ error: { detail: 'Too many names.' } })),
      );
      loadWith([], []);
      component.startStarter();
      fixture.detectChanges();
      fixture.nativeElement.querySelector('[data-testid="starter-parent-0"]').click();
      fixture.detectChanges();

      component.onPanelSave();
      fixture.detectChanges();

      expect(mockToast.error).toHaveBeenCalledWith('Too many names.');
      expect(component.panelMode()).toBe('starter');
      expect(fixture.nativeElement.querySelector('[data-testid="starter-error"]')).toBeTruthy();
      expect(starterForm().canSubmit()).toBe(true);
      expect(
        (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(
          '[data-testid="starter-parent-0"]',
        )!.checked,
      ).toBe(false);
    });

    it('should show the skipped result view when the server skipped a name', () => {
      mockCategoryApi.createCategoriesBatch.mockReturnValue(
        of({
          createdCount: 68,
          createdParents: 13,
          createdSubcategories: 55,
          skipped: [{ name: 'Income', reason: 'Already exists' }],
        }),
      );
      loadWith([], []);
      component.startStarter();
      fixture.detectChanges();

      component.onPanelSave();
      fixture.detectChanges();

      expect(component.panelMode()).toBe('bulk');
      expect(fixture.nativeElement.querySelector('[data-testid="skipped-list"]')).toBeTruthy();
    });

    it('should disable Add selected when nothing is ticked', () => {
      loadWith([], []);
      component.startStarter();
      fixture.detectChanges();
      const addSelected = (): HTMLButtonElement =>
        Array.from(
          (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
            'aside button',
          ),
        ).find((b) => b.textContent?.trim() === 'Add selected')!;
      expect(addSelected().disabled).toBe(false);

      fixture.nativeElement.querySelector('[data-testid="starter-select-none"]').click();
      fixture.detectChanges();

      expect(addSelected().disabled).toBe(true);
    });

    it('should ask before discarding a changed selection, and not an untouched one', () => {
      loadWith([], []);
      component.startStarter();
      fixture.detectChanges();

      component.onPanelClose();

      expect(mockConfirmationService.confirm).not.toHaveBeenCalled();

      component.startStarter();
      fixture.detectChanges();
      fixture.nativeElement.querySelector('[data-testid="starter-parent-0"]').click();
      fixture.detectChanges();

      component.onPanelClose();

      expect(mockConfirmationService.confirm).toHaveBeenCalledTimes(1);
      expect(component.panelMode()).toBe('starter');
    });
  });

  describe('unsaved edits', () => {
    it('should ask before leaving the page only while there are unsaved edits', async () => {
      openByName('Travel');
      const clean = await component.canLeave();
      dirtyForm();
      const kept = component.canLeave();
      mockConfirmationService.confirm.mock.calls[0][0].reject!();

      expect(clean).toBe(true);
      expect(await kept).toBe(false);
      expect(mockConfirmationService.confirm).toHaveBeenCalledTimes(1);
    });

    it('should ask before leaving a dirty form by any route, and proceed on Discard', () => {
      openByName('Travel');
      dirtyForm();
      component.setFilter({ ...NO_FILTER, unusedOnly: true });

      component.openCategory(component.categories().find((c) => c.name === 'Housing')!);
      component.back();
      component.onPanelClose();
      component.startAdd();
      component.toggleTick(4);
      component.viewTransactions();
      expect(mockConfirmationService.confirm).toHaveBeenCalledTimes(6);
      expect(component.panelMode()).toBe('category');
      expect(mockRouter.navigate).not.toHaveBeenCalled();

      confirmAccept(3);

      expect(component.panelMode()).toBe('add');
    });

    it('should not ask when the form is untouched', () => {
      openByName('Travel');
      fixture.detectChanges();

      openByName('Housing');

      expect(mockConfirmationService.confirm).not.toHaveBeenCalled();
      expect(component.selectedCategoryId()).toBe(5);
    });
  });

  describe('view transactions', () => {
    it('should open Transactions for the category across all time', () => {
      openByName('Groceries');

      component.viewTransactions();

      expect(mockRouter.navigate).toHaveBeenCalledWith(['/transactions'], {
        queryParams: { categoryId: 2, categoryName: 'Groceries', period: 'all' },
      });
    });
  });

  describe('no categories', () => {
    it('should open add with no Back or Close, then open the first category created', () => {
      loadWith([], []);

      expect(component.panelMode()).toBe('add');
      expect(component.onlyAddMode()).toBe(true);

      component.onPanelClose();

      expect(component.panelMode()).toBe('add');

      mockCategoryApi.getCategories.mockReturnValue(of([cat(99, 'First')]));

      component.saveCategory({ name: 'First', type: 'EXPENSE' });

      expect(component.panelMode()).toBe('category');
      expect(component.selectedCategoryId()).toBe(99);
      expect(component.onlyAddMode()).toBe(false);
    });

    it('should land in add, not overview, when the last category is deleted', () => {
      loadWith([travel], []);
      openByName('Travel');
      mockCategoryApi.getCategories.mockReturnValue(of([]));

      component.deleteCategory();
      confirmAccept();
      fixture.detectChanges();

      expect(component.panelMode()).toBe('add');
      expect(component.onlyAddMode()).toBe(true);
    });
  });

  describe('selection and bulk delete', () => {
    it('should give a parent its reason from the whole tree, even while a filter hides the cause (PF-961)', () => {
      component.setFilter({ ...NO_FILTER, unusedOnly: true });
      fixture.detectChanges();

      expect(component.tickReasons().get(1)).toBe('a subcategory has transactions');
      expect(component.tickReasons().get(4)).toBeUndefined();
    });

    const unusedTree = (): void => {
      loadWith([food, coffee, dining, travel], []);
      component.setFilter({ ...NO_FILTER, unusedOnly: true });
    };
    const tick = (...ids: number[]): void => ids.forEach((id) => component.toggleTick(id));
    const deletedIds = (): number[] => mockCategoryApi.deleteCategory.mock.calls.map((c) => c[0]);

    it('should list the ticked names and confirm once, naming them', () => {
      unusedTree();
      tick(6, 4);
      fixture.detectChanges();

      component.deleteSelected();

      expect(
        Array.from(fixture.nativeElement.querySelectorAll('[data-testid="ticked-names"] li')).map(
          (li) => (li as HTMLElement).textContent?.trim(),
        ),
      ).toEqual(['Coffee', 'Travel']);
      expect(mockConfirmationService.confirm).toHaveBeenCalledTimes(1);
      const message = mockConfirmationService.confirm.mock.calls[0][0].message ?? '';
      expect(message).toContain('2 categories');
      expect(message).toContain('Coffee');
      expect(message).toContain('Travel');
      expect(mockCategoryApi.deleteCategory).not.toHaveBeenCalled();
    });

    it('should delete subcategories before their parent', () => {
      unusedTree();
      tick(4, 3, 1);

      component.deleteSelected();
      confirmAccept();

      expect(deletedIds().slice(0, 2).sort()).toEqual([3, 4]);
      expect(deletedIds()[2]).toBe(1);
    });

    it('should send a level in parallel and wait for it before the next level', () => {
      unusedTree();
      tick(4, 3, 1);
      const pending: Subject<void>[] = [];
      mockCategoryApi.deleteCategory.mockImplementation(() => {
        const request = new Subject<void>();
        pending.push(request);
        return request;
      });

      component.deleteSelected();
      confirmAccept();

      expect(pending.length).toBe(2);

      pending.forEach((request) => {
        request.next();
        request.complete();
      });

      expect(pending.length).toBe(3);
    });

    it('should report a success, clear the ticks, return to overview and reload', () => {
      unusedTree();
      tick(6, 4);
      mockCategoryApi.getCategories.mockClear();

      component.deleteSelected();
      confirmAccept();

      expect(mockToast.success).toHaveBeenCalledWith('Deleted 2 categories');
      expect(component.tickedIds().size).toBe(0);
      expect(component.panelMode()).toBe('overview');
      expect(mockCategoryApi.getCategories).toHaveBeenCalledTimes(1);
    });

    it('should use the singular for one category', () => {
      unusedTree();
      tick(6);

      component.deleteSelected();
      confirmAccept();

      expect(mockToast.success).toHaveBeenCalledWith('Deleted 1 category');
    });

    it("should report a failure with the server's message and still reload", () => {
      unusedTree();
      tick(6, 4);
      mockCategoryApi.deleteCategory.mockImplementation((id: number) =>
        id === 4
          ? throwError(() => ({ error: { detail: "Category 'Coffee' is used by a rule" } }))
          : of(undefined),
      );
      mockCategoryApi.getCategories.mockClear();

      component.deleteSelected();
      confirmAccept();

      expect(mockToast.error).toHaveBeenCalledWith(
        "Deleted 1, 1 failed: Category 'Coffee' is used by a rule",
      );
      expect(mockToast.success).not.toHaveBeenCalled();
      expect(mockCategoryApi.getCategories).toHaveBeenCalledTimes(1);
    });

    it('should skip a parent whose subcategory failed and count it as failed', () => {
      unusedTree();
      tick(4, 3, 1);
      mockCategoryApi.deleteCategory.mockImplementation((id: number) =>
        id === 4 ? throwError(() => ({ error: { detail: 'Refused' } })) : of(undefined),
      );

      component.deleteSelected();
      confirmAccept();

      expect(deletedIds()).not.toContain(1);
      expect(mockToast.error).toHaveBeenCalledWith('Deleted 1, 2 failed: Refused');
    });

    it('should ignore a second bulk delete while one is running', () => {
      unusedTree();
      tick(6);
      mockCategoryApi.deleteCategory.mockReturnValue(new Subject<void>());

      component.deleteSelected();
      confirmAccept();
      component.deleteSelected();

      expect(mockConfirmationService.confirm).toHaveBeenCalledTimes(1);
      expect(component.saving()).toBe(true);
    });

    it('should not run a confirmed bulk delete that is accepted while a reload is loading', () => {
      unusedTree();
      tick(6);
      component.deleteSelected();
      component.loading.set(true);

      confirmAccept();

      expect(mockCategoryApi.deleteCategory).not.toHaveBeenCalled();
      expect(component.saving()).toBe(false);
    });

    it('should close the selection panel when a reload leaves nothing ticked', () => {
      unusedTree();
      tick(6);
      expect(component.panelMode()).toBe('selection');

      loadWith([food, coffee, dining], []);

      expect(component.tickedIds().size).toBe(0);
      expect(component.panelMode()).toBe('overview');
    });

    it('should clear the selection from the panel', () => {
      unusedTree();
      tick(6);

      component.clearSelection();

      expect(component.tickedIds().size).toBe(0);
      expect(component.panelMode()).toBe('overview');
    });
  });

  describe('layout and states', () => {
    const aside = (): HTMLElement => fixture.nativeElement.querySelector('app-side-panel aside');

    it('should show a first-load skeleton shaped like the page: filters, tree rows and the overview', () => {
      mockCategoryApi.getCategories.mockReturnValue(new Subject<Category[]>());
      const first = TestBed.createComponent(CategoriesComponent);

      first.detectChanges();

      const root: HTMLElement = first.nativeElement;
      expect(root.querySelector('[data-testid="skeleton-filters"]')).toBeTruthy();
      expect(root.querySelectorAll('[data-testid="skeleton-row"]').length).toBeGreaterThanOrEqual(
        4,
      );
      expect(root.querySelector('[data-testid="skeleton-overview"]')).toBeTruthy();
    });

    it('should switch off the expand controls while a filter is active', () => {
      component.setFilter({ ...NO_FILTER, search: 'food' });
      fixture.detectChanges();

      const expandAll = Array.from<HTMLButtonElement>(
        fixture.nativeElement.querySelectorAll('app-category-tree button'),
      ).find((b) => b.textContent?.trim() === 'Expand all');
      expect(expandAll?.disabled).toBe(true);
    });

    it('should always render the panel, on the overview by default, beside the tree and filters', () => {
      expect(aside().getAttribute('aria-label')).toBe('Overview');
      expect(fixture.nativeElement.querySelector('app-category-overview')).toBeTruthy();
      expect(fixture.nativeElement.querySelector('app-category-filters')).toBeTruthy();
      expect(fixture.nativeElement.querySelectorAll('[data-testid="open-category"]').length).toBe(
        4,
      );
    });

    it('should show the full skeleton on the first load with no panel yet', () => {
      const first = TestBed.createComponent(CategoriesComponent);
      mockCategoryApi.getCategories.mockReturnValue(new Subject<Category[]>());

      first.detectChanges();

      expect(first.nativeElement.querySelector('[aria-busy="true"] p-skeleton')).toBeTruthy();
      expect(first.nativeElement.querySelector('app-side-panel')).toBeNull();
    });

    it('should keep the same panel element mounted across a reload and a save', () => {
      const panel = fixture.nativeElement.querySelector('app-side-panel');
      openByName('Travel');

      component.saveCategory({ id: 6, name: 'Trips', type: 'EXPENSE' });
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('app-side-panel')).toBe(panel);
    });

    it('should keep the first-use add form inline, never a modal sheet with no way out', () => {
      loadWith([], []);

      expect(aside().getAttribute('role')).toBeNull();
      expect(aside().className).not.toContain('fixed');
    });

    it('should show No categories yet beside the add form when there are none', () => {
      loadWith([], []);

      expect(fixture.nativeElement.textContent).toContain('No categories yet');
      expect(fixture.nativeElement.querySelector('app-category-edit-form')).toBeTruthy();
      expect(aside().getAttribute('aria-label')).toBe('New category');
    });

    it('should explain an empty filter result and offer a working Clear filters button', () => {
      component.setFilter({ ...NO_FILTER, search: 'zzzz' });
      fixture.detectChanges();

      expect(fixture.nativeElement.textContent).toContain('No categories match "zzzz"');
      expect(fixture.nativeElement.querySelector('[role="status"] h2')).not.toBeNull();

      fixture.nativeElement
        .querySelector('[data-testid="clear-filters"] button, button[data-testid="clear-filters"]')
        .click();
      fixture.detectChanges();

      expect(component.filtering()).toBe(false);
      expect(fixture.nativeElement.querySelectorAll('[data-testid="open-category"]').length).toBe(
        4,
      );
    });

    it('should name the filters, not a search, when only filters found nothing', () => {
      component.setFilter({ ...NO_FILTER, unusedOnly: true, search: 'zzzz' });
      component.setFilter({ ...NO_FILTER, search: ' ', unusedOnly: true });
      fixture.detectChanges();

      expect(component.noMatchTitle()).toBe('No unused categories match these filters');
    });

    it('should hand focus to the search box once Clear filters has removed its own button', async () => {
      component.setFilter({ ...NO_FILTER, search: 'zzzz' });
      fixture.detectChanges();

      component.clearFilters();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(document.activeElement).toBe(
        fixture.nativeElement.querySelector('input[type="search"]'),
      );
    });

    it('should retry from the error state', () => {
      mockCategoryApi.getCategories.mockReturnValue(throwError(() => new Error('down')));
      fixture = TestBed.createComponent(CategoriesComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
      fixture.detectChanges();
      mockCategoryApi.getCategories.mockReturnValue(of(flat));

      fixture.nativeElement.querySelector('app-page-error-state button').click();
      fixture.detectChanges();

      expect(component.loadError()).toBe(false);
      expect(component.categories().length).toBe(8);
    });

    it('should no longer render the old table, nested table or New Category button', () => {
      expect(fixture.nativeElement.querySelector('p-table')).toBeNull();
      expect(fixture.nativeElement.textContent).not.toContain('New Category');
      expect(fixture.nativeElement.textContent).not.toContain('EXPENSE');
    });
  });

  describe('focus', () => {
    const aside = (): HTMLElement => fixture.nativeElement.querySelector('app-side-panel aside');
    const rowButton = (): HTMLButtonElement =>
      fixture.nativeElement.querySelector('[data-testid="open-category"]');

    it('should not take focus on page load', async () => {
      await fixture.whenStable();

      expect(document.activeElement).not.toBe(aside());
    });

    it('should move focus into the panel when a row is opened and back to that row on return', async () => {
      const row = rowButton();
      row.focus();

      component.openCategory(component.categories().find((c) => c.id === 1)!);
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
      component.openCategory(component.categories().find((c) => c.id === 1)!);
      fixture.detectChanges();
      await fixture.whenStable();

      component.setFilter({ ...NO_FILTER, search: 'travel' });
      fixture.detectChanges();
      component.closePanel();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(document.activeElement).toBe(aside());
    });

    it('should leave focus on the search box while the filters change on the overview', async () => {
      const search = fixture.nativeElement.querySelector(
        'input[aria-label="Search categories"]',
      ) as HTMLInputElement;
      search.focus();

      component.setFilter({ ...NO_FILTER, search: 'a' });
      component.setFilter({ ...NO_FILTER, search: 'ab' });
      fixture.detectChanges();
      await fixture.whenStable();

      expect(document.activeElement).toBe(search);
    });

    it('should move focus to the name field when add opens', async () => {
      (document.activeElement as HTMLElement | null)?.blur();

      component.startAdd();
      fixture.detectChanges();
      await fixture.whenStable();

      expect((document.activeElement as HTMLElement | null)?.id).toBe('category-name');
    });
  });

  describe('typing while a reload finishes', () => {
    it('should keep what was typed in the add form when a reload completes', () => {
      component.startAdd();
      fixture.detectChanges();
      const form = fixture.debugElement.query(By.directive(CategoryEditFormComponent))
        .componentInstance as CategoryEditFormComponent;
      form.form.patchValue({ name: 'Half typed' });
      form.form.markAsDirty();

      loadWith(flat);
      fixture.detectChanges();

      const after = fixture.debugElement.query(By.directive(CategoryEditFormComponent))
        .componentInstance as CategoryEditFormComponent;
      expect(after.form.getRawValue().name).toBe('Half typed');
    });

    it('should keep an open category form when a reload completes', () => {
      openByName('Travel');
      fixture.detectChanges();
      const form = fixture.debugElement.query(By.directive(CategoryEditFormComponent))
        .componentInstance as CategoryEditFormComponent;
      form.form.patchValue({ name: 'Trips' });

      loadWith(flat);
      fixture.detectChanges();

      const after = fixture.debugElement.query(By.directive(CategoryEditFormComponent))
        .componentInstance as CategoryEditFormComponent;
      expect(after.form.getRawValue().name).toBe('Trips');
    });
  });

  describe('selection on the page', () => {
    const checkbox = (name: string): HTMLInputElement =>
      fixture.nativeElement.querySelector(`input[aria-label="Select ${name}"]`);

    it('should leave keyboard focus on the checkbox when more rows are ticked', async () => {
      loadWith([food, coffee, dining, travel], []);
      component.setFilter({ ...NO_FILTER, unusedOnly: true });
      fixture.detectChanges();

      checkbox('Coffee').click();
      fixture.detectChanges();
      await fixture.whenStable();
      checkbox('Travel').focus();
      checkbox('Travel').click();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(component.tickedIds().size).toBe(2);
      expect(document.activeElement).toBe(checkbox('Travel'));
    });

    it('should keep the selection panel inline, not a full-screen sheet, so more rows can be ticked on a phone', () => {
      loadWith([food, coffee, dining, travel], []);
      component.setFilter({ ...NO_FILTER, unusedOnly: true });
      fixture.detectChanges();

      component.toggleTick(6);
      fixture.detectChanges();

      const aside = fixture.nativeElement.querySelector('app-side-panel aside') as HTMLElement;
      expect(component.panelMode()).toBe('selection');
      expect(aside.className).not.toContain('fixed');
    });
  });

  describe('leftovers (PF-962)', () => {
    const q = <T extends HTMLElement>(s: string): T => fixture.nativeElement.querySelector(s) as T;
    const text = (el: Element): string => (el.textContent ?? '').replace(/\s+/g, ' ').trim();

    it('should summarise the categories in one line for phones', () => {
      const line = q('[data-testid="phone-summary"]');

      expect(text(line)).toBe('8 categories, 2 unused');
      expect(line.className).toContain('lg:hidden');
    });

    it('should open selection mode from a Clean up button and say what to do', () => {
      expect(q('[data-testid="cleanup-hint"]')).toBeNull();
      const cleanUp = q<HTMLButtonElement>('[data-testid="clean-up"]');
      expect(cleanUp.getAttribute('aria-pressed')).toBe('false');

      cleanUp.click();
      fixture.detectChanges();

      expect(component.filter().unusedOnly).toBe(true);
      expect(q('[data-testid="clean-up"]').getAttribute('aria-pressed')).toBe('true');
      expect(text(q('[data-testid="cleanup-hint"]'))).toContain(
        'Tick the categories you want to delete',
      );
    });

    it('should leave selection mode when Clean up is pressed again', () => {
      q<HTMLButtonElement>('[data-testid="clean-up"]').click();
      fixture.detectChanges();

      q<HTMLButtonElement>('[data-testid="clean-up"]').click();
      fixture.detectChanges();

      expect(component.filter().unusedOnly).toBe(false);
    });

    it('should hide Clean up when nothing is unused', () => {
      loadWith([food, groceries], [{ ...groceries, transactionCount: 5 }]);

      expect(q('[data-testid="clean-up"]')).toBeNull();
    });

    it('should open the starter set from the overview when categories exist', () => {
      const starter = Array.from(fixture.nativeElement.querySelectorAll('button')).find(
        (b) => (b as HTMLElement).textContent?.trim() === 'Add a starter set',
      ) as HTMLButtonElement;

      starter.click();
      fixture.detectChanges();

      expect(component.panelMode()).toBe('starter');
    });

    it('should word the empty filter result naturally for every type', () => {
      component.setFilter({ type: CategoryType.BOTH, unusedOnly: true, search: '' });
      expect(component.noMatchTitle()).toBe(
        'No unused income-and-expense categories match these filters',
      );

      component.setFilter({ type: CategoryType.INCOME, unusedOnly: false, search: 'zz' });
      expect(component.noMatchTitle()).toBe('No income categories match "zz"');
    });

    it('should say politely how many categories a filter shows', () => {
      const status = q('[data-testid="filter-status"]');
      expect(status.getAttribute('role')).toBe('status');
      expect(text(status)).toBe('');

      component.setFilter({ type: 'ALL', unusedOnly: false, search: 'Housing' });
      fixture.detectChanges();

      expect(text(status)).toBe('1 category shown');

      component.setFilter({ type: 'ALL', unusedOnly: false, search: 'o' });
      fixture.detectChanges();

      expect(text(status)).toMatch(/^\d+ categories shown$/);
    });
  });

  it('should keep the data and offer a retry when a refresh of the same view fails (PF-1068)', () => {
    mockCategoryApi.getCategories.mockReturnValueOnce(throwError(() => new Error('down')));
    component.loadData();
    fixture.detectChanges();

    expect(component.categories()).toHaveLength(8);
    expect(fixture.nativeElement.querySelector('app-page-error-state')).toBeNull();
    expect(mockToast.error).toHaveBeenCalledExactlyOnceWith(
      "Couldn't refresh",
      'Showing what was loaded before.',
      expect.objectContaining({ label: 'Retry' }),
    );

    mockToast.error.mock.calls[0][2]!.run();
    fixture.detectChanges();

    expect(mockCategoryApi.getCategories).toHaveBeenCalledTimes(3);
  });

  describe('a slow save that finishes after another panel was opened (PF-1185)', () => {
    it.each(['edit', 'add', 'add several', 'delete', 'delete selected'] as const)(
      'should leave the other panel and its edits alone after %s',
      (action) => {
        const response = new Subject<never>();
        mockCategoryApi.updateCategory.mockReturnValue(response);
        mockCategoryApi.createCategory.mockReturnValue(response);
        mockCategoryApi.createCategoriesBatch.mockReturnValue(response);
        mockCategoryApi.deleteCategory.mockReturnValue(response);
        if (action === 'add') {
          component.startAdd();
          component.saveCategory({ name: 'Snacks', type: 'EXPENSE' });
        } else if (action === 'add several') {
          component.startBulkAdd();
          component.saveBulk({} as CategoryBatchRequest);
        } else if (action === 'delete selected') {
          component.tickedIds.set(new Set([6]));
          component.deleteSelected();
          confirmAccept();
        } else {
          openByName('Travel');
          if (action === 'edit') component.saveCategory({ id: 6, name: 'Trips', type: 'EXPENSE' });
          else {
            component.deleteCategory();
            confirmAccept();
          }
        }
        const other = component.categories().find((c) => c.name !== 'Travel')!;
        component.openCategory(other);
        dirtyForm();
        mockCategoryApi.getCategories.mockClear();

        response.next((action === 'add several' ? { created: [], skipped: [] } : 99) as never);
        response.complete();

        expect(component.panelMode()).toBe('category');
        expect(component.selectedCategoryId()).toBe(other.id);
        expect(
          fixture.debugElement.query(By.directive(CategoryEditFormComponent)).componentInstance.form
            .dirty,
        ).toBe(true);
        expect(mockToast.success).toHaveBeenCalledTimes(1);
        expect(mockCategoryApi.getCategories).toHaveBeenCalledTimes(1);
      },
    );
  });
});
