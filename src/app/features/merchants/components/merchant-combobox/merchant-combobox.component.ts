import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  InputSignal,
  output,
  OutputEmitterRef,
  Signal,
  signal,
  viewChild,
  WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, debounceTime, map, of, Subject, switchMap } from 'rxjs';
import { Merchant } from '@models/merchant.model';
import {
  merchantOptions,
  NEW_MERCHANT_ID,
} from '@features/settings/merchant-rules/utils/merchant-options';
import { MerchantApiService } from '../../services/merchant-api.service';
import { locationLabel, NO_LOCATION } from '../../utils/merchant-helpers';

const SEARCH_DEBOUNCE_MS = 250;

function fit(name: string, typed: string): number {
  const lower: string = name.toLowerCase();
  if (lower.startsWith(typed)) return 0;
  return lower.split(/[^\p{L}\p{N}]+/u).some((word: string): boolean => word.startsWith(typed))
    ? 1
    : 2;
}

export function byFit(merchants: Merchant[], typed: string): Merchant[] {
  const term: string = typed.trim().toLowerCase();
  return merchants
    .map((m: Merchant, i: number) => ({ m, i, f: fit(m.name, term) }))
    .sort((a, b): number => a.f - b.f || a.i - b.i)
    .map(({ m }): Merchant => m);
}
const SEARCH_SIZE = 50;
const SHOWN_RESULTS = 8;

@Component({
  selector: 'app-merchant-combobox',
  standalone: true,
  templateUrl: './merchant-combobox.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MerchantComboboxComponent {
  private readonly merchantApi: MerchantApiService = inject(MerchantApiService);
  private readonly destroyRef: DestroyRef = inject(DestroyRef);

  readonly comboId: InputSignal<string> = input.required<string>();
  readonly label: InputSignal<string> = input.required<string>();
  readonly suggestions: InputSignal<Merchant[]> = input<Merchant[]>([]);
  readonly createName: InputSignal<string> = input<string>('');
  readonly disabled: InputSignal<boolean> = input<boolean>(false);

  readonly pick: OutputEmitterRef<Merchant> = output<Merchant>();
  readonly create: OutputEmitterRef<string> = output<string>();
  readonly escape: OutputEmitterRef<void> = output<void>();

  readonly text: WritableSignal<string> = signal('');
  readonly open: WritableSignal<boolean> = signal(false);
  readonly active: WritableSignal<number> = signal(0);
  private readonly results: WritableSignal<Merchant[] | null> = signal<Merchant[] | null>(null);

  readonly options: Signal<Merchant[]> = computed((): Merchant[] => {
    const typed: string = this.text().trim();
    if (typed === '') return merchantOptions(this.suggestions(), this.createName(), true);
    const found: Merchant[] =
      this.results() ??
      this.suggestions().filter((m: Merchant): boolean =>
        m.name.toLowerCase().includes(typed.toLowerCase()),
      );
    return merchantOptions(byFit(found, typed).slice(0, SHOWN_RESULTS), typed, true);
  });
  readonly activeId: Signal<string | null> = computed((): string | null =>
    this.open() && this.options().length > 0 ? this.optionId(this.active()) : null,
  );

  private readonly input = viewChild.required<ElementRef<HTMLInputElement>>('field');
  private readonly search$: Subject<string> = new Subject<string>();

  readonly newMerchantId: number = NEW_MERCHANT_ID;

  constructor() {
    this.search$
      .pipe(
        debounceTime(SEARCH_DEBOUNCE_MS),
        switchMap((term: string) =>
          term === ''
            ? of(null)
            : this.merchantApi.getMerchants(term, { page: 0, size: SEARCH_SIZE }).pipe(
                map((page): Merchant[] => page.content),
                catchError(() => of(null)),
              ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((found: Merchant[] | null): void => {
        this.results.set(found);
        this.active.set(0);
      });
  }

  listId(): string {
    return `${this.comboId()}-list`;
  }

  optionId(index: number): string {
    return `${this.comboId()}-option-${index}`;
  }

  location(merchant: Merchant): string | null {
    const label: string = locationLabel(merchant);
    return label === NO_LOCATION ? null : label;
  }

  focus(typed = ''): void {
    if (typed !== '') this.setText(typed);
    this.input().nativeElement.focus();
    this.openList();
  }

  offer(merchant: Merchant): void {
    this.text.set(merchant.name);
    this.results.set([merchant]);
    this.input().nativeElement.focus();
    this.openList();
  }

  onInput(value: string): void {
    this.setText(value);
    this.openList();
  }

  onKeydown(event: KeyboardEvent): void {
    const count: number = this.options().length;
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        if (!this.open()) this.openList();
        else this.active.set(Math.min(this.active() + 1, count - 1));
        return;
      case 'ArrowUp':
        event.preventDefault();
        this.active.set(Math.max(this.active() - 1, 0));
        return;
      case 'Enter': {
        event.preventDefault();
        const option: Merchant | undefined = this.options()[this.active()];
        if (this.open() && option) this.commit(option);
        else this.openList();
        return;
      }
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        this.close();
        this.escape.emit();
        return;
      case 'Tab':
        this.close();
        return;
    }
  }

  commit(option: Merchant): void {
    if (this.disabled()) return;
    this.close();
    this.setText('');
    if (option.id === NEW_MERCHANT_ID) this.create.emit(option.name);
    else this.pick.emit(option);
  }

  close(): void {
    this.open.set(false);
  }

  private openList(): void {
    if (this.disabled()) return;
    this.active.set(0);
    this.open.set(true);
  }

  private setText(value: string): void {
    this.text.set(value);
    this.results.set(null);
    this.active.set(0);
    this.search$.next(value.trim());
  }
}
