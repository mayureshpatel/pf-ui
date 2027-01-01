import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  InputSignal,
  linkedSignal,
  output,
  OutputEmitterRef,
  signal,
  Signal,
  untracked,
  viewChild,
  WritableSignal,
} from '@angular/core';
import { DescriptionGroup, LookAlikeWarning, TransactionDescription } from '@models/merchant.model';
import {
  formatCount,
  isMovingLink,
  sharesNameWord,
  similarLabel,
} from '../../utils/merchant-helpers';
import { MatchPartsPipe } from '@shared/pipes/match-parts.pipe';
import { LinkGuardComponent } from '../link-guard/link-guard.component';

@Component({
  selector: 'app-description-picker',
  standalone: true,
  imports: [NgTemplateOutlet, LinkGuardComponent, MatchPartsPipe],
  templateUrl: './description-picker.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DescriptionPickerComponent {
  readonly targetName: InputSignal<string> = input.required<string>();
  readonly targetId: InputSignal<number | null> = input.required<number | null>();
  readonly groups: InputSignal<DescriptionGroup[]> = input.required<DescriptionGroup[]>();
  readonly totalRecords: InputSignal<number> = input.required<number>();
  readonly loading: InputSignal<boolean> = input<boolean>(false);
  readonly linking: InputSignal<boolean> = input<boolean>(false);
  readonly failed: InputSignal<string[]> = input<string[]>([]);
  readonly initialUnlinkedOnly: InputSignal<boolean> = input<boolean>(false);
  readonly unlinkedLeft: InputSignal<number | null> = input<number | null>(null);
  readonly loadFailed: InputSignal<boolean> = input<boolean>(false);
  readonly backToTarget: InputSignal<boolean> = input<boolean>(true);
  readonly warnings: InputSignal<LookAlikeWarning[]> = input<LookAlikeWarning[]>([]);
  readonly checkFailed: InputSignal<boolean> = input<boolean>(false);
  readonly loadedSearch: InputSignal<string> = input<string>('');

  readonly searchChange: OutputEmitterRef<string> = output<string>();
  readonly unlinkedOnlyChange: OutputEmitterRef<boolean> = output<boolean>();
  readonly showMore: OutputEmitterRef<void> = output<void>();
  readonly link: OutputEmitterRef<string[]> = output<string[]>();
  readonly linkChecked: OutputEmitterRef<string[]> = output<string[]>();
  readonly warningsDismissed: OutputEmitterRef<void> = output<void>();
  readonly back: OutputEmitterRef<void> = output<void>();
  readonly retryLoad: OutputEmitterRef<void> = output<void>();

  readonly unlinkedOnly: WritableSignal<boolean> = linkedSignal((): boolean =>
    this.initialUnlinkedOnly(),
  );
  protected readonly matchClass =
    'rounded-sm bg-amber-100 text-amber-950 dark:bg-amber-500/30 dark:text-amber-50';
  protected readonly cueClass =
    'rounded-full border border-surface-300 px-2 py-0.5 text-xs text-muted-color dark:border-surface-600';
  readonly search: WritableSignal<string> = signal('');
  readonly ticked: WritableSignal<ReadonlySet<string>> = signal<ReadonlySet<string>>(new Set());
  private readonly injector: Injector = inject(Injector);
  private readonly linkButton = viewChild<ElementRef<HTMLButtonElement>>('linkButton');
  private readonly searchField = viewChild<ElementRef<HTMLInputElement>>('searchField');

  readonly pending: WritableSignal<string[]> = signal<string[]>([]);

  readonly tickedCount: Signal<number> = computed((): number => this.ticked().size);
  readonly stale: Signal<boolean> = computed(
    (): boolean => this.loading() || this.search() !== this.loadedSearch(),
  );
  private readonly namesByKey: Signal<ReadonlyMap<string, string>> = computed(
    (): ReadonlyMap<string, string> =>
      new Map(this.groups().map((g: DescriptionGroup): [string, string] => [g.key, g.displayName])),
  );
  readonly canShowMore: Signal<boolean> = computed(
    (): boolean => this.groups().length < this.totalRecords(),
  );
  readonly linkLabel: Signal<string> = computed((): string => {
    if (this.linking()) return 'Linking…';
    const count: number = this.tickedCount();
    if (count === 0) return 'Link descriptions';
    return count === 1 ? 'Link 1 description' : `Link ${count} descriptions`;
  });
  readonly guarding: Signal<boolean> = computed(
    (): boolean => this.checkFailed() || this.warnings().length > 0,
  );
  readonly progressText: Signal<string> = computed((): string => {
    const parts: string[] = [];
    const shown: number = this.groups().length;
    if (shown > 0)
      parts.push(`${formatCount(shown)} of ${formatCount(this.totalRecords())} groups shown`);
    const left: number | null = this.unlinkedLeft();
    if (left !== null) parts.push(`${left} not linked yet`);
    return parts.join(' · ');
  });
  readonly emptyMessage: Signal<string> = computed((): string =>
    this.unlinkedOnly() && this.search().trim() === ''
      ? 'Every description is linked.'
      : 'No descriptions match',
  );

  readonly statusText: Signal<string> = computed((): string => {
    const empty: boolean = this.groups().length === 0;
    if (this.loading()) return empty ? 'Loading descriptions' : '';
    if (this.loadFailed()) return "Couldn't load the descriptions.";
    return empty ? this.emptyMessage() : this.progressText();
  });

  constructor() {
    effect((): void => {
      const failed: string[] = this.failed();
      if (failed.length === 0) return;
      untracked((): void => this.ticked.set(new Set(failed)));
    });
  }

  moving(row: TransactionDescription): boolean {
    return isMovingLink(row, this.targetId());
  }

  alreadyLinkedHere(row: TransactionDescription): boolean {
    return row.merchantId !== null && row.merchantId === this.targetId();
  }

  usage(row: TransactionDescription): string {
    return row.transactionCount === 1 ? '1 transaction' : `${row.transactionCount} transactions`;
  }

  groupUsage(group: DescriptionGroup): string {
    const variants: string =
      group.variantCount === 1 ? '1 description' : `${group.variantCount} descriptions`;
    const uses: string =
      group.transactionCount === 1 ? '1 transaction' : `${group.transactionCount} transactions`;
    return `${variants} · ${uses}`;
  }

  selectable(group: DescriptionGroup): TransactionDescription[] {
    return group.variants.filter(
      (row: TransactionDescription): boolean => !this.alreadyLinkedHere(row),
    );
  }

  similarLabel(group: DescriptionGroup): string {
    return similarLabel(group.similarKeys, this.namesByKey());
  }

  differsFromTarget(group: DescriptionGroup): boolean {
    return (
      this.groupState(group) !== 'none' && !sharesNameWord(group.displayName, this.targetName())
    );
  }

  groupState(group: DescriptionGroup): 'all' | 'some' | 'none' {
    const rows: TransactionDescription[] = this.selectable(group);
    const on: number = rows.filter((row: TransactionDescription): boolean =>
      this.ticked().has(row.description),
    ).length;
    if (on === 0) return 'none';
    return on === rows.length ? 'all' : 'some';
  }

  toggleTick(description: string): void {
    const next: Set<string> = new Set<string>(this.ticked());
    if (next.has(description)) next.delete(description);
    else next.add(description);
    this.setTicks(next);
  }

  toggleGroup(group: DescriptionGroup): void {
    const next: Set<string> = new Set<string>(this.ticked());
    const tick: boolean = this.groupState(group) !== 'all';
    this.selectable(group).forEach((row: TransactionDescription): void => {
      if (tick) next.add(row.description);
      else next.delete(row.description);
    });
    this.setTicks(next);
  }

  onSearch(value: string): void {
    this.search.set(value);
    this.searchChange.emit(value);
  }

  toggleUnlinkedOnly(): void {
    const next = !this.unlinkedOnly();
    this.unlinkedOnly.set(next);
    this.unlinkedOnlyChange.emit(next);
  }

  submit(): void {
    if (this.tickedCount() === 0 || this.linking()) return;
    const descriptions: string[] = [...this.ticked()];
    this.pending.set(descriptions);
    this.link.emit(descriptions);
  }

  onLeaveOut(remaining: string[]): void {
    this.ticked.set(new Set(remaining));
    if (remaining.length === 0) this.dismissGuard();
    else this.linkChecked.emit(remaining);
  }

  onRetry(): void {
    this.retryLoad.emit();
    this.searchField()?.nativeElement.focus();
  }

  dismissGuard(): void {
    this.warningsDismissed.emit();
    afterNextRender(
      (): void => {
        const link: HTMLButtonElement | undefined = this.linkButton()?.nativeElement;
        if (link && !link.disabled) link.focus();
        else this.searchField()?.nativeElement.focus();
      },
      { injector: this.injector },
    );
  }

  private setTicks(next: ReadonlySet<string>): void {
    this.ticked.set(next);
    if (this.guarding()) this.warningsDismissed.emit();
  }
}
