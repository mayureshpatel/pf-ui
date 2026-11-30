import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  InputSignal,
  output,
  OutputEmitterRef,
  Signal,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { SelectModule } from 'primeng/select';
import { Category, CategoryGroup } from '@models/category.model';
import {
  CategoryRule,
  CategoryRuleCreateRequest,
  CategoryRuleUpdateRequest,
} from '@models/category-rule.model';
import { createRuleForm, RuleFormBase, RuleFormControls } from '../../../rule-form/rule-form-base';
import { RuleFormFieldsComponent } from '../../../rule-form/rule-form-fields.component';

export type RuleCreateValue = Omit<CategoryRuleCreateRequest, 'userId'>;

type CategoryRuleForm = FormGroup<RuleFormControls & { category: FormControl<Category | null> }>;

@Component({
  selector: 'app-rule-edit-form',
  standalone: true,
  imports: [ReactiveFormsModule, SelectModule, RuleFormFieldsComponent],
  templateUrl: './rule-edit-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RuleEditFormComponent extends RuleFormBase<CategoryRule, CategoryRuleForm> {
  readonly groups: InputSignal<CategoryGroup[]> = input.required<CategoryGroup[]>();

  readonly categoryChange: OutputEmitterRef<string | null> = output<string | null>();

  readonly save: OutputEmitterRef<RuleCreateValue | CategoryRuleUpdateRequest> = output<
    RuleCreateValue | CategoryRuleUpdateRequest
  >();

  protected readonly choices: Signal<CategoryGroup[]> = computed((): CategoryGroup[] => {
    const groups: CategoryGroup[] = this.groups();
    const own: Category | null | undefined = this.rule()?.category;
    if (!own) return groups;
    const listed: boolean = groups.some((g: CategoryGroup) =>
      g.items.some((c: Category) => c.id === own.id),
    );
    return listed ? groups : [...groups, { parent: own, items: [own] }];
  });

  readonly categoryError: Signal<string | null> = computed((): string | null => {
    this.formEvents();
    const control = this.form.controls.category;
    return control.invalid && control.touched ? 'Choose a category.' : null;
  });

  constructor() {
    super();
    this.form.controls.category.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((category: Category | null): void =>
        this.categoryChange.emit(category?.name ?? null),
      );
  }

  protected buildForm(): CategoryRuleForm {
    return createRuleForm({
      category: new FormControl<Category | null>(null, { validators: [Validators.required] }),
    });
  }

  protected targetKey(rule: CategoryRule): unknown {
    return rule.category?.id ?? null;
  }

  protected targetValue(rule: CategoryRule | null): Record<string, unknown> {
    return { category: rule ? this.categoryOf(rule) : null };
  }

  private categoryOf(rule: CategoryRule): Category | null {
    const known: Category | undefined = this.choices()
      .flatMap((g: CategoryGroup): Category[] => g.items)
      .find((c: Category): boolean => c.id === rule.category?.id);
    return known ?? rule.category ?? null;
  }

  submit(): void {
    if (!this.prepareSubmit()) return;
    const category: Category | null = this.form.getRawValue().category;
    if (!category) return;

    const common = { ...this.commonValue(), categoryId: category.id };
    const editing: CategoryRule | null = this.rule();
    this.save.emit(editing ? { id: editing.id, ...common } : common);
  }
}
