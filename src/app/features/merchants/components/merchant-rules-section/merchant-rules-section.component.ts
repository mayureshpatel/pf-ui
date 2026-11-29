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
  output,
  OutputEmitterRef,
  signal,
  Signal,
  untracked,
  viewChild,
  WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { finalize, Observable, Subscription } from 'rxjs';
import { ConfirmationService } from 'primeng/api';
import { Merchant } from '@models/merchant.model';
import {
  MerchantRule,
  MerchantRuleCreateRequest,
  MerchantRuleOverlap,
  MerchantRuleUpdateRequest,
} from '@models/merchant-rule.model';
import { ToastService } from '@core/services/toast.service';
import { MerchantRuleApiService } from '@features/settings/merchant-rules/merchant-rule-api.service';
import { RuleRowComponent } from '@features/settings/rules-shell/rule-row.component';
import { MerchantRuleInlineFormComponent } from '../merchant-rule-inline-form/merchant-rule-inline-form.component';
import { overlapSentence } from '../rule-offer/rule-offer.component';

/** The rule being edited in place: a saved rule's id, a new one, or none. */
type Editing = number | 'new' | null;

/** Identifies one loss group of one rule, for its "Show descriptions" toggle. */
export function lossKey(rule: MerchantRule, loss: MerchantRuleOverlap): string {
  return [rule.id, loss.merchantId, loss.rule?.id ?? 'link', loss.reason].join('-');
}

/**
 * The Rules section of a merchant's panel (PF-985): the rules that point at this merchant, each
 * with its keywords, match type, priority, amount limits and match counts, and a warning for every
 * merchant that takes some of its matches, with the reason and the descriptions behind it. Rules
 * are added, edited and deleted in place, one at a time, with the shared rule form. The section
 * loads its own rules; the page asks it through `dirty()` before anything would drop an edit.
 */
@Component({
  selector: 'app-merchant-rules-section',
  standalone: true,
  imports: [RuleRowComponent, MerchantRuleInlineFormComponent],
  templateUrl: './merchant-rules-section.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MerchantRulesSectionComponent {
  readonly merchant: InputSignal<Merchant> = input.required<Merchant>();
  /** A rule form opened, so the host can close anything that would compete with it. */
  readonly formOpened: OutputEmitterRef<void> = output<void>();

  private readonly api: MerchantRuleApiService = inject(MerchantRuleApiService);
  private readonly toast: ToastService = inject(ToastService);
  private readonly confirmationService: ConfirmationService = inject(ConfirmationService);
  private readonly destroyRef: DestroyRef = inject(DestroyRef);
  private readonly injector: Injector = inject(Injector);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef<HTMLElement>);

  readonly rules: WritableSignal<MerchantRule[]> = signal<MerchantRule[]>([]);
  readonly state: WritableSignal<'loading' | 'loaded' | 'failed'> = signal<
    'loading' | 'loaded' | 'failed'
  >('loading');
  readonly editing: WritableSignal<Editing> = signal<Editing>(null);
  readonly saving: WritableSignal<boolean> = signal<boolean>(false);
  /** The loss groups whose descriptions are shown, by {@link lossKey}. */
  protected readonly shownLosses: WritableSignal<ReadonlySet<string>> = signal<ReadonlySet<string>>(
    new Set<string>(),
  );

  private readonly form: Signal<MerchantRuleInlineFormComponent | undefined> = viewChild(
    MerchantRuleInlineFormComponent,
  );
  private readonly heading: Signal<ElementRef<HTMLElement> | undefined> =
    viewChild<ElementRef<HTMLElement>>('heading');

  /** What the always-present status region says: loading or a failed load, else nothing. */
  readonly statusText: Signal<string> = computed((): string => {
    switch (this.state()) {
      case 'loading':
        return 'Loading rules';
      case 'failed':
        return "Couldn't load the rules.";
      default:
        return '';
    }
  });

  protected readonly lossSentence = overlapSentence;
  protected readonly lossKey = lossKey;

  private loadedFor: number | null = null;
  private loadSubscription?: Subscription;
  /** The save or delete in flight; a new merchant cancels it, so its answer never lands on the next one. */
  private mutation?: Subscription;

  constructor() {
    effect((): void => {
      const id: number = this.merchant().id;
      untracked((): void => {
        if (id === this.loadedFor) return;
        this.mutation?.unsubscribe();
        this.editing.set(null);
        this.shownLosses.set(new Set<string>());
        this.load(false);
      });
    });
  }

  /** Whether an open rule form has unsaved changes. */
  dirty(): boolean {
    return this.editing() !== null && !!this.form()?.form.dirty;
  }

  /**
   * Retry after a failed load. The Retry button goes away as the load starts, so focus moves to
   * the section's heading instead of dropping to the page (PF-987).
   */
  retry(): void {
    this.load(false);
    this.heading()?.nativeElement.focus();
  }

  /** Refreshes the list in place, e.g. after a rule was made elsewhere in the panel. */
  reload(): void {
    this.load(this.state() === 'loaded');
  }

  /** "Add rule": opens an empty rule form, after asking when another one has unsaved changes. */
  startAdd(): void {
    if (this.editing() === 'new') return;
    this.open('new');
  }

  /** A rule's row: opens it in place, after asking when another one has unsaved changes. */
  edit(rule: MerchantRule): void {
    if (this.editing() === rule.id) return;
    this.open(rule.id);
  }

  /** Cancel or Escape in the form: closes it and returns focus to what opened it. */
  cancel(): void {
    const closing: Editing = this.editing();
    this.editing.set(null);
    this.focusAfterRender(closing);
  }

  /** The form's Save: a create or an update; the list reloads and the rule's row gets focus. */
  save(request: MerchantRuleCreateRequest | MerchantRuleUpdateRequest): void {
    if (this.saving()) return;
    this.saving.set(true);
    const editing: boolean = 'id' in request;
    const call: Observable<number> =
      'id' in request ? this.api.updateRule(request) : this.api.createRule(request);
    this.mutation = call
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => this.saving.set(false)),
      )
      .subscribe({
        next: (created: number): void => {
          // an update answers with the number of rows it changed, not an id
          const id: number = 'id' in request ? request.id : created;
          this.form()?.form.markAsPristine();
          this.toast.success(editing ? 'Rule saved' : 'Rule added');
          this.editing.set(null);
          this.load(true, id);
        },
        error: (error: HttpErrorResponse): void => {
          if (isGone(error)) {
            // deleted elsewhere: the reload shows what is left
            this.form()?.form.markAsPristine();
            this.editing.set(null);
            this.toast.error('That rule no longer exists.');
            this.load(true);
            return;
          }
          this.form()?.errorMessage.set(error.error?.detail || 'Failed to save the rule.');
        },
      });
  }

  /** The form's Delete: asks, then deletes the rule. */
  remove(rule: MerchantRule): void {
    this.confirmationService.confirm({
      header: 'Delete rule?',
      message: `Delete the rule for "${rule.keywords.join(', ')}"?`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-danger',
      accept: (): void => this.performDelete(rule),
    });
  }

  /** "Show descriptions" on a warning. */
  toggleLoss(key: string): void {
    const next: Set<string> = new Set<string>(this.shownLosses());
    if (next.has(key)) next.delete(key);
    else next.add(key);
    this.shownLosses.set(next);
  }

  /** How many of a loss group's descriptions are not listed. */
  protected hiddenCount(loss: MerchantRuleOverlap): number {
    return Math.max(0, loss.descriptionCount - loss.descriptions.length);
  }

  private performDelete(rule: MerchantRule): void {
    if (this.saving()) return;
    this.saving.set(true);
    this.mutation = this.api
      .deleteRule(rule.id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => this.saving.set(false)),
      )
      .subscribe({
        next: (): void => {
          this.toast.success('Rule deleted');
          this.form()?.form.markAsPristine();
          this.editing.set(null);
          this.load(true, 'add');
        },
        error: (error: HttpErrorResponse): void => {
          if (isGone(error)) {
            this.form()?.form.markAsPristine();
            this.editing.set(null);
            this.load(true, 'add');
            return;
          }
          this.form()?.errorMessage.set(error.error?.detail || 'Failed to delete the rule.');
        },
      });
  }

  private open(target: Editing): void {
    this.confirmDiscardIfDirty((): void => {
      this.editing.set(target);
      this.formOpened.emit();
      afterNextRender((): void => this.form()?.focusKeywords(), { injector: this.injector });
    });
  }

  private confirmDiscardIfDirty(proceed: () => void): void {
    if (!this.dirty()) {
      proceed();
      return;
    }
    this.confirmationService.confirm({
      header: 'Discard changes?',
      message: 'You have unsaved changes to a rule. Discard them?',
      acceptLabel: 'Discard',
      rejectLabel: 'Keep editing',
      acceptButtonStyleClass: 'p-button-danger',
      accept: proceed,
    });
  }

  /**
   * Loads the merchant's rules. A first load (or a new merchant) shows the loading state; a
   * refresh after a change keeps the list up until the new one lands, then moves focus to `focus`.
   */
  private load(refresh: boolean, focus: Editing | 'add' = null): void {
    const id: number = this.merchant().id;
    this.loadedFor = id;
    this.loadSubscription?.unsubscribe();
    if (!refresh) this.state.set('loading');
    this.loadSubscription = this.api
      .getRulesForMerchant(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (rules: MerchantRule[]): void => {
          this.rules.set(rules);
          this.state.set('loaded');
          const open: Editing = this.editing();
          if (
            typeof open === 'number' &&
            !rules.some((r: MerchantRule): boolean => r.id === open)
          ) {
            // the open rule went away elsewhere: its form went with it
            this.editing.set(null);
            this.toast.error('That rule no longer exists.');
          }
          if (focus !== null) this.focusAfterRender(focus);
        },
        error: (): void => {
          // a stale list after a change would show what is no longer true: offer Retry instead
          this.editing.set(null);
          this.state.set('failed');
        },
      });
  }

  /** Focuses a rule's row (falling back to "Add rule"), or "Add rule" itself. */
  private focusAfterRender(target: Editing | 'add'): void {
    afterNextRender(
      (): void => {
        const root: HTMLElement = this.host.nativeElement;
        const row: HTMLElement | null =
          typeof target === 'number'
            ? root.querySelector<HTMLElement>(`[data-rule-id="${target}"] [data-rule-row]`)
            : null;
        (row ?? root.querySelector<HTMLElement>('[data-testid="rules-add"]'))?.focus();
      },
      { injector: this.injector },
    );
  }
}

function isGone(error: HttpErrorResponse): boolean {
  return error.status === 403 || error.status === 404;
}
