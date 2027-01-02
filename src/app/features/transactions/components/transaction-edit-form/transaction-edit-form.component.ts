import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  input,
  InputSignal,
  output,
  OutputEmitterRef,
  Signal,
  signal,
  untracked,
  effect,
  WritableSignal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { AutoCompleteModule, type AutoCompleteCompleteEvent } from 'primeng/autocomplete';
import { ButtonModule } from 'primeng/button';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { MultiSelectModule } from 'primeng/multiselect';
import { DatePicker } from 'primeng/datepicker';
import { MessageModule } from 'primeng/message';

import {
  Transaction,
  TransactionCreateRequest,
  TransactionFormSaveEvent,
  TransactionType,
  TransactionUpdateRequest,
} from '@models/transaction.model';
import { Account } from '@models/account.model';
import { Category } from '@models/category.model';
import { Merchant } from '@models/merchant.model';
import { Tag } from '@models/tag.model';
import { toLocalDateString } from '@shared/utils/transaction.utils';
import {
  catchError,
  finalize,
  forkJoin,
  map,
  Observable,
  of,
  startWith,
  Subject,
  switchMap,
} from 'rxjs';
import { CategoryApiService } from '@features/categories/services/category-api.service';
import { AccountApiService } from '@features/accounts/services/account-api.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ToastService } from '@core/services/toast.service';
import { SKIP_TOAST_OPTIONS } from '@core/auth/error-toast';
import { MerchantApiService } from '@features/merchants/services/merchant-api.service';
import { MerchantFormDialogComponent } from '@features/merchants/components/merchant-form-dialog/merchant-form-dialog.component';
import { TagApiService } from '@features/tags/services/tag-api.service';
import { ProgressSpinner } from 'primeng/progressspinner';
import { RovingFocusDirective } from '@shared/directives/roving-focus.directive';
import { focusFirstInvalid } from '@shared/utils/focus-first-invalid';

const CREATE_MERCHANT_SENTINEL_ID = -1;

interface CategoryOptionGroup {
  label: string;
  value: Category;
  items: Category[];
}

@Component({
  selector: 'app-transaction-edit-form',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    AutoCompleteModule,
    ButtonModule,
    InputNumberModule,
    InputTextModule,
    SelectModule,
    MultiSelectModule,
    DatePicker,
    MessageModule,
    ProgressSpinner,
    RovingFocusDirective,
    MerchantFormDialogComponent,
  ],
  templateUrl: './transaction-edit-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransactionEditFormComponent {
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef<HTMLElement>);
  private readonly categoryApi: CategoryApiService = inject(CategoryApiService);
  private readonly accountApi: AccountApiService = inject(AccountApiService);
  private readonly merchantApi: MerchantApiService = inject(MerchantApiService);
  private readonly tagApi: TagApiService = inject(TagApiService);

  readonly transaction: InputSignal<Transaction | null> = input<Transaction | null>(null);

  readonly saving: InputSignal<boolean> = input(false);

  readonly loading: WritableSignal<boolean> = signal(false);

  readonly save: OutputEmitterRef<TransactionFormSaveEvent> = output<TransactionFormSaveEvent>();

  readonly createRule: OutputEmitterRef<void> = output<void>();

  readonly accounts: WritableSignal<Account[]> = signal<Account[]>([]);

  readonly groupedCategories: WritableSignal<CategoryOptionGroup[]> = signal<CategoryOptionGroup[]>(
    [],
  );

  readonly tags: WritableSignal<Tag[]> = signal<Tag[]>([]);

  readonly errorMessage: WritableSignal<string | null> = signal(null);

  readonly filteredCategories: WritableSignal<Category[]> = signal([]);

  readonly filteredMerchants: WritableSignal<Merchant[]> = signal([]);

  readonly typeOptions = [
    {
      label: 'Expense',
      value: TransactionType.EXPENSE,
      icon: 'pi-minus-circle',
      color: 'text-rose-700 dark:text-rose-400',
    },
    {
      label: 'Income',
      value: TransactionType.INCOME,
      icon: 'pi-plus-circle',
      color: 'text-emerald-700 dark:text-emerald-400',
    },
    {
      label: 'Refund',
      value: TransactionType.REFUND,
      icon: 'pi-replay',
      color: 'text-emerald-700 dark:text-emerald-400',
    },
  ];

  private readonly handEnteredTypeOptions = [
    {
      label: 'Contribution',
      value: TransactionType.CONTRIBUTION,
      icon: 'pi-arrow-circle-down',
      color: 'text-emerald-700 dark:text-emerald-400',
    },
    {
      label: 'Employer contribution',
      value: TransactionType.EMPLOYER_CONTRIBUTION,
      icon: 'pi-building',
      color: 'text-emerald-700 dark:text-emerald-400',
    },
    {
      label: 'Earnings',
      value: TransactionType.EARNINGS,
      icon: 'pi-chart-line',
      color: 'text-emerald-700 dark:text-emerald-400',
    },
  ];

  readonly form = new FormGroup({
    id: new FormControl<number | null>({ value: null, disabled: true }),
    accountId: new FormControl<number>(0, {
      nonNullable: true,
      validators: [Validators.required, Validators.min(1)],
    }),
    amount: new FormControl<number>(0, {
      nonNullable: true,
      validators: [Validators.required, Validators.min(0.01)],
    }),
    transactionDate: new FormControl<string | Date>('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    description: new FormControl<string>('', { nonNullable: true }),
    type: new FormControl<TransactionType>(TransactionType.EXPENSE, {
      nonNullable: true,
      validators: [Validators.required],
    }),
    category: new FormControl<Category | null>(null),
    postDate: new FormControl<string | null>(null),
    merchant: new FormControl<Merchant | null>(null),
    tags: new FormControl<Tag[]>([], { nonNullable: true }),
  });

  private readonly selectedAccountId: Signal<number> = toSignal(
    this.form.controls.accountId.valueChanges.pipe(startWith(this.form.controls.accountId.value)),
    { initialValue: this.form.controls.accountId.value },
  );

  private readonly selectedType: Signal<TransactionType> = toSignal(
    this.form.controls.type.valueChanges.pipe(startWith(this.form.controls.type.value)),
    { initialValue: this.form.controls.type.value },
  );

  readonly visibleTypeOptions: Signal<typeof this.typeOptions> = computed(() => {
    const handEntered: TransactionType[] = this.handEnteredTypeOptions.map((o) => o.value);
    const account: Account | undefined = this.accounts().find(
      (a: Account): boolean => a.id === this.selectedAccountId(),
    );
    const manual: boolean = account?.balanceMode === 'MANUAL';
    const base: typeof this.typeOptions =
      manual && this.selectedType() !== TransactionType.REFUND
        ? this.typeOptions.filter((o): boolean => o.value !== TransactionType.REFUND)
        : this.typeOptions;
    return manual || handEntered.includes(this.selectedType())
      ? [...base, ...this.handEnteredTypeOptions]
      : base;
  });

  readonly isEditMode: Signal<boolean> = computed((): boolean => this.transaction() !== null);

  readonly drawerTitle: Signal<string> = computed((): string =>
    this.isEditMode() ? 'Edit Transaction' : 'New Transaction',
  );

  private readonly selectedMerchant: WritableSignal<Merchant | null> = signal<Merchant | null>(
    null,
  );

  readonly showCreateMerchantDialog: WritableSignal<boolean> = signal(false);

  readonly createMerchantSeedName: WritableSignal<string> = signal('');

  private lastMerchantQuery = '';

  private readonly toast: ToastService = inject(ToastService);
  private readonly destroyRef: DestroyRef = inject(DestroyRef);
  private readonly merchantSearch$: Subject<string> = new Subject<string>();

  private readonly transactionId: Signal<number | null> = computed(
    (): number | null => this.transaction()?.id ?? null,
  );

  readonly valid: Signal<boolean> = toSignal(
    this.form.statusChanges.pipe(
      map((): boolean => this.form.valid),
      startWith(this.form.valid),
    ),
    { initialValue: this.form.valid },
  );

  private dropRefundForManualAccount(accountId: number): void {
    const manual: boolean = this.accounts().some(
      (a: Account): boolean => a.id === accountId && a.balanceMode === 'MANUAL',
    );
    const saved: Transaction | null = this.transaction();
    const alreadyThere: boolean =
      saved?.type === TransactionType.REFUND && saved.account.id === accountId;
    if (manual && !alreadyThere && this.form.controls.type.value === TransactionType.REFUND) {
      this.form.controls.type.setValue(TransactionType.EXPENSE);
    }
  }

  constructor() {
    this.loadData();

    this.form.controls.accountId.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((accountId: number): void => this.dropRefundForManualAccount(accountId));

    effect((): void => {
      this.transactionId();
      untracked((): void => this.onShow());
    });

    this.merchantSearch$
      .pipe(
        switchMap((query: string) =>
          this.merchantApi.getMerchants(query, { page: 0, size: 20 }).pipe(
            map((page): Merchant[] | null => page.content),
            catchError((): Observable<null> => {
              this.toast.error('Failed to search merchants');
              return of(null);
            }),
            map((merchants) => ({ query, merchants })),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe(({ query, merchants }): void => {
        this.lastMerchantQuery = query;
        this.filteredMerchants.set(merchants ? this.withCreateSuggestion(query, merchants) : []);
      });
  }

  private withCreateSuggestion(query: string, merchants: Merchant[]): Merchant[] {
    const trimmed = query.trim();
    if (!trimmed) {
      return merchants;
    }
    const hasExactMatch = merchants.some(
      (m): boolean => m.name.toLowerCase() === trimmed.toLowerCase(),
    );
    if (hasExactMatch) {
      return merchants;
    }
    return [
      ...merchants,
      {
        id: CREATE_MERCHANT_SENTINEL_ID,
        userId: 0,
        name: `+ Create "${trimmed}"`,
        city: null,
        state: null,
        postalCode: null,
        country: null,
      },
    ];
  }

  isCreateSuggestion(merchant: Merchant): boolean {
    return merchant.id === CREATE_MERCHANT_SENTINEL_ID;
  }

  onMerchantSelect(merchant: Merchant): void {
    if (!this.isCreateSuggestion(merchant)) {
      return;
    }
    this.form.controls.merchant.setValue(null);
    this.createMerchantSeedName.set(this.lastMerchantQuery.trim());
    this.showCreateMerchantDialog.set(true);
  }

  onMerchantCreated(merchant: Merchant): void {
    this.form.controls.merchant.setValue(merchant);
  }

  focusMerchantField(): void {
    this.host.nativeElement.querySelector<HTMLInputElement>('#merchant')?.focus();
  }

  loadData(): void {
    this.loading.set(true);
    const failed: string[] = [];
    const load = <T>(name: string, request: Observable<T[]>): Observable<T[] | null> =>
      request.pipe(
        catchError((): Observable<null> => {
          failed.push(name);
          return of(null);
        }),
      );

    forkJoin({
      categories: load('categories', this.categoryApi.getCategories(SKIP_TOAST_OPTIONS)),
      accounts: load('accounts', this.accountApi.getAccounts(SKIP_TOAST_OPTIONS)),
      tags: load('tags', this.tagApi.getTags(SKIP_TOAST_OPTIONS)),
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe(({ categories, accounts, tags }): void => {
        if (accounts) {
          accounts.sort((a: Account, b: Account): number => a.name.localeCompare(b.name));
          this.accounts.set(accounts);
        }
        if (categories) {
          this.groupedCategories.set(this.getGroupedCategories(categories));
          this.filteredCategories.set(categories);
        }
        if (tags) this.tags.set(tags);
        if (failed.length > 0) {
          this.toast.error(
            `Failed to load ${new Intl.ListFormat('en').format(failed)}`,
            undefined,
            {
              label: 'Retry',
              run: (): void => this.loadData(),
            },
          );
        }
      });
  }

  getGroupedCategories(categories: Category[]): CategoryOptionGroup[] {
    categories.sort((a: Category, b: Category): number => {
      if (!a.parent && !b.parent) {
        return a.name.localeCompare(b.name);
      } else if (a.parent && b.parent) {
        return a.name.localeCompare(b.name);
      } else if (a.parent && !b.parent) {
        return 1;
      } else if (!a.parent && b.parent) {
        return -1;
      }

      return 0;
    });

    const groupedCategoriesMap = new Map<number, CategoryOptionGroup>();
    categories.forEach((category: Category): void => {
      if (!category.parent) {
        const header: CategoryOptionGroup = {
          label: category.name,
          value: category,
          items: [],
        };
        groupedCategoriesMap.set(category.id, header);
      } else {
        const parentId = category.parent.id;
        const parentHeader = groupedCategoriesMap.get(parentId);

        if (parentHeader) {
          parentHeader.items.push(category);
        }
      }
    });

    return Array.from(groupedCategoriesMap.values());
  }

  showError(name: 'amount' | 'transactionDate' | 'accountId'): boolean {
    const control: AbstractControl = this.form.controls[name];
    return control.touched && control.invalid;
  }

  typeTabStop(index: number): boolean {
    const options: { value: TransactionType }[] = this.visibleTypeOptions();
    const selected: number = options.findIndex((o): boolean => o.value === this.form.value.type);
    return index === (selected === -1 ? 0 : selected);
  }

  submit(): void {
    this.onSubmit();
  }

  filterMerchants(event: AutoCompleteCompleteEvent): void {
    this.merchantSearch$.next(event.query);
  }

  onShow(): void {
    this.form.reset();
    this.errorMessage.set(null);

    const transaction: Transaction | null = this.transaction();

    if (transaction) {
      this.form.patchValue({
        transactionDate: transaction.date.substring(0, 10),
        amount: Math.abs(transaction.amount),
        description: transaction.description,
        type: transaction.type,
        category: transaction.category,
        merchant: transaction.merchant,
        accountId: transaction.account.id,
        tags: transaction.tags ?? [],
      });
    } else {
      this.form.patchValue({
        transactionDate: toLocalDateString(new Date()),
        amount: 0,
        description: '',
        type: TransactionType.EXPENSE,
        category: null,
        merchant: null,
        accountId: 0,
        tags: [],
      });
    }
  }

  onSubmit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      focusFirstInvalid(this.host.nativeElement);
      return;
    }

    const rawValue = this.form.getRawValue();
    const selectedTransaction: Transaction | null = this.transaction();
    const tagIds: number[] = rawValue.tags.map((t: Tag): number => t.id);
    const transactionDate: string =
      rawValue.transactionDate instanceof Date
        ? toLocalDateString(rawValue.transactionDate)
        : rawValue.transactionDate;

    if (selectedTransaction) {
      const updateRequest: TransactionUpdateRequest = {
        id: selectedTransaction.id,
        accountId: rawValue.accountId,
        amount: rawValue.amount,
        transactionDate,
        description: rawValue.description ?? '',
        type: rawValue.type,
        categoryId: rawValue.category?.id,
        postDate: rawValue.postDate ?? undefined,
        merchantId: rawValue.merchant?.id,
      };

      this.save.emit({ request: updateRequest, tagIds });
    } else {
      const createRequest: TransactionCreateRequest = {
        accountId: rawValue.accountId,
        amount: rawValue.amount,
        transactionDate,
        description: rawValue.description ?? '',
        type: rawValue.type,
        categoryId: rawValue.category?.id,
        postDate: rawValue.postDate ?? undefined,
        merchantId: rawValue.merchant?.id,
      };

      this.save.emit({ request: createRequest, tagIds });
    }
  }
}
