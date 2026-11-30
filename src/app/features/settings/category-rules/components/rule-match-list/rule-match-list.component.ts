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
  output,
  OutputEmitterRef,
  signal,
  Signal,
  viewChild,
  WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import {
  catchError,
  defer,
  distinctUntilChanged,
  map,
  merge,
  Observable,
  of,
  Subject,
  switchMap,
  tap,
  timer,
} from 'rxjs';
import { FormatCurrencyPipe } from '@shared/pipes/format-currency.pipe';
import { ruleKeywordsText } from '../../../utils/settings-helpers';
import { fromLocalDateString } from '@shared/utils/transaction.utils';
import { RuleDraft } from '@models/category-rule.model';
import { Transaction } from '@models/transaction.model';
import {
  MatchPreviewData,
  MatchRowData,
  MatchListLabels,
  MatchRuleRef,
  RULE_MATCH_CONFIG,
  RuleMatchConfig,
} from './rule-match-config';

const DEBOUNCE_MS = 300;

const CALENDAR_DATE = /^\d{4}-\d{2}-\d{2}$/;

interface Trigger {
  draft: RuleDraft | null;
  debounce: boolean;
}

type Outcome = { kind: 'idle' } | { kind: 'ok'; preview: MatchPreviewData } | { kind: 'error' };

interface MatchRowView {
  row: MatchRowData;
  date: Date | null;
  winner: MatchRuleRef | null;
  alsoMatches: MatchRuleRef[];
}

interface MatchGroupView {
  key: 'set' | 'change' | 'keep';
  title: string;
  total: number;
  rows: MatchRowView[];
  ids: number[];
}

interface ContextRowView {
  id: number;
  date: Date | null;
  description: string;
  amount: number;
}

function calendarDate(iso: string | null | undefined): Date | null {
  if (typeof iso !== 'string') return null;
  const day: string = iso.substring(0, 10);
  if (!CALENDAR_DATE.test(day)) return null;
  const date: Date = fromLocalDateString(day);
  const [year, month, dayOfMonth] = day.split('-').map(Number);
  const valid: boolean =
    !Number.isNaN(date.getTime()) &&
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === dayOfMonth;
  return valid ? date : null;
}

function activeDraft(draft: RuleDraft | null): RuleDraft | null {
  if (!draft) return null;
  const keywords: string[] = draft.keywords.map((k) => k.trim()).filter((k) => k.length > 0);
  return keywords.length === 0 ? null : { ...draft, keywords };
}

function sameDraft(a: RuleDraft | null, b: RuleDraft | null): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

@Component({
  selector: 'app-rule-match-list',
  imports: [DatePipe, FormatCurrencyPipe, NgTemplateOutlet],
  templateUrl: './rule-match-list.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RuleMatchListComponent {
  private readonly injectedConfig: RuleMatchConfig = inject(RULE_MATCH_CONFIG);
  readonly matchConfig: InputSignal<RuleMatchConfig | null> = input<RuleMatchConfig | null>(null);
  private readonly config: Signal<RuleMatchConfig> = computed(
    (): RuleMatchConfig => this.matchConfig() ?? this.injectedConfig,
  );
  protected readonly labels: Signal<MatchListLabels> = computed(
    (): MatchListLabels => this.config().labels,
  );
  private readonly injector: Injector = inject(Injector);

  readonly draft: InputSignal<RuleDraft | null> = input<RuleDraft | null>(null);
  readonly context: InputSignal<Transaction[]> = input<Transaction[]>([]);
  readonly selectable: InputSignal<boolean> = input<boolean>(false);
  readonly becomes: InputSignal<string | null> = input<string | null>(null);
  readonly selectionChange: OutputEmitterRef<number[]> = output<number[]>();
  readonly invalid: InputSignal<boolean> = input<boolean>(false);

  protected readonly preview: WritableSignal<MatchPreviewData | null> = signal(null);
  protected readonly loading: WritableSignal<boolean> = signal(false);
  protected readonly failed: WritableSignal<boolean> = signal(false);
  protected readonly heldHeight: WritableSignal<number | null> = signal<number | null>(null);

  private readonly active: Signal<RuleDraft | null> = computed(() => activeDraft(this.draft()), {
    equal: sameDraft,
  });
  protected readonly hasKeyword: Signal<boolean> = computed(() => this.active() !== null);
  private readonly retry$: Subject<void> = new Subject<void>();
  private readonly retryButton: Signal<ElementRef<HTMLButtonElement> | undefined> =
    viewChild<ElementRef<HTMLButtonElement>>('retryButton');
  private readonly region: Signal<ElementRef<HTMLElement> | undefined> =
    viewChild<ElementRef<HTMLElement>>('region');
  private retryHadFocus = false;

  protected readonly contextRows: Signal<ContextRowView[]> = computed(() =>
    this.context().map((t) => ({
      id: t.id,
      date: calendarDate(t.date),
      description: t.description,
      amount: t.amount,
    })),
  );

  protected readonly rows: Signal<MatchRowView[]> = computed(() =>
    (this.preview()?.rows ?? []).map((row) => ({
      row,
      date: calendarDate(row.date),
      winner: row.winner,
      alsoMatches: row.alsoMatches,
    })),
  );

  private readonly tickState: WritableSignal<ReadonlyMap<number, boolean>> = signal(new Map());

  protected readonly groups: Signal<MatchGroupView[]> = computed((): MatchGroupView[] => {
    const p: MatchPreviewData | null = this.preview();
    if (!p) return [];
    const all: MatchRowView[] = this.rows();
    const listed = (verdicts: string[]): MatchRowView[] =>
      all.filter((item: MatchRowView): boolean => verdicts.includes(item.row.verdict));
    const set: MatchRowView[] = listed(['WILL_APPLY']);
    const unique = (ids: number[]): number[] => Array.from(new Set(ids));
    const groups: MatchGroupView[] = [
      {
        key: 'set',
        title: this.labels().groupSet,
        total: p.willApplyCount,
        rows: set,
        ids: unique([...set.map((i) => i.row.transactionId), ...p.willApplyIds]),
      },
      {
        key: 'change',
        title: this.labels().groupChange,
        total: p.alreadySetCount,
        rows: listed(['ALREADY_SET']),
        ids: listed(['ALREADY_SET']).map((i) => i.row.transactionId),
      },
      {
        key: 'keep',
        title: this.labels().groupKeep,
        total: p.losesToOtherRuleCount + p.linkedCount,
        rows: listed(['LOSES_TO_OTHER_RULE', 'LINKED']),
        ids: listed(['LOSES_TO_OTHER_RULE', 'LINKED']).map((i) => i.row.transactionId),
      },
    ];
    return groups.filter((g: MatchGroupView): boolean => g.total > 0);
  });

  protected readonly ticked: Signal<number[]> = computed((): number[] => {
    const state: ReadonlyMap<number, boolean> = this.tickState();
    return this.groups()
      .flatMap((g: MatchGroupView): number[] => g.ids)
      .filter((id: number): boolean => state.get(id) === true);
  });

  protected readonly moreCount: Signal<number> = computed(() => {
    const p: MatchPreviewData | null = this.preview();
    return p && p.truncated ? Math.max(0, p.totalMatches - p.rows.length) : 0;
  });

  protected readonly unopposedCount: Signal<number | null> = computed(() => {
    const p: MatchPreviewData | null = this.preview();
    if (!p || p.truncated) return null;
    return p.rows.filter((r) => r.verdict === 'WILL_APPLY' && r.alsoMatches.length === 0).length;
  });

  constructor() {
    effect((): void => {
      const ids: number[] = this.ticked();
      if (this.selectable()) {
        this.selectionChange.emit(ids);
      }
    });

    const drafts$: Observable<Trigger> = toObservable(this.active).pipe(
      distinctUntilChanged(sameDraft),
      tap((): void => {
        this.holdHeight();
        this.failed.set(false);
        this.retryHadFocus = false;
      }),
      map((draft) => ({ draft, debounce: true })),
    );
    const retries$: Observable<Trigger> = this.retry$.pipe(
      map(() => ({ draft: this.active(), debounce: false })),
    );

    merge(drafts$, retries$)
      .pipe(
        switchMap((trigger: Trigger) => this.fetch(trigger)),
        takeUntilDestroyed(),
      )
      .subscribe((outcome: Outcome) => this.settle(outcome));
  }

  protected retry(): void {
    if (this.loading()) return;
    this.retryHadFocus = document.activeElement === this.retryButton()?.nativeElement;
    this.retry$.next();
  }

  protected keywordsText(ruleRef: MatchRuleRef): string {
    return ruleKeywordsText(ruleRef.keywords);
  }

  protected isTicked(id: number): boolean {
    return this.tickState().get(id) === true;
  }

  protected toggleRow(id: number): void {
    this.tickState.update((state: ReadonlyMap<number, boolean>) =>
      new Map(state).set(id, state.get(id) !== true),
    );
  }

  protected allTicked(group: MatchGroupView): boolean {
    return group.ids.length > 0 && group.ids.every((id: number): boolean => this.isTicked(id));
  }

  protected someTicked(group: MatchGroupView): boolean {
    return !this.allTicked(group) && group.ids.some((id: number): boolean => this.isTicked(id));
  }

  protected toggleGroup(group: MatchGroupView): void {
    const tick = !this.allTicked(group);
    this.tickState.update((state: ReadonlyMap<number, boolean>) => {
      const next = new Map<number, boolean>(state);
      group.ids.forEach((id: number): void => void next.set(id, tick));
      return next;
    });
  }

  private reconcileTicks(): void {
    const p: MatchPreviewData | null = this.preview();
    const next = new Map<number, boolean>();
    if (p) {
      const previous: ReadonlyMap<number, boolean> = this.tickState();
      const keep = (id: number, byDefault: boolean): void => {
        next.set(id, previous.has(id) ? previous.get(id) === true : byDefault);
      };
      p.rows.forEach((row: MatchRowData): void =>
        keep(row.transactionId, row.verdict === 'WILL_APPLY'),
      );
      p.willApplyIds
        .filter((id: number): boolean => !next.has(id))
        .forEach((id: number): void => keep(id, true));
    }
    this.tickState.set(next);
  }

  private holdHeight(): void {
    const height: number | undefined = this.region()?.nativeElement.offsetHeight;
    this.heldHeight.set(height ? height : null);
  }

  private fetch({ draft, debounce }: Trigger): Observable<Outcome> {
    if (!draft) return of<Outcome>({ kind: 'idle' });
    const request$: Observable<Outcome> = defer(() => {
      this.loading.set(true);
      return this.config().preview(draft);
    }).pipe(
      map((preview: MatchPreviewData): Outcome => ({ kind: 'ok', preview })),
      catchError(() => of<Outcome>({ kind: 'error' })),
    );
    return debounce ? timer(DEBOUNCE_MS).pipe(switchMap(() => request$)) : request$;
  }

  private settle(outcome: Outcome): void {
    this.heldHeight.set(null);
    this.loading.set(false);
    this.failed.set(outcome.kind === 'error');
    this.preview.set(outcome.kind === 'ok' ? outcome.preview : null);
    this.reconcileTicks();
    if (outcome.kind !== 'error' && this.retryHadFocus) {
      this.retryHadFocus = false;
      afterNextRender(
        { read: (): void => this.region()?.nativeElement.focus() },
        {
          injector: this.injector,
        },
      );
    }
  }
}
