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
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { catchError, map, Observable, of, Subject, switchMap } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { CheckboxModule } from 'primeng/checkbox';
import { SelectModule } from 'primeng/select';
import { AutoCompleteModule } from 'primeng/autocomplete';
import { SelectItemGroup } from 'primeng/api';
import { MessageModule } from 'primeng/message';

import { Transaction } from '@models/transaction.model';
import { CategoryApiService } from '../../../categories/services/category-api.service';
import { ToastService } from '@core/services/toast.service';
import { MerchantApiService } from '@features/merchants/services/merchant-api.service';
import { Category, CategoryGroup } from '@models/category.model';
import { Merchant } from '@models/merchant.model';

export interface BulkEditData {
  updateCategory: boolean;
  category?: Category;
  updateMerchant: boolean;
  merchant?: Merchant;
  updateDescription: boolean;
  description?: string;
}

@Component({
  selector: 'app-transaction-bulk-form',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    ButtonModule,
    InputTextModule,
    CheckboxModule,
    SelectModule,
    AutoCompleteModule,
    MessageModule,
  ],
  templateUrl: './transaction-bulk-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransactionBulkFormComponent {
  private readonly categoryApi: CategoryApiService = inject(CategoryApiService);
  private readonly merchantApi: MerchantApiService = inject(MerchantApiService);
  private readonly toast: ToastService = inject(ToastService);

  readonly transactions: InputSignal<Transaction[]> = input.required<Transaction[]>();

  readonly saving: InputSignal<boolean> = input<boolean>(false);

  readonly apply: OutputEmitterRef<BulkEditData> = output<BulkEditData>();

  readonly form = new FormGroup({
    updateCategory: new FormControl<boolean>(false, { nonNullable: true }),
    category: new FormControl<Category | null>(null),
    updateMerchant: new FormControl<boolean>(false, { nonNullable: true }),
    merchant: new FormControl<Merchant | null>(null),
    updateDescription: new FormControl<boolean>(false, { nonNullable: true }),
    description: new FormControl<string>('', { nonNullable: true }),
  });

  private readonly host: ElementRef<HTMLElement> = inject(ElementRef<HTMLElement>);

  readonly categoryGroups: WritableSignal<SelectItemGroup[]> = signal([]);

  readonly merchantOptions: WritableSignal<{ label: string; value: Merchant }[]> = signal([]);

  readonly transactionCount: Signal<number> = computed(() => this.transactions().length);

  readonly isLargeUpdate: Signal<boolean> = computed(() => this.transactionCount() > 50);

  private readonly formValue = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });

  readonly isValid: Signal<boolean | undefined> = computed((): boolean | undefined => {
    const v = this.formValue();
    const hasCategory: boolean = v.updateCategory ? !!v.category : false;
    const hasMerchant: boolean = v.updateMerchant ? !!v.merchant : false;
    const hasDesc: boolean = v.updateDescription ? !!v.description?.trim() : false;

    const anyToggle: boolean | undefined =
      v.updateCategory || v.updateMerchant || v.updateDescription;
    const allActiveAreFilled: boolean =
      (!v.updateCategory || hasCategory) &&
      (!v.updateMerchant || hasMerchant) &&
      (!v.updateDescription || hasDesc);

    return anyToggle && allActiveAreFilled;
  });

  private readonly merchantSearch$: Subject<string> = new Subject<string>();

  constructor() {
    this.loadCategories();

    this.form.controls.description.disable({ emitEvent: false });
    this.form.controls.updateDescription.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((on: boolean): void => {
        if (on) this.form.controls.description.enable();
        else this.form.controls.description.disable();
      });

    this.merchantSearch$
      .pipe(
        switchMap((query: string) =>
          this.merchantApi.getMerchants(query, { page: 0, size: 20 }).pipe(
            map((page): Merchant[] => page.content),
            catchError((): Observable<Merchant[]> => {
              this.toast.error('Failed to search merchants');
              return of([]);
            }),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((merchants: Merchant[]): void => {
        this.merchantOptions.set(
          merchants.map((m: Merchant) => ({
            label: m.name,
            value: m,
          })),
        );
      });
  }

  private loadCategories(): void {
    this.categoryApi.getGroupedCategories().subscribe({
      next: (groups: CategoryGroup[]): void => {
        const selectGroups = groups.map((g: CategoryGroup) => ({
          label: g.parent.name ?? 'Uncategorized',
          items: g.items.map((c: Category) => ({ label: c.name, value: c })),
        }));
        this.categoryGroups.set(selectGroups);
      },
      error: (error: HttpErrorResponse): void => {
        console.error('Failed to load categories', error);
        this.toast.error('Failed to load categories.');
      },
    });
  }

  readonly valid: Signal<boolean> = computed((): boolean => !!this.isValid());

  readonly categorySummary: Signal<string> = computed((): string =>
    this.summarize(
      this.transactions().map((t: Transaction): string =>
        t.category ? String(t.category.id) : '',
      ),
      (t: Transaction): string => t.category?.name ?? 'Uncategorized',
    ),
  );

  readonly merchantSummary: Signal<string> = computed((): string =>
    this.summarize(
      this.transactions().map((t: Transaction): string =>
        t.merchant ? String(t.merchant.id) : '',
      ),
      (t: Transaction): string => t.merchant?.name ?? 'No merchant',
    ),
  );

  readonly descriptionSummary: Signal<string> = computed((): string =>
    this.summarize(
      this.transactions().map((t: Transaction): string => (t.description ?? '').trim()),
      (t: Transaction): string => (t.description ?? '').trim() || 'No description',
    ),
  );

  setCategory(category: Category): void {
    this.form.patchValue({ updateCategory: true, category });
  }

  readonly triedApply: WritableSignal<boolean> = signal(false);

  readonly anyToggle: Signal<boolean> = computed((): boolean => {
    const v = this.formValue();
    return !!(v.updateCategory || v.updateMerchant || v.updateDescription);
  });

  submit(): void {
    if (!this.isValid()) {
      this.triedApply.set(true);
      const root: HTMLElement = this.host.nativeElement;
      const target: HTMLElement | null = this.anyToggle()
        ? root.querySelector<HTMLElement>(
            '.ng-invalid:not(form) input, .ng-invalid:not(form) [role="combobox"]',
          )
        : root.querySelector<HTMLElement>('input[type="checkbox"]');
      target?.focus();
      return;
    }
    this.onSave();
  }

  private summarize(keys: string[], label: (t: Transaction) => string): string {
    const distinct: number = new Set(keys).size;
    if (distinct <= 1) {
      const first: Transaction | undefined = this.transactions()[0];
      return first ? `Keep as is (${label(first)})` : 'Keep as is';
    }
    return `Keep as is, ${distinct} different`;
  }

  filterMerchants(event: { query: string }): void {
    this.merchantSearch$.next(event.query);
  }

  onSave(): void {
    if (!this.isValid()) return;

    const v = this.form.getRawValue();
    this.apply.emit({
      updateCategory: v.updateCategory,
      category: v.category || undefined,
      updateMerchant: v.updateMerchant,
      merchant: v.merchant ?? undefined,
      updateDescription: v.updateDescription,
      description: v.description?.trim(),
    });
  }
}
