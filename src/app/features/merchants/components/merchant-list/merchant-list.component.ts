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

/**
 * The merchants as rows with a pager. Each row shows the name, any similar names, and a line with
 * the location and whichever link, rule and transaction counts aren't zero (PF-986). It renders
 * the page it is given and owns no state: selection, paging, the filter and the loading flag come
 * in as inputs and go out as events.
 */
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
  /** The zero-based page shown. */
  readonly page: InputSignal<number> = input.required<number>();
  readonly pageSize: InputSignal<number> = input.required<number>();
  /** Whether a search is active, which changes what an empty list says. */
  readonly searching: InputSignal<boolean> = input.required<boolean>();
  /** The search the empty list was loaded for, echoed back so the user sees what found nothing. */
  readonly term: InputSignal<string> = input<string>('');
  /** The work filter the rows were loaded for, which changes what an empty list says. */
  readonly filter: InputSignal<MerchantListFilter | null> = input<MerchantListFilter | null>(null);

  readonly openMerchant: OutputEmitterRef<Merchant> = output<Merchant>();
  /** Emits the zero-based page to show. */
  readonly pageChange: OutputEmitterRef<number> = output<number>();
  readonly clearSearch: OutputEmitterRef<void> = output<void>();
  /** Emits the searched name so the host can open the add form with it filled in. */
  readonly addMerchant: OutputEmitterRef<string> = output<string>();
  /** Asks the host to show every merchant again after a filter found none. */
  readonly clearFilter: OutputEmitterRef<void> = output<void>();

  readonly location: (merchant: Merchant) => string = locationLabel;

  /** A merchant with no city or state shows no location line at all. */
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

  /** What the list says when the filter keeps no merchants; null when no filter is on. */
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

  /**
   * The one row the Tab key reaches (PF-987): the open merchant when it is on this page, else the
   * first row. The arrow keys, Home and End move between rows, so the list is one tab stop.
   */
  readonly tabStopId: Signal<number | null> = computed((): number | null => {
    const rows: Merchant[] = this.merchants();
    const selected: number | null = this.selectedId();
    if (selected !== null && rows.some((merchant) => merchant.id === selected)) return selected;
    return rows[0]?.id ?? null;
  });

  /**
   * What the always-present status region says (PF-987): the range while there are rows, else
   * the empty message for the filter or search, else nothing. Silent while a page loads, so the
   * old range isn't read again.
   */
  readonly statusText: Signal<string> = computed((): string => {
    if (this.loading()) return '';
    if (this.merchants().length > 0) return this.rangeText();
    const filterText: string | null = this.filterEmptyText();
    if (filterText) return filterText;
    return this.searching() ? `No merchants match "${this.term()}"` : '';
  });

  /**
   * The row's second line, in order: the location when there is one, then the non-zero counts.
   * Empty for a merchant with neither, which then shows no second line at all.
   */
  details(merchant: Merchant): string[] {
    const location: string[] = this.hasLocation(merchant) ? [locationLabel(merchant)] : [];
    return [...location, ...merchantCounts(merchant)];
  }
}
