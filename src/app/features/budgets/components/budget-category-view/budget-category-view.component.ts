import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  OnInit,
  input,
  InputSignal,
  output,
  OutputEmitterRef,
  Signal,
  untracked,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { InputNumberModule } from 'primeng/inputnumber';
import { FormatCurrencyPipe } from '@shared/pipes/format-currency.pipe';
import { toCents } from '@shared/utils/money.utils';
import { BudgetRow, isUnbudgeted } from '../../utils/budget-helpers';

@Component({
  selector: 'app-budget-category-view',
  standalone: true,
  imports: [ReactiveFormsModule, InputNumberModule, FormatCurrencyPipe],
  templateUrl: './budget-category-view.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BudgetCategoryViewComponent implements OnInit {
  readonly row: InputSignal<BudgetRow> = input.required<BudgetRow>();
  readonly monthLabel: InputSignal<string> = input.required<string>();
  readonly hasSubcategories: InputSignal<boolean> = input<boolean>(false);
  readonly saving: InputSignal<boolean> = input<boolean>(false);

  readonly save: OutputEmitterRef<number> = output<number>();
  readonly remove: OutputEmitterRef<void> = output<void>();
  readonly viewTransactions: OutputEmitterRef<void> = output<void>();

  readonly form = new FormGroup({
    amount: new FormControl<number | null>(null, [Validators.required, Validators.min(0)]),
  });

  readonly unbudgeted: Signal<boolean> = computed((): boolean => isUnbudgeted(this.row()));

  readonly left: Signal<number> = computed((): number =>
    toCents(this.row().status.budgetedAmount - this.row().status.spentAmount),
  );

  private readonly formKey: Signal<string> = computed(
    (): string => `${this.row().status.category.id}:${this.row().budgetId ?? 'none'}`,
  );

  private filledFor: string | null = null;

  constructor() {
    effect((): void => {
      const key: string = this.formKey();
      if (key === this.filledFor) return;
      untracked((): void => this.fill(key));
    });
  }

  ngOnInit(): void {
    const key: string = this.formKey();
    if (key !== this.filledFor) this.fill(key);
  }

  private fill(key: string): void {
    this.filledFor = key;
    this.form.reset({
      amount: isUnbudgeted(this.row()) ? null : this.row().status.budgetedAmount,
    });
  }

  amountInvalid(): boolean {
    return this.form.controls.amount.invalid && this.form.controls.amount.touched;
  }

  submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      document.getElementById('limit')?.focus();
      return;
    }
    if (this.saving()) return;
    this.save.emit(this.form.getRawValue().amount!);
  }
}
