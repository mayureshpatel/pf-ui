import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  InputSignal,
  OnInit,
  output,
  OutputEmitterRef,
  Signal,
  signal,
  viewChild,
  WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormGroup, ReactiveFormsModule } from '@angular/forms';
import {
  catchError,
  debounceTime,
  finalize,
  map,
  Observable,
  of,
  Subject,
  switchMap,
  tap,
} from 'rxjs';
import { Merchant } from '@models/merchant.model';
import {
  MerchantRule,
  MerchantRuleCoverage,
  MerchantRuleDraft,
  MerchantRuleMatchPreview,
  MerchantRuleOverlap,
  MerchantRuleRef,
} from '@models/merchant-rule.model';
import { ToastService } from '@core/services/toast.service';
import { MerchantRuleApiService } from '@features/settings/merchant-rules/merchant-rule-api.service';
import {
  createRuleForm,
  RuleFormBase,
  RuleFormControls,
} from '@features/settings/rule-form/rule-form-base';
import { RuleFormFieldsComponent } from '@features/settings/rule-form/rule-form-fields.component';

const PREVIEW_DEBOUNCE_MS = 300;

type OfferForm = FormGroup<RuleFormControls>;

export interface RuleOfferMemory {
  value?: ReturnType<OfferForm['getRawValue']>;
  dirty?: boolean;
  editing?: boolean;
  fillBlanks?: boolean;
  focused?: boolean;
  coverage?: MerchantRuleCoverage;
}

type PreviewState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ok'; key: string; preview: MerchantRuleMatchPreview };

const REASON_TEXT: Record<MerchantRuleOverlap['reason'], string> = {
  LINK: 'linked descriptions',
  HIGHER_PRIORITY: 'higher priority',
  LONGER_KEYWORDS: 'longer keywords',
  LOWER_ID: 'saved first',
};

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

export function keywordsLabel(keywords: string[]): string {
  return keywords.map((k: string): string => `\`${k}\``).join(' + ');
}

export function overlapSentence(overlap: MerchantRuleOverlap): string {
  const count: string = plural(overlap.descriptionCount, 'description');
  const reason: string = REASON_TEXT[overlap.reason];
  return overlap.outcome === 'OTHER_WINS'
    ? `${overlap.merchantName} wins on ${count}: ${reason}`
    : `This rule takes ${count} from ${overlap.merchantName}: ${reason}`;
}

@Component({
  selector: 'app-rule-offer',
  standalone: true,
  imports: [ReactiveFormsModule, RuleFormFieldsComponent],
  templateUrl: './rule-offer.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RuleOfferComponent
  extends RuleFormBase<MerchantRule, OfferForm, MerchantRuleDraft>
  implements OnInit
{
  private readonly ruleApi: MerchantRuleApiService = inject(MerchantRuleApiService);
  private readonly toast: ToastService = inject(ToastService);
  private readonly destroyRef: DestroyRef = inject(DestroyRef);
  private readonly injector: Injector = inject(Injector);

  readonly merchant: InputSignal<Merchant> = input.required<Merchant>();
  readonly descriptions: InputSignal<string[]> = input.required<string[]>();
  readonly memory: InputSignal<RuleOfferMemory | null> = input<RuleOfferMemory | null>(null);

  readonly created: OutputEmitterRef<void> = output<void>();
  readonly skip: OutputEmitterRef<void> = output<void>();

  readonly coverage: WritableSignal<MerchantRuleCoverage | null> = signal(null);
  readonly coverageLoading: WritableSignal<boolean> = signal(true);
  readonly statusText: Signal<string> = computed((): string =>
    this.coverageLoading()
      ? `Checking the rules for ${this.merchant().name}…`
      : (this.errorMessage() ?? ''),
  );
  readonly editing: WritableSignal<boolean> = signal(false);
  readonly fillBlanks: WritableSignal<boolean> = signal(false);
  readonly creating: WritableSignal<boolean> = signal(false);

  private destroyed = false;
  private restored = false;
  private readonly draft: WritableSignal<MerchantRuleDraft | null> = signal(null);
  private readonly previewState: WritableSignal<PreviewState> = signal({ kind: 'idle' });
  private readonly drafts$ = new Subject<MerchantRuleDraft | null>();
  private readonly card: Signal<ElementRef<HTMLElement> | undefined> =
    viewChild<ElementRef<HTMLElement>>('card');

  readonly covered: Signal<boolean> = computed((): boolean => {
    const c: MerchantRuleCoverage | null = this.coverage();
    if (!c) return false;
    const won = new Set<string>(c.coveredDescriptions);
    return this.descriptions().every((d: string): boolean => won.has(d));
  });

  readonly coveringRules: Signal<MerchantRuleRef[]> = computed(
    (): MerchantRuleRef[] => this.coverage()?.rules ?? [],
  );

  readonly keywords: Signal<string[]> = computed((): string[] => this.draft()?.keywords ?? []);

  readonly previewLoading: Signal<boolean> = computed(
    (): boolean => this.previewState().kind === 'loading',
  );
  readonly previewFailed: Signal<boolean> = computed(
    (): boolean => this.previewState().kind === 'error',
  );

  readonly preview: Signal<MerchantRuleMatchPreview | null> = computed(
    (): MerchantRuleMatchPreview | null => {
      const state: PreviewState = this.previewState();
      return state.kind === 'ok' && state.key === JSON.stringify(this.draft())
        ? state.preview
        : null;
    },
  );

  readonly matchText: Signal<string> = computed((): string => {
    const p: MerchantRuleMatchPreview | null = this.preview();
    if (!p) return '';
    if (p.totalMatches === 0) return 'Matches no transactions yet.';
    const fills: string =
      p.willAssignCount === 0 ? 'no blank ones' : plural(p.willAssignCount, 'blank one');
    return `Matches ${plural(p.totalMatches, 'transaction')}; would fill ${fills}.`;
  });

  readonly overlapSentences: Signal<string[]> = computed((): string[] =>
    (this.preview()?.overlaps ?? []).map(overlapSentence),
  );

  readonly fillIds: Signal<number[]> = computed((): number[] => {
    const p: MerchantRuleMatchPreview | null = this.preview();
    const ids: number[] = p?.willAssignIds ?? [];
    return p && p.willAssignCount > 0 && ids.length === p.willAssignCount ? ids : [];
  });

  readonly canCreate: Signal<boolean> = computed(
    (): boolean =>
      !this.creating() &&
      !this.coverageLoading() &&
      !this.covered() &&
      !(this.fillBlanks() && this.previewLoading()),
  );

  readonly fillLabel: Signal<string> = computed(
    (): string => `Also fill ${plural(this.fillIds().length, 'blank transaction')}`,
  );

  constructor() {
    super();
    this.destroyRef.onDestroy((): void => {
      this.destroyed = true;
      const memory: RuleOfferMemory | null = this.memory();
      const card: HTMLElement | undefined = this.card()?.nativeElement;
      if (memory && card?.contains(document.activeElement)) memory.focused = true;
    });
    this.form.events.pipe(takeUntilDestroyed()).subscribe((): void => this.remember());
    effect((): void => {
      const editing: boolean = this.editing();
      const fillBlanks: boolean = this.fillBlanks();
      const memory: RuleOfferMemory | null = this.memory();
      if (!memory || !this.restored) return;
      memory.editing = editing;
      memory.fillBlanks = fillBlanks;
    });
    this.draftChange.subscribe((draft: MerchantRuleDraft | null): void => {
      this.draft.set(draft);
      this.drafts$.next(draft);
    });
    this.drafts$
      .pipe(
        tap((draft: MerchantRuleDraft | null): void =>
          this.previewState.set(draft ? { kind: 'loading' } : { kind: 'idle' }),
        ),
        debounceTime(PREVIEW_DEBOUNCE_MS),
        switchMap((draft: MerchantRuleDraft | null): Observable<PreviewState> => {
          if (!draft) return of<PreviewState>({ kind: 'idle' });
          return this.ruleApi.previewMatches(draft).pipe(
            map((preview: MerchantRuleMatchPreview): PreviewState => ({
              kind: 'ok',
              key: JSON.stringify(draft),
              preview,
            })),
            catchError((): Observable<PreviewState> => of<PreviewState>({ kind: 'error' })),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe((state: PreviewState): void => this.previewState.set(state));
  }

  override ngOnInit(): void {
    super.ngOnInit();
    const memory: RuleOfferMemory | null = this.memory();
    if (memory) this.restore(memory);
    if (memory?.coverage !== undefined) {
      this.coverage.set(memory.coverage);
      this.coverageLoading.set(false);
      return;
    }
    this.ruleApi
      .coverage(this.merchant().id, this.descriptions())
      .pipe(
        catchError((): Observable<MerchantRuleCoverage | null> => of(null)),
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => this.coverageLoading.set(false)),
      )
      .subscribe((coverage: MerchantRuleCoverage | null): void => {
        this.coverage.set(coverage);
        const kept: RuleOfferMemory | null = this.memory();
        if (kept && coverage !== null) kept.coverage = coverage;
      });
  }

  private restore(memory: RuleOfferMemory): void {
    if (memory.dirty) this.form.markAsDirty();
    if (memory.value) this.form.setValue(memory.value);
    this.editing.set(memory.editing ?? false);
    this.fillBlanks.set(memory.fillBlanks ?? false);
    this.restored = true;
    afterNextRender(
      {
        read: (): void => {
          const card: HTMLElement | undefined = this.card()?.nativeElement;
          if (!memory.focused || !card || card.contains(document.activeElement)) return;
          if (this.editing()) this.focusKeywords();
          else this.focus();
        },
      },
      { injector: this.injector },
    );
  }

  private remember(): void {
    const memory: RuleOfferMemory | null = this.memory();
    if (!memory || !this.restored) return;
    memory.value = this.form.getRawValue();
    memory.dirty = this.form.dirty;
  }

  noteFocus(event: FocusEvent): void {
    const memory: RuleOfferMemory | null = this.memory();
    if (!memory) return;
    if (event.type === 'focusin') {
      memory.focused = true;
      return;
    }
    const next: EventTarget | null = event.relatedTarget;
    if (next instanceof Node && !(event.currentTarget as HTMLElement).contains(next)) {
      memory.focused = false;
    }
  }

  protected buildForm(): OfferForm {
    return createRuleForm({});
  }

  protected targetKey(): unknown {
    return null;
  }

  protected targetValue(): Record<string, unknown> {
    return {};
  }

  protected override draftExtras(): Partial<MerchantRuleDraft> {
    return { merchantId: this.merchant().id };
  }

  protected keywordsText(): string {
    return keywordsLabel(this.keywords());
  }

  protected ruleKeywords(rule: MerchantRuleRef): string {
    return keywordsLabel(rule.keywords);
  }

  focus(): void {
    this.card()?.nativeElement.focus();
  }

  dirty(): boolean {
    return this.editing() && this.form.dirty;
  }

  edit(): void {
    this.editing.set(true);
    afterNextRender({ read: (): void => this.focusKeywords() }, { injector: this.injector });
  }

  onCardKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.skip.emit();
      return;
    }
    if (event.key === 'Enter' && event.target === event.currentTarget) {
      event.preventDefault();
      if (this.coverageLoading()) return;
      if (this.covered()) this.skip.emit();
      else this.submit();
    }
  }

  submit(): void {
    if (!this.canCreate()) return;
    if (!this.prepareSubmit()) {
      this.edit();
      return;
    }
    const rule = { ...this.commonValue(), merchantId: this.merchant().id };
    const ids: number[] = this.fillBlanks() ? this.fillIds() : [];
    const label = `${keywordsLabel(rule.keywords)} → ${this.merchant().name}`;
    this.creating.set(true);
    const request$: Observable<unknown> =
      ids.length > 0
        ? this.ruleApi.createAndApply({ rule, transactionIds: ids })
        : this.ruleApi.createRule(rule);
    request$.pipe(finalize((): void => this.creating.set(false))).subscribe({
      next: (): void => {
        const filled: string =
          ids.length > 0 ? `, filled ${plural(ids.length, 'transaction')}` : '';
        this.toast.success('Rule created', `${label}${filled}`);
        if (!this.destroyed) this.created.emit();
      },
      error: (err: HttpErrorResponse): void => {
        if (this.destroyed) this.toast.error(err.error?.detail || 'Failed to create the rule.');
        else this.errorMessage.set(err.error?.detail || 'Failed to create the rule.');
      },
    });
  }
}
