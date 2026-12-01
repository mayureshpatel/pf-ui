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

type Editing = number | 'new' | null;

export function lossKey(rule: MerchantRule, loss: MerchantRuleOverlap): string {
  return [rule.id, loss.merchantId, loss.rule?.id ?? 'link', loss.reason].join('-');
}

@Component({
  selector: 'app-merchant-rules-section',
  standalone: true,
  imports: [RuleRowComponent, MerchantRuleInlineFormComponent],
  templateUrl: './merchant-rules-section.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MerchantRulesSectionComponent {
  readonly merchant: InputSignal<Merchant> = input.required<Merchant>();
  readonly beforeOpen: InputSignal<(proceed: () => void) => void> = input<
    (proceed: () => void) => void
  >((proceed: () => void): void => proceed());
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
  protected readonly shownLosses: WritableSignal<ReadonlySet<string>> = signal<ReadonlySet<string>>(
    new Set<string>(),
  );

  private readonly form: Signal<MerchantRuleInlineFormComponent | undefined> = viewChild(
    MerchantRuleInlineFormComponent,
  );
  private readonly heading: Signal<ElementRef<HTMLElement> | undefined> =
    viewChild<ElementRef<HTMLElement>>('heading');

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

  dirty(): boolean {
    return this.editing() !== null && !!this.form()?.form.dirty;
  }

  retry(): void {
    this.load(false);
    this.heading()?.nativeElement.focus();
  }

  reload(): void {
    this.load(this.state() === 'loaded');
  }

  startAdd(): void {
    if (this.editing() === 'new') return;
    this.open('new');
  }

  edit(rule: MerchantRule): void {
    if (this.editing() === rule.id) return;
    this.open(rule.id);
  }

  cancel(): void {
    const closing: Editing = this.editing();
    this.editing.set(null);
    this.focusAfterRender(closing);
  }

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
          const id: number = 'id' in request ? request.id : created;
          this.form()?.form.markAsPristine();
          this.toast.success(editing ? 'Rule saved' : 'Rule added');
          this.editing.set(null);
          this.load(true, id);
        },
        error: (error: HttpErrorResponse): void => {
          if (isGone(error)) {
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

  toggleLoss(key: string): void {
    const next: Set<string> = new Set<string>(this.shownLosses());
    if (next.has(key)) next.delete(key);
    else next.add(key);
    this.shownLosses.set(next);
  }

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
    this.confirmDiscardIfDirty((): void =>
      this.beforeOpen()((): void => {
        this.editing.set(target);
        this.formOpened.emit();
        afterNextRender((): void => this.form()?.focusKeywords(), { injector: this.injector });
      }),
    );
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
            this.editing.set(null);
            this.toast.error('That rule no longer exists.');
          }
          if (focus !== null) this.focusAfterRender(focus);
        },
        error: (): void => {
          this.editing.set(null);
          this.state.set('failed');
        },
      });
  }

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
