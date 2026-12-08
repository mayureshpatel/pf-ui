import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  DestroyRef,
  inject,
  input,
  InputSignal,
  output,
  OutputEmitterRef,
  Signal,
  signal,
  WritableSignal,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { InputNumberModule } from 'primeng/inputnumber';
import { Popover } from 'primeng/popover';
import { SelectModule } from 'primeng/select';
import { SelectButtonModule } from 'primeng/selectbutton';
import { SelectItemGroup } from 'primeng/api';
import { TransactionFilter, TransactionType } from '@models/transaction.model';
import {
  buildFilterChips,
  FilterChip,
  removeFilterChip,
} from '../../utils/transaction-filter-chips';
import { detectPreset, PeriodPreset, presetRange } from '../../utils/transaction-period';

const SEARCH_DEBOUNCE_MS = 300;

@Component({
  selector: 'app-transaction-filter-bar',
  standalone: true,
  imports: [
    DecimalPipe,
    FormsModule,
    ButtonModule,
    DatePicker,
    InputNumberModule,
    Popover,
    SelectModule,
    SelectButtonModule,
  ],
  templateUrl: './transaction-filter-bar.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransactionFilterBarComponent {
  private readonly destroyRef: DestroyRef = inject(DestroyRef);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  readonly filter: InputSignal<TransactionFilter> = input.required<TransactionFilter>();
  readonly accounts: InputSignal<{ id: number; name: string }[]> =
    input.required<{ id: number; name: string }[]>();
  readonly tags: InputSignal<{ id: number; name: string }[]> =
    input.required<{ id: number; name: string }[]>();
  readonly groupedCategories: InputSignal<SelectItemGroup<string>[]> =
    input.required<SelectItemGroup<string>[]>();
  readonly merchantNames: InputSignal<string[]> = input.required<string[]>();

  readonly resultCount: InputSignal<number | null> = input.required<number | null>();

  readonly filterChange: OutputEmitterRef<TransactionFilter> = output<TransactionFilter>();

  readonly presetOptions: { label: string; value: PeriodPreset }[] = [
    { label: 'This month', value: 'THIS_MONTH' },
    { label: 'Last month', value: 'LAST_MONTH' },
    { label: 'This year', value: 'THIS_YEAR' },
    { label: 'All time', value: 'ALL_TIME' },
    { label: 'Custom range', value: 'CUSTOM' },
  ];

  readonly typeOptions: { label: string; value: TransactionType }[] = [
    { label: 'Income', value: TransactionType.INCOME },
    { label: 'Expense', value: TransactionType.EXPENSE },
    { label: 'Refund', value: TransactionType.REFUND },
    { label: 'Transfer', value: TransactionType.TRANSFER },
    { label: 'Adjustment', value: TransactionType.ADJUSTMENT },
    { label: 'Contribution', value: TransactionType.CONTRIBUTION },
    { label: 'Employer contribution', value: TransactionType.EMPLOYER_CONTRIBUTION },
    { label: 'Earnings', value: TransactionType.EARNINGS },
  ];

  private readonly customChosen: WritableSignal<boolean> = signal(false);

  readonly preset: Signal<PeriodPreset> = computed((): PeriodPreset => {
    return this.customChosen() ? 'CUSTOM' : detectPreset(this.filter(), new Date());
  });

  readonly chips: Signal<FilterChip[]> = computed((): FilterChip[] =>
    buildFilterChips(this.filter(), { accounts: this.accounts(), tags: this.tags() }),
  );

  readonly appliedCount: Signal<number> = computed((): number => this.chips().length);

  constructor() {
    this.destroyRef.onDestroy((): void => {
      if (this.searchTimer) clearTimeout(this.searchTimer);
    });
  }

  onPresetChange(preset: PeriodPreset | null): void {
    if (!preset) return;
    this.customChosen.set(preset === 'CUSTOM');
    if (preset === 'CUSTOM') {
      this.filterChange.emit({ ...this.filter() });
      return;
    }
    const range = presetRange(preset, new Date());
    this.filterChange.emit({
      ...this.filter(),
      ...range,
      startDate: range.startDate,
      endDate: range.endDate,
    });
  }

  onCustomDate(end: 'startDate' | 'endDate', value: Date | null): void {
    this.filterChange.emit({ ...this.filter(), [end]: value ?? undefined });
  }

  onSearchInput(value: string): void {
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout((): void => {
      this.filterChange.emit({ ...this.filter(), description: value === '' ? undefined : value });
    }, SEARCH_DEBOUNCE_MS);
  }

  onRemoveChip(chip: FilterChip): void {
    this.filterChange.emit(removeFilterChip(this.filter(), chip.key));
  }

  onClearAll(): void {
    const { startDate, endDate } = this.filter();
    this.filterChange.emit({ startDate, endDate });
    this.host.nativeElement.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
  }

  onClearSearch(): void {
    this.filterChange.emit({ ...this.filter(), description: undefined });
  }

  onDraftChange<K extends keyof PopoverDraft>(key: K, value: PopoverDraft[K] | null): void {
    this.draft = { ...this.draft, [key]: value ?? undefined };
    this.applyDraft();
  }

  applyDraft(): void {
    const cleaned: PopoverDraft = Object.fromEntries(
      Object.entries(this.draft).map(([key, value]) => [key, value ?? undefined]),
    );
    this.filterChange.emit(this.merged(cleaned));
  }

  private merged(cleaned: PopoverDraft): TransactionFilter {
    const current: TransactionFilter = this.filter();
    const nameChanged: boolean =
      'categoryName' in cleaned && cleaned.categoryName !== current.categoryName;
    return { ...current, ...cleaned, ...(nameChanged ? { categoryId: undefined } : {}) };
  }

  onApplyPopover(popover: Popover, draft: PopoverDraft): void {
    const cleaned: PopoverDraft = Object.fromEntries(
      Object.entries(draft).map(([key, value]) => [key, value ?? undefined]),
    );
    this.filterChange.emit(this.merged(cleaned));
    popover.hide();
    this.host.nativeElement
      .querySelector<HTMLElement>(
        '[data-testid="filters-button"] button, button[data-testid="filters-button"]',
      )
      ?.focus();
  }

  draft: PopoverDraft = {};

  onPopoverShow(): void {
    const f: TransactionFilter = this.filter();
    this.draft = {
      accountId: f.accountId,
      categoryName: f.categoryName,
      type: f.type,
      minAmount: f.minAmount,
      maxAmount: f.maxAmount,
      merchant: f.merchant,
      tagId: f.tagId,
    };
  }
}

export interface PopoverDraft {
  accountId?: number;
  categoryName?: string;
  type?: TransactionType;
  minAmount?: number;
  maxAmount?: number;
  merchant?: string;
  tagId?: number;
}
