import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  OnInit,
  output,
  OutputEmitterRef,
  Signal,
  signal,
  viewChild,
  viewChildren,
  WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  catchError,
  debounceTime,
  defer,
  finalize,
  Observable,
  of,
  retry,
  Subject,
  Subscription,
} from 'rxjs';
import { SkeletonModule } from 'primeng/skeleton';
import {
  DescriptionGroup,
  DescriptionGroupPage,
  DescriptionLinkCheck,
  LookAlikeWarning,
  Merchant,
  MerchantSuggestion,
  TransactionDescription,
} from '@models/merchant.model';
import { TransactionApiService } from '@features/transactions/services/transaction-api.service';
import { ToastService } from '@core/services/toast.service';
import { MerchantApiService } from '../../services/merchant-api.service';
import {
  LastLink,
  lastLinkOf,
  LinkOutcome,
  linkFailureText,
  linkInBatches,
  reportLinkAfterLeaving,
  reportUndoAfterLeaving,
  UndoOutcome,
  undoLink,
  warnedDescriptions,
} from '../../utils/link-helpers';
import { chunk, formatCount, similarLabel } from '../../utils/merchant-helpers';
import { LinkGuardComponent } from '../link-guard/link-guard.component';
import { LinkResultComponent } from '../link-result/link-result.component';
import { MerchantComboboxComponent } from '../merchant-combobox/merchant-combobox.component';
import { RuleOfferComponent, RuleOfferMemory } from '../rule-offer/rule-offer.component';

export const GROUP_PAGE_SIZE = 25;
const SUGGESTION_LIMIT = 5;
const SUGGESTION_BATCH = 100;
const SEARCH_DEBOUNCE_MS = 300;

export interface CreateForGroup {
  key: string;
  name: string;
}

export interface RuleOffer {
  key: string;
  merchant: Merchant;
  descriptions: string[];
  anchorKey: string | null;
  nextKey: string | null;
  memory?: RuleOfferMemory;
}

interface Shortcut {
  keys: { label: string; name: string }[];
  action: string;
}

interface AfterRemoval {
  anchorKey: string | null;
  nextKey: string | null;
}

interface PendingGuard {
  key: string;
  merchant: Merchant;
  descriptions: string[];
  warnings: LookAlikeWarning[];
  checkFailed: boolean;
}

@Component({
  selector: 'app-unlinked-groups',
  standalone: true,
  imports: [
    NgTemplateOutlet,
    SkeletonModule,
    MerchantComboboxComponent,
    LinkGuardComponent,
    LinkResultComponent,
    RuleOfferComponent,
  ],
  templateUrl: './unlinked-groups.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UnlinkedGroupsComponent implements OnInit {
  private readonly transactionApi: TransactionApiService = inject(TransactionApiService);
  private readonly merchantApi: MerchantApiService = inject(MerchantApiService);
  private readonly toast: ToastService = inject(ToastService);
  private readonly destroyRef: DestroyRef = inject(DestroyRef);
  private readonly injector: Injector = inject(Injector);

  readonly linked: OutputEmitterRef<void> = output<void>();
  readonly unlinkedCountChange: OutputEmitterRef<number> = output<number>();
  readonly createMerchant: OutputEmitterRef<CreateForGroup> = output<CreateForGroup>();

  readonly groups: WritableSignal<DescriptionGroup[]> = signal([]);
  readonly total: WritableSignal<number> = signal(0);
  readonly search: WritableSignal<string> = signal('');
  readonly loading: WritableSignal<boolean> = signal(false);
  readonly loadFailed: WritableSignal<boolean> = signal(false);
  readonly loadedOnce: WritableSignal<boolean> = signal(false);
  readonly dataSearch: WritableSignal<string> = signal('');
  readonly expanded: WritableSignal<ReadonlySet<string>> = signal<ReadonlySet<string>>(new Set());
  readonly unticked: WritableSignal<ReadonlyMap<string, ReadonlySet<string>>> = signal(new Map());
  readonly suggestions: WritableSignal<ReadonlyMap<string, Merchant[]>> = signal(new Map());
  readonly linking: WritableSignal<ReadonlySet<string>> = signal<ReadonlySet<string>>(new Set());
  readonly guard: WritableSignal<PendingGuard | null> = signal<PendingGuard | null>(null);
  readonly lastLink: WritableSignal<LastLink | null> = signal<LastLink | null>(null);
  readonly undoing: WritableSignal<boolean> = signal(false);
  readonly undone: WritableSignal<UndoOutcome | null> = signal<UndoOutcome | null>(null);
  readonly offer: WritableSignal<RuleOffer | null> = signal<RuleOffer | null>(null);
  readonly activeKey: WritableSignal<string | null> = signal<string | null>(null);

  readonly canShowMore: Signal<boolean> = computed(
    (): boolean => this.groups().length < this.total(),
  );
  readonly progressText: Signal<string> = computed((): string => {
    const shown: number = this.groups().length;
    const parts: string[] = [
      shown === 1
        ? `1 of ${formatCount(this.total())} groups shown`
        : `${formatCount(shown)} of ${formatCount(this.total())} groups shown`,
    ];
    const left: number | null = this.unlinkedLeft();
    if (left !== null) parts.push(`${formatCount(left)} not linked yet`);
    const linked: number = this.linkedThisVisit();
    if (linked > 0) parts.push(`${formatCount(linked)} linked this visit`);
    return parts.join(' · ');
  });
  readonly linkedThisVisit: WritableSignal<number> = signal(0);
  private readonly unlinkedLeft: WritableSignal<number | null> = signal<number | null>(null);
  protected readonly kbdClass =
    'rounded border border-surface-300 bg-surface-0 px-1.5 font-mono text-xs leading-5 text-surface-700 dark:border-surface-600 dark:bg-surface-900 dark:text-surface-200';
  protected readonly shortcuts: readonly Shortcut[] = [
    {
      keys: [
        { label: '↑', name: 'Up' },
        { label: '↓', name: 'Down' },
      ],
      action: 'move',
    },
    { keys: [{ label: '→', name: 'Right' }], action: 'show descriptions' },
    { keys: [{ label: 'A–Z', name: 'Type' }], action: 'choose a merchant' },
    { keys: [{ label: 'Enter', name: 'Enter' }], action: 'link' },
    { keys: [{ label: '−word', name: 'Minus word' }], action: 'leave out' },
  ];
  readonly statusText: Signal<string> = computed((): string => {
    if (!this.loadedOnce() && !this.loadFailed()) return 'Loading descriptions';
    if (this.loadFailed() && !this.loading()) return "Couldn't load the descriptions.";
    const linkingKey: string | undefined = this.linking().values().next().value;
    if (linkingKey !== undefined) {
      return `Linking ${this.namesByKey().get(linkingKey) ?? 'descriptions'}…`;
    }
    if (this.groups().length === 0) {
      if (this.loading()) return 'Loading descriptions';
      return this.dataSearch() === ''
        ? 'Every description is linked'
        : 'No unlinked descriptions match';
    }
    return this.progressText();
  });
  private readonly namesByKey: Signal<ReadonlyMap<string, string>> = computed(
    (): ReadonlyMap<string, string> =>
      new Map(this.groups().map((g: DescriptionGroup): [string, string] => [g.key, g.displayName])),
  );

  private readonly rows = viewChildren<ElementRef<HTMLElement>>('row');
  private readonly comboboxes = viewChildren(MerchantComboboxComponent);
  private readonly offerCard = viewChild(RuleOfferComponent);
  private readonly searchField = viewChild<ElementRef<HTMLInputElement>>('searchField');

  private size: number = GROUP_PAGE_SIZE;
  private unlinkedCount = 0;
  private loadSubscription: Subscription | null = null;
  private loadRun = 0;
  private readonly lastClicked = new Map<string, number>();
  private readonly search$: Subject<string> = new Subject<string>();

  constructor() {
    this.search$
      .pipe(debounceTime(SEARCH_DEBOUNCE_MS), takeUntilDestroyed(this.destroyRef))
      .subscribe((): void => {
        this.size = GROUP_PAGE_SIZE;
        this.load();
      });
  }

  ngOnInit(): void {
    this.load();
  }

  retry(): void {
    this.load();
    this.searchField()?.nativeElement.focus();
  }

  load(): void {
    this.loadSubscription?.unsubscribe();
    const run: number = ++this.loadRun;
    const term: string = this.search().trim();
    this.loading.set(true);
    this.loadFailed.set(false);
    this.loadSubscription = this.transactionApi
      .getDescriptionGroups({ search: term, unlinkedOnly: true, page: 0, size: this.size })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => {
          if (run === this.loadRun) this.loading.set(false);
        }),
      )
      .subscribe({
        next: (page: DescriptionGroupPage): void => {
          this.groups.set(page.content);
          this.total.set(page.page.totalElements);
          this.dataSearch.set(term);
          this.loadedOnce.set(true);
          this.unlinkedCount = page.unlinkedDescriptionCount;
          this.unlinkedLeft.set(this.unlinkedCount);
          this.unlinkedCountChange.emit(this.unlinkedCount);
          const active: string | null = this.activeKey();
          if (!page.content.some((g: DescriptionGroup): boolean => g.key === active)) {
            this.activeKey.set(page.content[0]?.key ?? null);
          }
          this.loadSuggestions(page.content);
        },
        error: (err: unknown): void => {
          console.error('Failed to load description groups:', err);
          if (run === this.loadRun) this.loadFailed.set(true);
        },
      });
  }

  onSearch(value: string): void {
    this.search.set(value);
    this.search$.next(value);
  }

  showMore(): void {
    if (this.loading() || !this.canShowMore()) return;
    this.size = this.groups().length + GROUP_PAGE_SIZE;
    this.load();
  }

  isExpanded(group: DescriptionGroup): boolean {
    return this.expanded().has(group.key);
  }

  setExpanded(group: DescriptionGroup, open: boolean): void {
    const next: Set<string> = new Set<string>(this.expanded());
    if (open) next.add(group.key);
    else next.delete(group.key);
    this.expanded.set(next);
  }

  isTicked(group: DescriptionGroup, variant: TransactionDescription): boolean {
    return !this.unticked().get(group.key)?.has(variant.description);
  }

  tickedVariants(group: DescriptionGroup): TransactionDescription[] {
    return group.variants.filter((v: TransactionDescription): boolean => this.isTicked(group, v));
  }

  onVariantClick(group: DescriptionGroup, index: number, event: MouseEvent): void {
    if (this.guardFor(group)) this.guard.set(null);
    const variant: TransactionDescription = group.variants[index];
    const tick = !this.isTicked(group, variant);
    const last: number | undefined = this.lastClicked.get(group.key);
    const [from, to] =
      event.shiftKey && last !== undefined
        ? [Math.min(last, index), Math.max(last, index)]
        : [index, index];
    const off: Set<string> = new Set<string>(this.unticked().get(group.key) ?? []);
    group.variants.slice(from, to + 1).forEach((v: TransactionDescription): void => {
      if (tick) off.delete(v.description);
      else off.add(v.description);
    });
    this.lastClicked.set(group.key, index);
    this.setUnticked(group.key, off);
  }

  onVariantLabelClick(group: DescriptionGroup, index: number, event: MouseEvent): void {
    const box: HTMLInputElement | null = (event.currentTarget as HTMLElement).querySelector(
      'input',
    );
    if (!box || event.target === box) return;
    event.preventDefault();
    if (box.disabled) return;
    this.onVariantClick(group, index, event);
    box.focus();
  }

  onVariantMousedown(event: MouseEvent): void {
    if (event.shiftKey) event.preventDefault();
  }

  suggestionsFor(group: DescriptionGroup): Merchant[] {
    return this.suggestions().get(group.displayName) ?? [];
  }

  similarLabel(group: DescriptionGroup): string {
    return similarLabel(group.similarKeys, this.namesByKey());
  }

  similarNames(group: DescriptionGroup): string {
    return group.similarKeys
      .map((key: string): string => this.namesByKey().get(key) ?? key)
      .join(', ');
  }

  isLinking(group: DescriptionGroup): boolean {
    return this.linking().has(group.key);
  }

  usage(count: number): string {
    return count === 1 ? '1 transaction' : `${count} transactions`;
  }

  variantsLabel(count: number): string {
    return count === 1 ? '1 variant' : `${count} variants`;
  }

  comboId(index: number): string {
    return `unlinked-merchant-${index}`;
  }

  onRowKeydown(event: KeyboardEvent, index: number): void {
    if (event.target !== event.currentTarget) return;
    const group: DescriptionGroup = this.groups()[index];
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        this.focusRow(Math.min(index + 1, this.groups().length - 1));
        return;
      case 'ArrowUp':
        event.preventDefault();
        this.focusRow(Math.max(index - 1, 0));
        return;
      case 'Home':
        event.preventDefault();
        this.focusRow(0);
        return;
      case 'End':
        event.preventDefault();
        this.focusRow(this.groups().length - 1);
        return;
      case 'ArrowRight':
        event.preventDefault();
        this.setExpanded(group, true);
        return;
      case 'ArrowLeft':
        event.preventDefault();
        this.setExpanded(group, false);
        return;
      case 'Enter':
        event.preventDefault();
        this.comboboxes()[index]?.focus();
        return;
    }
    if (
      event.key.length === 1 &&
      event.key !== ' ' &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      event.preventDefault();
      this.comboboxes()[index]?.focus(event.key);
    }
  }

  focusRow(index: number): void {
    const group: DescriptionGroup | undefined = this.groups()[index];
    if (!group) return;
    this.activeKey.set(group.key);
    this.rows()[index]?.nativeElement.focus();
  }

  offerAfter(group: DescriptionGroup | null): boolean {
    const offer: RuleOffer | null = this.offer();
    if (!offer) return false;
    const anchored: boolean =
      offer.anchorKey !== null &&
      this.groups().some((g: DescriptionGroup): boolean => g.key === offer.anchorKey);
    return group === null ? !anchored : anchored && offer.anchorKey === group.key;
  }

  closeOffer(created: boolean): void {
    const offer: RuleOffer | null = this.offer();
    if (!offer) return;
    this.offer.set(null);
    if (created) this.linked.emit();
    const index: number = this.groups().findIndex(
      (g: DescriptionGroup): boolean => g.key === offer.nextKey,
    );
    afterNextRender(
      { read: (): void => this.focusRow(index >= 0 ? index : 0) },
      { injector: this.injector },
    );
  }

  backToRow(group: DescriptionGroup): void {
    const index: number = this.groups().indexOf(group);
    if (index >= 0) this.focusRow(index);
  }

  onCreate(group: DescriptionGroup, name: string): void {
    this.createMerchant.emit({ key: group.key, name });
  }

  merchantCreated(key: string, merchant: Merchant): void {
    const group: DescriptionGroup | undefined = this.groups().find(
      (g: DescriptionGroup): boolean => g.key === key,
    );
    if (!group) return;
    const next = new Map<string, Merchant[]>(this.suggestions());
    next.set(group.displayName, [merchant, ...this.suggestionsFor(group)]);
    this.suggestions.set(next);
    this.loadSuggestions(
      this.groups().filter((g: DescriptionGroup): boolean => g.displayName !== group.displayName),
      true,
    );
    afterNextRender(
      (): void => {
        const index: number = this.groups().indexOf(group);
        if (index < 0) return;
        this.activeKey.set(group.key);
        this.comboboxes()[index]?.offer(merchant);
      },
      { injector: this.injector },
    );
  }

  linkGroup(group: DescriptionGroup, merchant: Merchant): void {
    if (this.isLinking(group) || this.undoing()) return;
    const descriptions: string[] = this.tickedVariants(group).map(
      (v: TransactionDescription): string => v.description,
    );
    if (descriptions.length === 0) {
      this.toast.error('Tick at least one description to link.');
      return;
    }
    this.guard.set(null);
    this.offer.set(null);
    this.setLinking(group.key, true);
    this.merchantApi
      .checkDescriptionLinks(merchant.id, descriptions)
      .pipe(
        catchError((): Observable<DescriptionLinkCheck | null> => of(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((check: DescriptionLinkCheck | null): void => {
        if (!check || check.warnings.length > 0) {
          this.setLinking(group.key, false);
          this.guard.set({
            key: group.key,
            merchant,
            descriptions,
            warnings: check?.warnings ?? [],
            checkFailed: !check,
          });
          return;
        }
        this.send(group, merchant, descriptions);
      });
  }

  guardFor(group: DescriptionGroup): PendingGuard | null {
    const guard: PendingGuard | null = this.guard();
    return guard?.key === group.key ? guard : null;
  }

  onGuardLeaveOut(group: DescriptionGroup, remaining: string[]): void {
    const guard: PendingGuard | null = this.guardFor(group);
    if (!guard) return;
    const off: Set<string> = new Set<string>(this.unticked().get(group.key) ?? []);
    warnedDescriptions(guard.warnings).forEach((d: string): void => {
      off.add(d);
    });
    this.setUnticked(group.key, off);
    this.guard.set(null);
    if (remaining.length === 0) {
      this.backToRow(group);
      return;
    }
    this.send(group, guard.merchant, remaining);
  }

  onGuardAnyway(group: DescriptionGroup, descriptions: string[]): void {
    const guard: PendingGuard | null = this.guardFor(group);
    if (!guard) return;
    this.guard.set(null);
    this.send(group, guard.merchant, descriptions);
  }

  onGuardDismiss(group: DescriptionGroup): void {
    this.guard.set(null);
    this.backToRow(group);
  }

  undoLastLink(): void {
    const last: LastLink | null = this.lastLink();
    const previous: UndoOutcome | null = this.undone();
    if (!last || this.undoing() || (previous && !previous.failed)) return;
    this.offer.set(null);
    this.undoing.set(true);
    undoLink(this.merchantApi, last, previous)
      .pipe(finalize((): void => this.undoing.set(false)))
      .subscribe((outcome: UndoOutcome): void => {
        if (this.destroyRef.destroyed) {
          reportUndoAfterLeaving(this.toast, this.merchantApi, last, outcome);
          return;
        }
        if (this.lastLink() === last) this.undone.set(outcome);
        const undoneNow: number = outcome.linksRestored - (previous?.linksRestored ?? 0);
        this.linkedThisVisit.update((n: number): number => Math.max(n - undoneNow, 0));
        this.linked.emit();
        this.load();
      });
  }

  dismissLastLink(): void {
    this.lastLink.set(null);
    this.undone.set(null);
  }

  private send(group: DescriptionGroup, merchant: Merchant, descriptions: string[]): void {
    this.setLinking(group.key, true);
    const focusAtStart: Element | null = document.activeElement;
    linkInBatches(this.merchantApi, merchant.id, descriptions)
      .pipe(finalize((): void => this.setLinking(group.key, false)))
      .subscribe((outcomes: LinkOutcome[]): void => {
        if (this.destroyRef.destroyed) {
          reportLinkAfterLeaving(this.toast, this.merchantApi, merchant.name, outcomes);
          return;
        }
        this.afterLink(group, merchant, outcomes, focusAtStart);
      });
  }

  private afterLink(
    group: DescriptionGroup,
    merchant: Merchant,
    outcomes: LinkOutcome[],
    focusAtStart: Element | null,
  ): void {
    const done = new Set<string>(
      outcomes.filter((o: LinkOutcome): boolean => o.ok).flatMap((o: LinkOutcome) => o.items),
    );

    if (done.size > 0) {
      this.linked.emit();
      const after: AfterRemoval | null = this.removeVariants(group, done);
      if (this.loading()) this.load();
      if (after) this.offerRule(group, merchant, [...done], after, focusAtStart);
    }
    const finished: LastLink | null = lastLinkOf(merchant.name, outcomes);
    if (finished) {
      this.lastLink.set(finished);
      this.undone.set(null);
    }
    const failure: string | null = linkFailureText(outcomes);
    if (failure !== null) this.toast.error(failure);
  }

  private offerRule(
    group: DescriptionGroup,
    merchant: Merchant,
    descriptions: string[],
    after: AfterRemoval,
    focusAtStart: Element | null,
  ): void {
    this.offer.set({
      key: group.key,
      merchant,
      descriptions,
      anchorKey: after.anchorKey,
      nextKey: after.nextKey,
      memory: {},
    });
    afterNextRender(
      (): void => {
        if (!this.mayMoveFocus(focusAtStart)) return;
        this.offerCard()?.focus();
      },
      { injector: this.injector },
    );
  }

  private removeVariants(group: DescriptionGroup, done: ReadonlySet<string>): AfterRemoval | null {
    const list: DescriptionGroup[] = this.groups();
    const index: number = list.findIndex((g: DescriptionGroup): boolean => g.key === group.key);
    if (index < 0) return null;
    const current: DescriptionGroup = list[index];
    const left: TransactionDescription[] = current.variants.filter(
      (v: TransactionDescription): boolean => !done.has(v.description),
    );
    this.lastClicked.delete(group.key);
    this.unlinkedCount = Math.max(this.unlinkedCount - done.size, 0);
    this.unlinkedLeft.set(this.unlinkedCount);
    this.linkedThisVisit.update((n: number): number => n + done.size);
    this.unlinkedCountChange.emit(this.unlinkedCount);

    if (left.length > 0) {
      const next: DescriptionGroup[] = [...list];
      next[index] = {
        ...current,
        variants: left,
        variantCount: left.length,
        transactionCount: left.reduce(
          (n: number, v: TransactionDescription) => n + v.transactionCount,
          0,
        ),
      };
      this.groups.set(next);
      return {
        anchorKey: current.key,
        nextKey: list[index + 1]?.key ?? current.key,
      };
    }

    const next: DescriptionGroup[] = list.filter((_, i: number): boolean => i !== index);
    this.groups.set(next);
    this.total.update((t: number): number => Math.max(t - 1, 0));
    this.expanded.update((keys: ReadonlySet<string>): ReadonlySet<string> => {
      const copy = new Set<string>(keys);
      copy.delete(group.key);
      return copy;
    });
    const following: DescriptionGroup | undefined = next[index] ?? next[index - 1];
    this.activeKey.set(following?.key ?? null);
    return {
      anchorKey: next[index - 1]?.key ?? null,
      nextKey: following?.key ?? null,
    };
  }

  private mayMoveFocus(focusAtStart: Element | null): boolean {
    const now: Element | null = document.activeElement;
    return now === focusAtStart || now === null || now === document.body;
  }

  private suggestionRun = 0;
  private readonly suggestionRuns = new Map<string, number>();

  private loadSuggestions(groups: DescriptionGroup[], refresh = false): void {
    const known: ReadonlyMap<string, Merchant[]> = this.suggestions();
    const names: string[] = [
      ...new Set(groups.map((g: DescriptionGroup): string => g.displayName)),
    ].filter((name: string): boolean => refresh || !known.has(name));
    chunk(names, SUGGESTION_BATCH).forEach((batch: string[]): void => {
      const run: number = ++this.suggestionRun;
      batch.forEach((name: string): void => {
        this.suggestionRuns.set(name, run);
      });
      defer((): Observable<MerchantSuggestion[]> =>
        this.merchantApi.suggestMerchants(batch, SUGGESTION_LIMIT),
      )
        .pipe(retry(1), takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (found: MerchantSuggestion[]): void => {
            const next = new Map<string, Merchant[]>(this.suggestions());
            found
              .filter((s: MerchantSuggestion): boolean => this.suggestionRuns.get(s.name) === run)
              .forEach((s: MerchantSuggestion): void => {
                next.set(s.name, s.merchants);
              });
            this.suggestions.set(next);
          },
          error: (err: unknown): void => console.error('Failed to load merchant suggestions:', err),
        });
    });
  }

  private setUnticked(key: string, off: ReadonlySet<string>): void {
    const next = new Map<string, ReadonlySet<string>>(this.unticked());
    next.set(key, off);
    this.unticked.set(next);
  }

  private setLinking(key: string, on: boolean): void {
    const next = new Set<string>(this.linking());
    if (on) next.add(key);
    else next.delete(key);
    this.linking.set(next);
  }
}
