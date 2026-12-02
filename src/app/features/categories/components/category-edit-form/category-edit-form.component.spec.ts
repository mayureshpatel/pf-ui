import { vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  Category,
  CategoryCreateRequest,
  CategoryType,
  CategoryUpdateRequest,
} from '@models/category.model';
import { CATEGORY_COLORS } from '@shared/utils/category.utils';
import { CategoryEditFormComponent } from './category-edit-form.component';

const cat = (id: number, name: string, parent: Category | null = null): Category =>
  ({
    id,
    userId: 1,
    name,
    type: CategoryType.EXPENSE,
    parent,
    icon: 'pi-home',
    color: '#3B82F6',
  }) as Category;

const food = cat(1, 'Food');
const groceries = cat(2, 'Groceries', food);
const travel = cat(3, 'Travel');
const all = [food, groceries, travel];

describe('CategoryEditFormComponent', () => {
  let fixture: ComponentFixture<CategoryEditFormComponent>;
  let component: CategoryEditFormComponent;

  function render(
    category: Category | null,
    over: { defaultParentId?: number | null; blocked?: string | null } = {},
  ): void {
    fixture.componentRef.setInput('category', category);
    fixture.componentRef.setInput('categories', all);
    fixture.componentRef.setInput('defaultParentId', over.defaultParentId ?? null);
    fixture.componentRef.setInput('saving', false);
    fixture.componentRef.setInput('deleteBlockedReason', over.blocked ?? null);
    fixture.detectChanges();
  }
  const q = <T extends HTMLElement>(s: string): T => fixture.nativeElement.querySelector(s) as T;
  const openAppearance = (): void => {
    q<HTMLButtonElement>('[data-testid="appearance-toggle"]').click();
    fixture.detectChanges();
  };
  const button = (name: string): HTMLButtonElement | undefined =>
    Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === name,
    );

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CategoryEditFormComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(CategoryEditFormComponent);
    component = fixture.componentInstance;
  });

  it('should fill its fields at init, before any effect or render could run after the user types', () => {
    fixture.componentRef.setInput('category', groceries);
    fixture.componentRef.setInput('categories', all);

    component.ngOnInit();

    expect(component.form.getRawValue().name).toBe('Groceries');
    expect(component.form.getRawValue().parentId).toBe(1);
  });

  it('should not reset again after init when nothing relevant changed (typing survives the first render)', () => {
    fixture.componentRef.setInput('category', null);
    fixture.componentRef.setInput('categories', all);
    component.ngOnInit();
    component.form.patchValue({ name: 'Typed early' });

    fixture.detectChanges();

    expect(component.form.getRawValue().name).toBe('Typed early');
  });

  it('should reset for another category but keep typing when the same category refreshes', () => {
    render(travel);
    component.form.patchValue({ name: 'TYPED' });

    render({ ...travel });
    expect(component.form.getRawValue().name).toBe('TYPED');
    render(groceries);
    expect(component.form.getRawValue().name).toBe('Groceries');
    expect(component.form.getRawValue().parentId).toBe(1);
  });

  it('should trim the name and emit an update with the id', () => {
    render(travel);
    const saved = vi.fn();
    component.save.subscribe(saved);

    component.form.patchValue({ name: '  Trips  ' });
    component.submit();

    const request = saved.mock.calls[0][0] as CategoryUpdateRequest;
    expect(request.id).toBe(3);
    expect(request.name).toBe('Trips');
    expect(request.parentId).toBeUndefined();
  });

  it('should omit parentId on an update that clears the parent', () => {
    render(groceries);
    const saved = vi.fn();
    component.save.subscribe(saved);
    expect(component.form.getRawValue().parentId).toBe(1);

    component.form.patchValue({ parentId: null });
    component.submit();

    const request = saved.mock.calls[0][0] as CategoryUpdateRequest;
    expect(request.id).toBe(2);
    expect(request.parentId).toBeUndefined();
  });

  it('should count the name length after trimming', () => {
    render(null);
    const saved = vi.fn();
    component.save.subscribe(saved);

    component.form.patchValue({ name: `  ${'x'.repeat(50)}  ` });
    component.submit();

    expect(saved).toHaveBeenCalledTimes(1);
    expect((saved.mock.calls[0][0] as CategoryCreateRequest).name).toBe('x'.repeat(50));
  });

  it('should still refuse a name longer than 50 characters once trimmed', () => {
    render(null);
    const saved = vi.fn();
    component.save.subscribe(saved);

    component.form.patchValue({ name: `  ${'x'.repeat(51)}  ` });
    component.submit();
    fixture.detectChanges();

    expect(saved).not.toHaveBeenCalled();
    expect(q('[data-testid="name-error"]').textContent).toContain('50 characters or fewer');
  });

  it('should emit a create request with the chosen parent, or none', () => {
    render(null);
    const saved = vi.fn();
    component.save.subscribe(saved);

    component.form.patchValue({ name: 'New thing' });
    component.submit();
    component.form.patchValue({ parentId: 1 });
    component.submit();

    expect((saved.mock.calls[0][0] as CategoryCreateRequest).parentId).toBeUndefined();
    expect((saved.mock.calls[1][0] as CategoryCreateRequest).parentId).toBe(1);
    expect((saved.mock.calls[1][0] as CategoryCreateRequest).type).toBe(CategoryType.EXPENSE);
  });

  it('should refuse an empty or over-long name with an inline message and send nothing', () => {
    render(null);
    const saved = vi.fn();
    component.save.subscribe(saved);

    component.submit();
    fixture.detectChanges();

    expect(q('[data-testid="name-error"]').textContent).toContain('Name is required.');

    component.form.patchValue({ name: 'x'.repeat(51) });
    component.submit();
    fixture.detectChanges();

    expect(q('[data-testid="name-error"]').textContent).toContain('50 characters or fewer');
    expect(saved).not.toHaveBeenCalled();
  });

  it('should refuse a duplicate name under the same parent', () => {
    render(null);
    const saved = vi.fn();
    component.save.subscribe(saved);

    component.form.patchValue({ name: 'groceries', parentId: 1 });
    component.submit();
    fixture.detectChanges();

    expect(saved).not.toHaveBeenCalled();
    expect(component.errorMessage()).toBe(
      'A category with this name already exists under the same parent.',
    );
  });

  it('should list only top-level categories other than itself as parents', () => {
    render(travel);

    expect(component.parentChoices().map((c) => c.name)).toEqual(['Food']);
  });

  it('should offer no parent choices to a category that has subcategories', () => {
    render(food);

    expect(component.parentChoices()).toEqual([]);
  });

  it('should pre-select defaultParentId when adding', () => {
    render(null, { defaultParentId: 1 });

    expect(component.form.getRawValue().parentId).toBe(1);
  });

  it('should pick an icon and a color, and unpick on a second click', () => {
    render(null);
    openAppearance();
    const color = q<HTMLButtonElement>(`[data-testid="color-1"]`);
    const icon = q<HTMLButtonElement>('[data-testid="icon-0"]');

    color.click();
    icon.click();
    fixture.detectChanges();

    expect(component.form.getRawValue().color).toBe(CATEGORY_COLORS[1]);
    expect(color.getAttribute('aria-pressed')).toBe('true');
    expect(icon.getAttribute('aria-pressed')).toBe('true');

    color.click();
    fixture.detectChanges();

    expect(color.getAttribute('aria-pressed')).toBe('false');
    expect(component.form.getRawValue().color).toBe('');
  });

  it('should disable Delete and show the reason when it is blocked', () => {
    render(travel, { blocked: 'It has 3 transactions.' });

    expect(button('Delete category')?.disabled).toBe(true);
    expect(q('[data-testid="delete-reason"]').textContent).toContain('It has 3 transactions.');
  });

  it('should emit remove and viewTransactions, and hide both in add mode', () => {
    render(travel);
    const removed = vi.fn();
    const viewed = vi.fn();
    component.remove.subscribe(removed);
    component.viewTransactions.subscribe(viewed);

    button('Delete category')?.click();
    button('View transactions')?.click();

    expect(removed).toHaveBeenCalledTimes(1);
    expect(viewed).toHaveBeenCalledTimes(1);

    render(null);

    expect(button('Delete category')).toBeUndefined();
    expect(button('View transactions')).toBeUndefined();
  });

  describe('accessibility and touch targets', () => {
    it('should link an invalid name to its alert and move focus to it on a failed submit', () => {
      render(null);
      document.body.appendChild(fixture.nativeElement);

      component.submit();
      fixture.detectChanges();

      const input = q<HTMLInputElement>('#category-name');
      const error = q('[data-testid="name-error"]');
      expect(input.getAttribute('aria-invalid')).toBe('true');
      expect(input.getAttribute('aria-describedby')).toBe(error.id);
      expect(error.getAttribute('role')).toBe('alert');
      expect(document.activeElement).toBe(input);
      fixture.nativeElement.remove();
    });

    it('should make the pickers one tab stop each and show the selection without colour alone', () => {
      render(null);
      openAppearance();
      const icons = fixture.nativeElement.querySelectorAll('[data-testid^="icon-"]');
      const colors = fixture.nativeElement.querySelectorAll('[data-testid^="color-"]');

      const stops = (list: NodeListOf<HTMLElement>): number =>
        Array.from(list).filter((b) => b.getAttribute('tabindex') === '0').length;
      expect(stops(icons)).toBe(1);
      expect(stops(colors)).toBe(1);
      expect(q('[data-testid="color-0"] .pi-check')).toBeTruthy();
      expect(q('[data-testid="color-0"]').getAttribute('tabindex')).toBe('0');
    });

    it('should move the icon tab stop to the selected icon', () => {
      render(null);
      openAppearance();

      q('[data-testid="icon-3"]').click();
      fixture.detectChanges();

      expect(q('[data-testid="icon-3"]').getAttribute('tabindex')).toBe('0');
      expect(q('[data-testid="icon-0"]').getAttribute('tabindex')).toBe('-1');
    });

    it('should give picker buttons and the actions a 44px phone size', () => {
      render(groceries);
      openAppearance();

      expect(q('[data-testid="icon-0"]').className).toContain('max-lg:size-11');
      expect(q('[data-testid="color-0"]').className).toContain('max-lg:size-11');
      expect(q('#category-name').className).toContain('max-lg:min-h-11');
      expect(button('View transactions')?.className).toContain('max-lg:min-h-11');
      expect(button('Delete category')?.className).toContain('max-lg:min-h-11');
    });
  });

  it('should offer Transfer as a type only when editing a transfer category (PF-961)', () => {
    render({ ...travel, type: CategoryType.TRANSFER } as Category);

    expect(component.typeOptions().map((o) => o.value)).toContain(CategoryType.TRANSFER);

    render(travel);

    expect(component.typeOptions().map((o) => o.value)).not.toContain(CategoryType.TRANSFER);
  });

  describe('appearance disclosure (PF-962)', () => {
    it('should keep the icons and colours hidden until Appearance is opened', () => {
      render(groceries);
      const toggle = q<HTMLButtonElement>('[data-testid="appearance-toggle"]');

      expect(toggle.getAttribute('aria-expanded')).toBe('false');
      expect(q('[data-testid="icon-0"]')).toBeNull();
      expect(q('[data-testid="color-0"]')).toBeNull();

      openAppearance();

      expect(toggle.getAttribute('aria-expanded')).toBe('true');
      expect(q('[data-testid="icon-0"]')).toBeTruthy();
      expect(q('[data-testid="color-0"]')).toBeTruthy();
    });

    it('should hide them again on a second click and keep the picked values', () => {
      render(null);
      openAppearance();
      q('[data-testid="icon-2"]').click();
      fixture.detectChanges();
      const picked = component.form.getRawValue().icon;

      openAppearance();

      expect(q('[data-testid="icon-2"]')).toBeNull();
      expect(component.form.getRawValue().icon).toBe(picked);
    });
  });
});
