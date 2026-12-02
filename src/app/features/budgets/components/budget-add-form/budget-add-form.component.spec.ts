import { vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Category } from '@models/category.model';
import { BudgetAddFormComponent } from './budget-add-form.component';

const cat = (id: number, name: string, parent: Category | null = null): Category =>
  ({ id, name, parent, icon: 'pi-tag', color: '#10b981' }) as unknown as Category;

describe('BudgetAddFormComponent', () => {
  let fixture: ComponentFixture<BudgetAddFormComponent>;
  let component: BudgetAddFormComponent;
  const food = cat(1, 'Food');
  const groceries = cat(2, 'Groceries', food);

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [BudgetAddFormComponent] }).compileComponents();
    fixture = TestBed.createComponent(BudgetAddFormComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('categories', [food, groceries, cat(3, 'Travel')]);
    fixture.detectChanges();
  });

  it('should group parents under Main categories and children under their parent', () => {
    const groups = component.categoryGroups();
    expect(groups.map((g) => g.label)).toEqual(['Main categories', 'Food subcategories']);
    expect(groups[0].items.map((i) => i.label)).toEqual(['Food', 'Travel']);
    expect(groups[1].items.map((i) => i.label)).toEqual(['Groceries']);
  });

  it('should emit the category and amount once valid, accepting zero', () => {
    const saved = vi.fn();
    component.save.subscribe(saved);

    component.form.patchValue({ categoryId: 2, amount: 0 });
    component.submit();

    expect(saved).toHaveBeenCalledWith({ categoryId: 2, amount: 0 });
  });

  it('should send nothing and say what is missing when incomplete or negative', () => {
    const saved = vi.fn();
    component.save.subscribe(saved);

    component.submit();
    component.form.patchValue({ categoryId: 2, amount: -5 });
    component.submit();
    fixture.detectChanges();

    expect(saved).not.toHaveBeenCalled();
    expect(
      fixture.nativeElement.querySelector('[data-testid="amount-error"]').textContent,
    ).toContain('Enter an amount of $0 or more.');
    component.form.patchValue({ categoryId: null, amount: 5 });
    component.submit();
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('[data-testid="category-error"]').textContent,
    ).toContain('Choose a category.');
  });

  it('should announce an error, link it to its field, and move focus to the first invalid field', () => {
    component.form.patchValue({ categoryId: 2, amount: -5 });
    document.body.appendChild(fixture.nativeElement);

    component.submit();
    fixture.detectChanges();

    const error = fixture.nativeElement.querySelector('[data-testid="amount-error"]');
    expect(error.getAttribute('role')).toBe('alert');
    expect(error.id).toBe('amount-error');
    expect(fixture.nativeElement.querySelector('#amount').getAttribute('aria-describedby')).toBe(
      'amount-error',
    );
    expect(document.activeElement?.id).toBe('amount');
  });

  it('should explain when every category already has a budget and send nothing', () => {
    fixture.componentRef.setInput('categories', []);
    fixture.detectChanges();
    const saved = vi.fn();
    component.save.subscribe(saved);

    component.form.patchValue({ categoryId: 2, amount: 10 });
    component.submit();

    expect(fixture.nativeElement.textContent).toContain(
      'Every category already has a budget this month.',
    );
    expect(saved).not.toHaveBeenCalled();
  });

  it('should link the category error to the combobox once it shows', () => {
    component.submit();
    fixture.detectChanges();
    fixture.detectChanges();

    const combo = fixture.nativeElement.querySelector('#category') as HTMLElement;
    expect(combo.getAttribute('aria-describedby')).toBe('category-error');
    expect(combo.getAttribute('aria-invalid')).toBe('true');
  });
});
