import {
  ChangeDetectionStrategy,
  Component,
  afterNextRender,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  InputSignal,
  output,
  OutputEmitterRef,
  signal,
  Signal,
  WritableSignal,
} from '@angular/core';
import { toLocalDateString } from '@shared/utils/transaction.utils';
import { FormsModule } from '@angular/forms';
import { SelectModule } from 'primeng/select';
import { ExploreRow, GroupBy, Measure, SortDir, SortKey } from '../../models/reports.model';
import {
  changeText,
  formatMeasure,
  GROUP_LABELS,
  isAdditive,
  isDrillable,
  MEASURE_BAR_CLASS,
  MEASURE_LABELS,
  refundBreakdown,
  shareBase,
  Tone,
  topWithOther,
} from '../../utils/explore-helpers';
import { defaultSortDir, TIME_GROUPINGS } from '../../utils/explore-state';

const TOP_ROWS = 10;

function changeRank(row: ExploreRow): number {
  const base: number = Math.abs(row.comparisonValue ?? 0);
  if (row.comparisonValue === null || base === 0) return Number.NEGATIVE_INFINITY;
  return ((row.value ?? 0) - (row.comparisonValue ?? 0)) / base;
}
const LONG_PRESS_MS = 500;
const EDGE_PX = 8;
const MAX_FILLED_MONTHS = 60;
const MONTH_LABEL = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric' });

function monthKeys(startDate: string, endDate: string): string[] {
  const start = /^(\d{4})-(\d{2})-\d{2}$/.exec(startDate);
  const end = /^(\d{4})-(\d{2})-\d{2}$/.exec(endDate);
  if (!start || !end) return [];
  const keys: string[] = [];
  let year = Number(start[1]);
  let month = Number(start[2]);
  const lastYear = Number(end[1]);
  const lastMonth = Number(end[2]);
  while (year < lastYear || (year === lastYear && month <= lastMonth)) {
    keys.push(`${year}-${String(month).padStart(2, '0')}-01`);
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return keys;
}

interface RowView {
  row: ExploreRow;
  id: string;
  value: string;
  width: number;
  tick: number | null;
  share: string | null;
  shareText: string;
  negative: boolean;
  breakdown: string | null;
  change: { text: string; tone: Tone } | null;
}

@Component({
  selector: 'app-results-table',
  standalone: true,
  imports: [FormsModule, SelectModule],
  templateUrl: './results-table.component.html',
  host: {
    '(document:click)': 'onDocumentClick($event)',
    '(document:pointerdown)': 'onDocumentPointerDown()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ResultsTableComponent {
  readonly rows: InputSignal<ExploreRow[]> = input.required<ExploreRow[]>();
  readonly measure: InputSignal<Measure> = input.required<Measure>();
  readonly sort: InputSignal<SortKey> = input.required<SortKey>();
  readonly sortDir: InputSignal<SortDir> = input.required<SortDir>();
  readonly startDate: InputSignal<string> = input<string>('');
  readonly endDate: InputSignal<string> = input<string>('');
  readonly search: InputSignal<string> = input.required<string>();
  readonly expandedOther: InputSignal<boolean> = input.required<boolean>();
  readonly loading: InputSignal<boolean> = input.required<boolean>();
  readonly groupBy: InputSignal<GroupBy> = input.required<GroupBy>();
  readonly groupLabel: InputSignal<string> = input.required<string>();
  readonly total: InputSignal<number | null> = input<number | null>(null);
  readonly comparisonTotal: InputSignal<number | null> = input<number | null>(null);

  readonly drill: OutputEmitterRef<ExploreRow> = output<ExploreRow>();
  readonly filterOnly: OutputEmitterRef<ExploreRow> = output<ExploreRow>();
  readonly openTransactions: OutputEmitterRef<ExploreRow> = output<ExploreRow>();
  readonly sortChange: OutputEmitterRef<SortKey> = output<SortKey>();
  readonly sortDirChange: OutputEmitterRef<SortDir> = output<SortDir>();
  readonly searchChange: OutputEmitterRef<string> = output<string>();
  readonly toggleOther: OutputEmitterRef<void> = output<void>();

  protected readonly openMenu: WritableSignal<string | null> = signal(null);

  protected readonly drillable: Signal<boolean> = computed((): boolean =>
    isDrillable(this.groupBy()),
  );
  protected readonly timeBased: Signal<boolean> = computed(
    (): boolean => TIME_GROUPINGS.includes(this.groupBy()) || this.groupBy() === 'DAY_OF_WEEK',
  );
  protected readonly currentLabel: Signal<string> = computed(
    (): string => GROUP_LABELS[this.groupBy()],
  );
  protected readonly measureLabel: Signal<string> = computed(
    (): string => MEASURE_LABELS[this.measure()],
  );
  protected readonly barClass: Signal<string> = computed(
    (): string => MEASURE_BAR_CLASS[this.measure()],
  );
  protected readonly sortOptions: Signal<{ value: SortKey; label: string }[]> = computed(() => [
    { value: 'value' as SortKey, label: this.measureLabel() },
    ...(this.showChange() || this.sort() === 'change'
      ? [{ value: 'change' as SortKey, label: this.changeLabel() }]
      : []),
    { value: 'name' as SortKey, label: this.timeBased() ? 'Date' : 'Name' },
    { value: 'count' as SortKey, label: 'Count' },
  ]);

  protected readonly changeLabel: Signal<string> = computed((): string =>
    this.measure() === 'SAVINGS_RATE' ? 'Change (pts)' : 'Change (%)',
  );
  protected readonly phoneLineLabel: Signal<string> = computed((): string =>
    this.showChange() ? 'Change and count' : 'Count',
  );
  protected readonly sortDirLabel: Signal<string> = computed((): string => {
    const descending: boolean = this.sortDir() === 'desc';
    if (this.sort() === 'name') {
      if (this.timeBased()) return descending ? 'Newest first' : 'Oldest first';
      return descending ? 'Z to A' : 'A to Z';
    }
    return descending ? 'High to low' : 'Low to high';
  });

  protected readonly shareMode: Signal<boolean> = computed(
    (): boolean =>
      (this.measure() === 'SPENDING' || this.measure() === 'INCOME') && (this.total() ?? 0) > 0,
  );
  protected readonly shareHeader: Signal<string> = computed((): string =>
    this.shareMode() ? 'Share of total' : 'Size',
  );
  protected readonly negativeBarClass = 'bg-amber-600 dark:bg-amber-400';
  protected readonly hasNegative: Signal<boolean> = computed((): boolean =>
    this.rows().some((r: ExploreRow) => (r.value ?? 0) < 0),
  );
  protected readonly legend: Signal<string> = computed((): string => {
    const parts: string[] = [
      this.shareMode() ? 'Bar: share of the total.' : 'Bar: size compared with the largest row.',
    ];
    if (this.showChange()) parts.push('The | mark is the comparison period.');
    if (this.hasNegative() && this.measure() !== 'SPENDING') parts.push('Amber bars are negative.');
    if (this.drillable()) parts.push('Touch and hold a row for more actions.');
    return parts.join(' ');
  });
  protected readonly flipFrom: Signal<number> = computed((): number =>
    this.views().length > 5 ? this.views().length - 3 : Number.POSITIVE_INFINITY,
  );
  protected readonly noMatch: Signal<boolean> = computed(
    (): boolean => this.search().trim() !== '' && this.ordered().length === 0,
  );
  protected readonly statusText: Signal<string> = computed((): string => {
    const n: number = this.ordered().length;
    if (!this.search().trim() || n === 0) return '';
    return `${n} ${n === 1 ? 'row matches' : 'rows match'}.`;
  });
  protected readonly showChange: Signal<boolean> = computed((): boolean =>
    this.rows().some((r: ExploreRow) => r.comparisonValue !== null),
  );

  private readonly filled: Signal<ExploreRow[]> = computed((): ExploreRow[] => {
    const rows: ExploreRow[] = this.rows();
    if (this.groupBy() !== 'MONTH') return rows;
    const present = new Set<string>(rows.map((r: ExploreRow) => r.key ?? ''));
    const empty: number | null =
      this.measure() === 'SAVINGS_RATE' || this.measure() === 'AVERAGE' ? null : 0;
    const today: string = toLocalDateString(new Date());
    const last: string = this.endDate() < today ? this.endDate() : today;
    let first: string = this.startDate();
    const earliest: string = [...present].filter((k: string) => k !== '').sort()[0] ?? first;
    if (monthKeys(first, last).length > MAX_FILLED_MONTHS && earliest > first) first = earliest;
    const missing: ExploreRow[] = monthKeys(first, last)
      .filter((key: string) => !present.has(key))
      .map((key: string): ExploreRow => ({
        key,
        label: MONTH_LABEL.format(
          new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, 1),
        ),
        value: empty,
        comparisonValue: null,
        count: 0,
      }));
    return missing.length ? [...rows, ...missing] : rows;
  });

  private readonly ordered: Signal<ExploreRow[]> = computed((): ExploreRow[] => {
    const needle: string = this.search().trim().toLowerCase();
    const matching: ExploreRow[] = needle
      ? this.filled().filter((r: ExploreRow) => r.label.toLowerCase().includes(needle))
      : [...this.filled()];
    return matching.sort(this.comparator());
  });

  private readonly top: Signal<ReturnType<typeof topWithOther>> = computed(() =>
    topWithOther(this.ordered(), TOP_ROWS, this.expandedOther(), isAdditive(this.measure())),
  );

  protected readonly views: Signal<RowView[]> = computed((): RowView[] => {
    const measure: Measure = this.measure();
    const shown: ExploreRow[] = this.top().rows;
    const largest: number = Math.max(
      ...this.rows().map((r: ExploreRow) => Math.abs(r.value ?? 0)),
      ...this.rows().map((r: ExploreRow) => Math.abs(r.comparisonValue ?? 0)),
      0,
    );
    const shareMode: boolean = this.shareMode();
    const spending: boolean = measure === 'SPENDING';
    const base = (total: number | null, values: (number | null)[]): number =>
      spending ? shareBase(total, values) : (total ?? 0);
    const total: number = base(
      this.total(),
      this.rows().map((r: ExploreRow) => r.value),
    );
    const comparisonTotal: number = base(
      this.comparisonTotal(),
      this.rows().map((r: ExploreRow) => r.comparisonValue),
    );
    const percent = (value: number | null, of: number): number => {
      const size: number = spending ? Math.max(value ?? 0, 0) : Math.abs(value ?? 0);
      return of === 0 ? 0 : Math.min(100, (size / of) * 100);
    };
    const asText = (n: number): string => (n > 0 && n < 1 ? '<1%' : `${Math.round(n)}%`);
    return shown.map((row: ExploreRow): RowView => {
      const width: number = percent(row.value, shareMode ? total : largest);
      const tick: number | null =
        row.comparisonValue === null || (shareMode && comparisonTotal <= 0)
          ? null
          : percent(row.comparisonValue, shareMode ? comparisonTotal : largest);
      const share: string | null = shareMode ? asText(width) : null;
      return {
        row,
        id: row.key ?? 'none',
        value: formatMeasure(measure, row.value),
        width,
        tick,
        share,
        shareText: shareMode
          ? `${row.value !== null && row.value < 0 ? 'negative ' : ''}${asText(width)} of the total${tick === null ? '' : `, comparison ${asText(tick)}`}`
          : '',
        negative: (row.value ?? 0) < 0,
        breakdown: refundBreakdown(measure, row.value, row.refunded),
        change:
          this.showChange() && row.comparisonValue !== null
            ? changeText(row.value, row.comparisonValue, measure)
            : null,
      };
    });
  });

  protected readonly other: Signal<ExploreRow | null> = computed(
    (): ExploreRow | null => this.top().other,
  );
  protected readonly otherValue: Signal<string> = computed((): string =>
    formatMeasure(this.measure(), this.other()?.value),
  );
  protected readonly otherBreakdown: Signal<string | null> = computed((): string | null =>
    refundBreakdown(this.measure(), this.other()?.value ?? null, this.other()?.refunded),
  );
  protected readonly hiddenCount: Signal<number> = computed((): number => this.top().hiddenCount);

  private comparator(): (a: ExploreRow, b: ExploreRow) => number {
    const base = this.baseComparator();
    return this.sortDir() === defaultSortDir(this.sort())
      ? base
      : (a: ExploreRow, b: ExploreRow): number => base(b, a);
  }

  protected toggleSortDir(): void {
    this.sortDirChange.emit(this.sortDir() === 'desc' ? 'asc' : 'desc');
  }

  private baseComparator(): (a: ExploreRow, b: ExploreRow) => number {
    const byValue = (a: ExploreRow, b: ExploreRow): number =>
      (b.value ?? Number.NEGATIVE_INFINITY) - (a.value ?? Number.NEGATIVE_INFINITY) ||
      a.label.localeCompare(b.label);
    switch (this.sort()) {
      case 'change':
        return (a, b): number => changeRank(b) - changeRank(a) || byValue(a, b);
      case 'count':
        return (a, b): number => b.count - a.count || byValue(a, b);
      case 'name':
        return this.timeBased()
          ? (a, b): number => (a.key ?? '').localeCompare(b.key ?? '', undefined, { numeric: true })
          : (a, b): number => a.label.localeCompare(b.label);
      default:
        return byValue;
    }
  }

  protected onSearch(value: string): void {
    this.searchChange.emit(value);
  }

  protected clearSearch(): void {
    this.searchChange.emit('');
    afterNextRender(
      (): void => this.host.nativeElement.querySelector<HTMLElement>('#results-search')?.focus(),
      { injector: this.injector },
    );
  }

  protected countText(count: number): string {
    return `${count} ${count === 1 ? 'transaction' : 'transactions'}`;
  }

  protected onToggleOther(): void {
    const expanding = !this.expandedOther();
    this.toggleOther.emit();
    afterNextRender(
      (): void => {
        const root: HTMLElement = this.host.nativeElement;
        const target: HTMLElement | null = expanding
          ? (root
              .querySelectorAll<HTMLElement>('[data-row]')
              [TOP_ROWS]?.querySelector<HTMLElement>('button') ?? null)
          : root.querySelector<HTMLElement>('[data-other] button');
        target?.focus();
      },
      { injector: this.injector },
    );
  }

  protected onMenuFocusOut(event: FocusEvent): void {
    const next = event.relatedTarget as Element | null;
    if (next && !(event.currentTarget as Element).contains(next)) this.openMenu.set(null);
  }

  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly injector: Injector = inject(Injector);
  private pressTimer: ReturnType<typeof setTimeout> | null = null;
  private longPressed = false;

  protected toggleMenu(id: string): void {
    if (this.openMenu() === id) {
      this.openMenu.set(null);
      return;
    }
    this.show(id);
  }

  private show(id: string): void {
    this.openMenu.set(id);
    afterNextRender(
      (): void => {
        const root: HTMLElement = this.host.nativeElement;
        const menu: HTMLElement | null = root.querySelector<HTMLElement>('[role="menu"]');
        if (menu) this.place(menu);
        root.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
      },
      { injector: this.injector },
    );
  }

  private place(menu: HTMLElement): void {
    const anchor: DOMRect | undefined = menu.parentElement?.getBoundingClientRect();
    const height: number = menu.getBoundingClientRect().height;
    if (anchor) {
      const fitsBelow: boolean = anchor.bottom + height <= window.innerHeight - EDGE_PX;
      const fitsAbove: boolean = anchor.top - height >= EDGE_PX;
      if (!fitsBelow && fitsAbove) {
        menu.style.top = 'auto';
        menu.style.bottom = '100%';
      } else if (fitsBelow && !fitsAbove) {
        menu.style.bottom = 'auto';
        menu.style.top = '100%';
      }
    }
    const rect: DOMRect = menu.getBoundingClientRect();
    if (rect.left < EDGE_PX) {
      menu.style.translate = `${EDGE_PX - rect.left}px 0`;
    } else if (rect.right > window.innerWidth - EDGE_PX) {
      menu.style.translate = `${window.innerWidth - EDGE_PX - rect.right}px 0`;
    }
  }

  protected onContextMenu(event: Event, id: string): void {
    if (!this.drillable()) return;
    event.preventDefault();
    this.show(id);
  }

  protected onPointerDown(event: Event, id: string): void {
    this.longPressed = false;
    this.cancelPress();
    if (!this.drillable() || (event as PointerEvent).pointerType !== 'touch') return;
    this.pressTimer = setTimeout((): void => {
      this.pressTimer = null;
      this.longPressed = true;
      this.show(id);
    }, LONG_PRESS_MS);
  }

  protected cancelPress(): void {
    if (this.pressTimer !== null) clearTimeout(this.pressTimer);
    this.pressTimer = null;
  }

  protected onMenuKeydown(event: KeyboardEvent): void {
    const menu = event.currentTarget as HTMLElement;
    const items: HTMLElement[] = Array.from(
      menu.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    );
    const at: number = items.indexOf(document.activeElement as HTMLElement);
    let next: number;
    switch (event.key) {
      case 'ArrowDown':
        next = (at + 1) % items.length;
        break;
      case 'ArrowUp':
        next = (at - 1 + items.length) % items.length;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = items.length - 1;
        break;
      case 'Escape': {
        event.stopPropagation();
        const button = menu.closest('[data-menu-root]')?.querySelector<HTMLElement>('[data-menu]');
        this.openMenu.set(null);
        button?.focus();
        return;
      }
      default:
        return;
    }
    event.preventDefault();
    items[next]?.focus();
  }

  protected toneClass(tone: Tone): string {
    return tone === 'bad'
      ? 'text-amber-700 dark:text-amber-400'
      : tone === 'good'
        ? 'text-primary-700 dark:text-primary-400'
        : 'text-muted-color';
  }

  protected act(action: 'drill' | 'filterOnly' | 'openTransactions', row: ExploreRow): void {
    if (this.longPressed) return;
    this.openMenu.set(null);
    this[action].emit(row);
  }

  protected onDocumentPointerDown(): void {
    this.longPressed = false;
  }

  protected onDocumentClick(event: Event): void {
    if (this.longPressed) return;
    if (this.openMenu() && !(event.target as Element | null)?.closest('[data-menu-root]')) {
      this.openMenu.set(null);
    }
  }
}
