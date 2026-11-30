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
import { Merchant, MerchantListFilter } from '@models/merchant.model';
import { RovingFocusDirective } from '@shared/directives/roving-focus.directive';
import {
  formatCount,
  locationLabel,
  MERCHANT_FILTERS,
  MerchantFilterOption,
  merchantCounts,
  NO_LOCATION,
} from '../../utils/merchant-helpers';

@Component({
  selector: 'app-merchant-list',
  standalone: true,
  imports: [RovingFocusDirective],
  templateUrl: './merchant-list.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MerchantListComponent {
  readonly merchants: InputSignal<Merchant[]> = input.required<Merchant[]>();
  readonly selectedId: InputSignal<number | null> = input.required<number | null>();
  readonly loading: InputSignal<boolean> = input.required<boolean>();
  readonly totalRecords: InputSignal<number> = input.required<number>();
  readonly page: InputSignal<number> = input.required<number>();
  readonly pageSize: InputSignal<number> = input.required<number>();
  readonly searching: InputSignal<boolean> = input.required<boolean>();
  readonly term: InputSignal<string> = input<string>('');
  readonly filter: InputSignal<MerchantListFilter | null> = input<MerchantListFilter | null>(null);

  readonly openMerchant: OutputEmitterRef<Merchant> = output<Merchant>();
  readonly pageChange: OutputEmitterRef<number> = output<number>();
  readonly clearSearch: OutputEmitterRef<void> = output<void>();
  readonly addMerchant: OutputEmitterRef<string> = output<string>();
  readonly clearFilter: OutputEmitterRef<void> = output<void>();

  readonly location: (merchant: Merchant) => string = locationLabel;

  hasLocation(merchant: Merchant): boolean {
    return locationLabel(merchant) !== NO_LOCATION;
  }

  readonly rangeText: Signal<string> = computed((): string => {
    const first: number = this.page() * this.pageSize() + 1;
    const last: number = Math.min((this.page() + 1) * this.pageSize(), this.totalRecords());
    return `${formatCount(first)} to ${formatCount(last)} of ${formatCount(this.totalRecords())}`;
  });

  readonly hasPrevious: Signal<boolean> = computed((): boolean => this.page() > 0);
  readonly hasNext: Signal<boolean> = computed(
    (): boolean => (this.page() + 1) * this.pageSize() < this.totalRecords(),
  );

  readonly filterEmptyText: Signal<string | null> = computed((): string | null => {
    const filter: MerchantListFilter | null = this.filter();
    if (!filter) return null;
    const option: MerchantFilterOption | undefined = MERCHANT_FILTERS.find(
      (candidate) => candidate.filter === filter,
    );
    if (this.searching()) {
      return option
        ? `No merchants match "${this.term()}" with the ${option.label} filter.`
        : `No merchants match "${this.term()}" with this filter.`;
    }
    return option?.empty ?? null;
  });

  readonly tabStopId: Signal<number | null> = computed((): number | null => {
    const rows: Merchant[] = this.merchants();
    const selected: number | null = this.selectedId();
    if (selected !== null && rows.some((merchant) => merchant.id === selected)) return selected;
    return rows[0]?.id ?? null;
  });

  readonly statusText: Signal<string> = computed((): string => {
    if (this.loading()) return '';
    if (this.merchants().length > 0) return this.rangeText();
    const filterText: string | null = this.filterEmptyText();
    if (filterText) return filterText;
    return this.searching() ? `No merchants match "${this.term()}"` : '';
  });

  details(merchant: Merchant): string[] {
    const location: string[] = this.hasLocation(merchant) ? [locationLabel(merchant)] : [];
    return [...location, ...merchantCounts(merchant)];
  }
}
