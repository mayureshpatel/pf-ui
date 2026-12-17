import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  Injector,
  OnInit,
  Signal,
  signal,
  untracked,
  viewChild,
  WritableSignal,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, forkJoin, map, Observable, of, Subscription, switchMap, tap } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { SkeletonModule } from 'primeng/skeleton';
import { ConfirmationService } from 'primeng/api';

import {
  DismissedPattern,
  RecurringSuggestion,
  RecurringTransaction,
} from '@models/recurring.model';
import { Account } from '@models/account.model';
import { Merchant } from '@models/merchant.model';
import { PageResponse } from '@models/transaction.model';
import { RecurringApiService } from './services/recurring-api.service';
import { AccountApiService } from '@features/accounts/services/account-api.service';
import { MerchantApiService } from '@features/merchants/services/merchant-api.service';
import { AuthService } from '@core/auth/auth.service';
import { ToastService } from '@core/services/toast.service';
import { ScreenToolbarComponent } from '@shared/components/screen-toolbar/screen-toolbar';
import { SidePanelComponent } from '@shared/components/side-panel/side-panel.component';
import { PageErrorStateComponent } from '@shared/components/page-error-state/page-error-state.component';
import { RecurringListComponent } from './components/recurring-list/recurring-list.component';
import { RecurringOverviewComponent } from './components/recurring-overview/recurring-overview.component';
import {
  RecurringEditFormComponent,
  RecurringFormValue,
} from './components/recurring-edit-form/recurring-edit-form.component';
import {
  PatternAcceptance,
  PatternReviewComponent,
} from './components/pattern-review/pattern-review.component';
import {
  comingUp,
  groupByFrequency,
  RecurringGroup,
  RecurringTotals,
  totals,
} from './utils/recurring-helpers';
import { LookupWarnings } from '@shared/utils/lookup-warnings';

export type RecurringPanelMode = 'overview' | 'item' | 'add' | 'review' | 'review-form';

const MERCHANT_PAGE_SIZE = 20;

const foldName = (value: string | null | undefined): string =>
  (value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

@Component({
  selector: 'app-recurring',
  standalone: true,
  imports: [
    ButtonModule,
    SkeletonModule,
    ScreenToolbarComponent,
    PageErrorStateComponent,
    SidePanelComponent,
    RecurringListComponent,
    RecurringOverviewComponent,
    RecurringEditFormComponent,
    PatternReviewComponent,
  ],
  templateUrl: './recurring.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecurringComponent implements OnInit {
  private readonly recurringApi: RecurringApiService = inject(RecurringApiService);
  private readonly accountApi: AccountApiService = inject(AccountApiService);
  private readonly merchantApi: MerchantApiService = inject(MerchantApiService);
  private readonly authService: AuthService = inject(AuthService);
  private readonly toast: ToastService = inject(ToastService);
  private readonly confirmationService: ConfirmationService = inject(ConfirmationService);
  private readonly destroyRef: DestroyRef = inject(DestroyRef);
  private readonly injector: Injector = inject(Injector);

  readonly items: WritableSignal<RecurringTransaction[]> = signal([]);
  readonly patterns: WritableSignal<RecurringSuggestion[]> = signal([]);
  readonly dismissed: WritableSignal<DismissedPattern[]> = signal([]);
  readonly accounts: WritableSignal<Account[]> = signal([]);
  readonly merchants: WritableSignal<Merchant[]> = signal([]);
  readonly patternMerchants: WritableSignal<Merchant[]> = signal([]);

  readonly loading: WritableSignal<boolean> = signal(false);
  readonly loadError: WritableSignal<boolean> = signal(false);
  readonly loadedOnce: WritableSignal<boolean> = signal(false);
  readonly saving: WritableSignal<boolean> = signal(false);
  readonly patternsLoaded: WritableSignal<boolean> = signal(false);
  readonly patternsError: WritableSignal<boolean> = signal(false);

  readonly mode: WritableSignal<RecurringPanelMode> = signal('overview');
  readonly selected: WritableSignal<RecurringTransaction | null> = signal(null);
  readonly selectedPattern: WritableSignal<RecurringSuggestion | null> = signal(null);

  readonly groups: Signal<RecurringGroup[]> = computed((): RecurringGroup[] =>
    groupByFrequency(this.items()),
  );
  readonly pausedCount: Signal<number> = computed(
    (): number => this.items().filter((i: RecurringTransaction): boolean => !i.active).length,
  );
  readonly totals: Signal<RecurringTotals> = computed((): RecurringTotals => totals(this.items()));
  readonly comingUp: Signal<RecurringTransaction[]> = computed((): RecurringTransaction[] =>
    comingUp(this.items()),
  );
  readonly priceChanges: Signal<RecurringTransaction[]> = computed((): RecurringTransaction[] =>
    this.items().filter((i: RecurringTransaction): boolean => i.active && !!i.priceChange),
  );

  private readonly isEmpty: Signal<boolean> = computed(
    (): boolean =>
      this.loadedOnce() &&
      this.items().length === 0 &&
      !this.loading() &&
      !this.loadError() &&
      this.patternsLoaded() &&
      this.patterns().length === 0,
  );
  readonly onlyAddMode: Signal<boolean> = computed(
    (): boolean =>
      this.loadedOnce() &&
      this.items().length === 0 &&
      this.patterns().length === 0 &&
      this.mode() === 'add',
  );

  readonly panelTitle: Signal<string> = computed((): string => {
    switch (this.mode()) {
      case 'add':
        return 'Add recurring';
      case 'item':
        return this.selected()?.merchant?.name ?? 'Recurring item';
      case 'review':
        return 'Patterns found';
      case 'review-form':
        return this.selectedPattern()?.merchant?.name ?? 'Pattern';
      default:
        return 'Overview';
    }
  });

  private readonly panel = viewChild(SidePanelComponent);
  private readonly editForm = viewChild<RecurringEditFormComponent>('editForm');
  private readonly reviewForm = viewChild<PatternReviewComponent>('review');

  private focusReturn: HTMLElement | null = null;
  private loadSubscription: Subscription | null = null;
  private loadRun = 0;
  private patternsSubscription: Subscription | null = null;
  private merchantSubscription: Subscription | null = null;
  private patternMerchantSubscription: Subscription | null = null;
  private pendingSelectId: number | null = null;
  private readonly createdMerchants: Map<string, { id: number; name: string }> = new Map<
    string,
    { id: number; name: string }
  >();

  constructor() {
    effect((): void => {
      if (this.isEmpty() && this.mode() === 'overview') {
        untracked((): void => this.mode.set('add'));
      }
    });
  }

  private readonly lookups = new LookupWarnings(
    (message: string): void => this.toast.error(message),
    (): boolean => this.loadedOnce() && !this.loadError(),
  );

  ngOnInit(): void {
    this.loadItems();
    this.loadPatterns();
    this.loadAccounts();
    this.loadMerchantOptions(null);
  }

  loadItems(): void {
    this.loadSubscription?.unsubscribe();
    const run: number = ++this.loadRun;
    this.loading.set(true);
    this.loadError.set(false);
    this.loadSubscription = this.recurringApi
      .getAll()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => {
          if (run === this.loadRun) this.loading.set(false);
        }),
      )
      .subscribe({
        next: (data: RecurringTransaction[]): void => {
          this.items.set(data);
          this.loadedOnce.set(true);
          this.lookups.flush();
          this.afterItemsLoaded();
        },
        error: (err: unknown): void => {
          console.error('Failed to load recurring data:', err);
          this.loadError.set(true);
          this.pendingSelectId = null;
        },
      });
  }

  retryLoad(): void {
    this.lookups.retry();
    this.loadItems();
  }

  loadPatterns(): void {
    this.patternsSubscription?.unsubscribe();
    this.patternsSubscription = forkJoin({
      patterns: this.recurringApi.getSuggestions(),
      dismissed: this.recurringApi.getDismissed(),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ patterns, dismissed }): void => {
          this.patterns.set(patterns);
          this.dismissed.set(dismissed);
          this.patternsError.set(false);
          this.patternsLoaded.set(true);
        },
        error: (err: unknown): void => {
          console.error('Failed to load recurring patterns:', err);
          this.patterns.set([]);
          this.dismissed.set([]);
          this.patternsError.set(true);
          this.patternsLoaded.set(true);
        },
      });
  }

  private loadAccounts(): void {
    this.accountApi
      .getAccounts(true)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data: Account[]): void => this.accounts.set(data),
        error: (err: unknown): void => {
          console.error('Failed to load accounts for selection:', err);
          this.lookups.fail('Failed to load accounts', (): void => this.loadAccounts());
        },
      });
  }

  private loadMerchantOptions(term: string | null, forPatterns = false, then?: () => void): void {
    const target: WritableSignal<Merchant[]> = forPatterns ? this.patternMerchants : this.merchants;
    if (forPatterns) this.patternMerchantSubscription?.unsubscribe();
    else this.merchantSubscription?.unsubscribe();
    const subscription: Subscription = this.merchantApi
      .getMerchants(term, { page: 0, size: MERCHANT_PAGE_SIZE })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res: PageResponse<Merchant>): void => {
          target.set(res.content);
          then?.();
        },
        error: (err: unknown): void => {
          console.error('Failed to load merchants for selection:', err);
          then?.();
        },
      });
    if (forPatterns) this.patternMerchantSubscription = subscription;
    else this.merchantSubscription = subscription;
  }

  onMerchantFilter(term: string): void {
    this.loadMerchantOptions(term.trim() || null);
  }

  onPatternMerchantFilter(term: string): void {
    this.loadMerchantOptions(term.trim() || null, true);
  }

  openItem(item: RecurringTransaction): void {
    if (this.mode() === 'item' && this.selected()?.id === item.id) return;
    this.confirmDiscardIfDirty((): void => {
      this.selected.set(item);
      this.clearPattern();
      this.go('item');
    });
  }

  startAdd(): void {
    if (this.mode() === 'add') return;
    this.confirmDiscardIfDirty((): void => {
      this.selected.set(null);
      this.clearPattern();
      this.go('add');
    });
  }

  openReview(): void {
    if (this.mode() === 'review' || this.mode() === 'review-form') return;
    this.confirmDiscardIfDirty((): void => {
      this.selected.set(null);
      this.clearPattern();
      this.go('review');
      if (!this.patternsLoaded()) this.loadPatterns();
    });
  }

  choosePattern(pattern: RecurringSuggestion): void {
    this.loadMerchantOptions(pattern.merchant.name.trim() || null, true, (): void => {
      if (this.mode() !== 'review' && this.mode() !== 'review-form') return;
      this.selectedPattern.set(pattern);
      this.go('review-form');
    });
  }

  back(): void {
    const mode: RecurringPanelMode = this.mode();
    if (mode === 'overview') return;
    this.confirmDiscardIfDirty((): void => {
      if (mode === 'review-form') {
        this.clearPattern();
        this.go('review');
      } else {
        this.closePanel();
      }
    });
  }

  closePanel(moveFocus = true): void {
    this.selected.set(null);
    this.clearPattern();
    this.go('overview', moveFocus);
  }

  onPanelClose(): void {
    if (this.mode() === 'overview' || this.onlyAddMode()) return;
    if (this.mode() === 'review-form') {
      this.back();
      return;
    }
    this.confirmDiscardIfDirty((): void => this.closePanel());
  }

  onPanelSave(): void {
    this.editForm()?.submit();
  }

  saveItem(value: RecurringFormValue): void {
    if (this.saving()) return;
    this.saving.set(true);
    if (value.id !== undefined) {
      const id: number = value.id;
      this.recurringApi
        .update({
          id,
          merchantId: value.merchantId,
          accountId: value.accountId,
          amount: value.amount,
          frequency: value.frequency,
          nextDate: value.nextDate,
          active: value.active,
        })
        .pipe(
          takeUntilDestroyed(this.destroyRef),
          finalize((): void => this.saving.set(false)),
        )
        .subscribe({
          next: (): void => {
            this.toast.success('Recurring item updated');
            this.editForm()?.form.markAsPristine();
            this.loadItems();
          },
          error: (error: HttpErrorResponse): void => this.failed(error, 'Failed to save item'),
        });
      return;
    }
    this.recurringApi
      .create({ userId: this.userId(), ...value })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => this.saving.set(false)),
      )
      .subscribe({
        next: (newId: number): void => {
          this.toast.success('Recurring item added');
          if (this.mode() === 'add') {
            this.editForm()?.form.markAsPristine();
            this.pendingSelectId = newId;
          }
          this.loadItems();
        },
        error: (error: HttpErrorResponse): void => this.failed(error, 'Failed to add item'),
      });
  }

  updatePrice(): void {
    const item: RecurringTransaction | null = this.selected();
    const change = item?.priceChange;
    if (!item || !change) return;
    this.confirmDiscardIfDirty(
      (): void => {
        this.editForm()?.form.markAsPristine();
        this.sendUpdate(item, { amount: change.newAmount }, 'Price updated');
      },
      'Updating the price saves the stored item, so your unsaved edits would be lost. Continue?',
      'Update price anyway?',
      'Update price',
    );
  }

  togglePaused(): void {
    const item: RecurringTransaction | null = this.selected();
    if (!item) return;
    this.confirmDiscardIfDirty(
      (): void => {
        this.editForm()?.form.markAsPristine();
        this.sendUpdate(item, { active: !item.active }, item.active ? 'Paused' : 'Resumed');
      },
      `${item.active ? 'Pausing' : 'Resuming'} saves the stored item, so your unsaved edits would be lost. Continue?`,
      item.active ? 'Pause anyway?' : 'Resume anyway?',
      item.active ? 'Pause' : 'Resume',
    );
  }

  private sendUpdate(
    item: RecurringTransaction,
    patch: Partial<{ amount: number; active: boolean }>,
    message: string,
  ): void {
    if (this.saving()) return;
    if (!item.account) {
      this.toast.error('This item has no account yet. Edit it and choose one first.');
      return;
    }
    this.saving.set(true);
    this.recurringApi
      .update({
        id: item.id,
        merchantId: item.merchant.id,
        accountId: item.account.id,
        amount: item.amount,
        frequency: item.frequency,
        nextDate: item.nextDate,
        active: item.active,
        ...patch,
      })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => this.saving.set(false)),
      )
      .subscribe({
        next: (): void => {
          this.toast.success(message);
          this.loadItems();
        },
        error: (error: HttpErrorResponse): void => this.failed(error, 'Failed to save item'),
      });
  }

  deleteItem(): void {
    const item: RecurringTransaction | null = this.selected();
    if (!item || this.saving()) return;
    this.confirmationService.confirm({
      header: 'Delete recurring item?',
      message: `Stop tracking ${item.merchant.name}? Your past transactions are not affected.`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-danger',
      accept: (): void => {
        if (this.saving()) return;
        this.saving.set(true);
        this.recurringApi
          .delete(item.id)
          .pipe(
            takeUntilDestroyed(this.destroyRef),
            finalize((): void => this.saving.set(false)),
          )
          .subscribe({
            next: (): void => {
              this.toast.success('Recurring item deleted');
              this.closePanel();
              this.loadItems();
            },
            error: (error: HttpErrorResponse): void => this.failed(error, 'Failed to delete item'),
          });
      },
    });
  }

  acceptPattern(acceptance: PatternAcceptance): void {
    if (this.saving()) return;
    this.saving.set(true);
    const key: string = acceptance.pattern.patternKey;
    this.merchantFor(acceptance, key)
      .pipe(
        switchMap((merchantId: number) =>
          this.linkIfNeeded(merchantId, acceptance).pipe(map((): number => merchantId)),
        ),
        switchMap((merchantId: number) =>
          this.recurringApi.create({
            userId: this.userId(),
            merchantId,
            accountId: acceptance.accountId,
            amount: acceptance.amount,
            frequency: acceptance.frequency,
            nextDate: acceptance.nextDate,
            active: true,
          }),
        ),
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => this.saving.set(false)),
      )
      .subscribe({
        next: (): void => {
          this.toast.success('Added to recurring');
          this.createdMerchants.delete(key);
          this.patterns.update((list) => list.filter((p) => p.patternKey !== key));
          if (this.mode() === 'review-form' && this.selectedPattern()?.patternKey === key) {
            this.selectedPattern.set(null);
            this.go('review');
          }
          this.loadItems();
        },
        error: (error: HttpErrorResponse): void => this.failed(error, 'Failed to add item'),
      });
  }

  private merchantFor(acceptance: PatternAcceptance, key: string): Observable<number> {
    if (acceptance.merchantId !== null) {
      this.dropCreatedMerchant(key);
      return of(acceptance.merchantId);
    }
    const name: string = acceptance.newMerchantName ?? '';
    const existing = this.createdMerchants.get(key);
    if (existing && foldName(existing.name) === foldName(name)) {
      return of(existing.id);
    }
    this.dropCreatedMerchant(key);
    return this.merchantApi
      .createMerchant({ userId: this.userId(), name })
      .pipe(tap((id: number): void => void this.createdMerchants.set(key, { id, name })));
  }

  private linkIfNeeded(merchantId: number, acceptance: PatternAcceptance): Observable<void> {
    const merchantName: string =
      acceptance.merchantId !== null
        ? (acceptance.merchantName ?? '')
        : (acceptance.newMerchantName ?? '');
    const detected: string = acceptance.pattern.merchant.name;
    if (foldName(merchantName) === foldName(detected)) {
      return of(undefined);
    }
    return this.merchantApi.addDescriptionLink(merchantId, detected).pipe(map(() => undefined));
  }

  private clearPattern(): void {
    const key: string | undefined = this.selectedPattern()?.patternKey;
    if (key !== undefined) this.dropCreatedMerchant(key);
    this.selectedPattern.set(null);
  }

  private dropCreatedMerchant(key: string): void {
    const created = this.createdMerchants.get(key);
    if (!created) return;
    this.createdMerchants.delete(key);
    this.merchantApi.deleteMerchant(created.id).subscribe({
      error: (err: unknown): void => console.error('Failed to remove an unused merchant:', err),
    });
  }

  dismissPattern(pattern: RecurringSuggestion): void {
    if (this.saving()) return;
    this.saving.set(true);
    const key: string = pattern.patternKey;
    this.recurringApi
      .dismiss(key, pattern.merchant.name)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => this.saving.set(false)),
      )
      .subscribe({
        next: (id: number): void => {
          this.patterns.update((list) => list.filter((p) => p.patternKey !== key));
          this.dismissed.update((list) => [
            {
              id,
              patternKey: key,
              name: pattern.merchant.name,
              dismissedAt: new Date().toISOString(),
            },
            ...list,
          ]);
          this.toast.success('Dismissed', undefined, {
            label: 'Undo',
            run: (): void =>
              this.restorePattern({
                id,
                patternKey: key,
                name: pattern.merchant.name,
                dismissedAt: '',
              }),
          });
          if (this.mode() === 'review-form' && this.selectedPattern()?.patternKey === key) {
            this.selectedPattern.set(null);
            this.go('review');
          }
        },
        error: (error: HttpErrorResponse): void => this.failed(error, 'Failed to dismiss pattern'),
      });
  }

  restorePattern(entry: DismissedPattern): void {
    if (this.saving()) return;
    this.saving.set(true);
    this.recurringApi
      .restore(entry.id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => this.saving.set(false)),
      )
      .subscribe({
        next: (): void => {
          this.dismissed.update((list) => list.filter((d) => d.id !== entry.id));
          this.toast.success(`Restored ${entry.name}`);
          this.recurringApi
            .getSuggestions()
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe({
              next: (patterns: RecurringSuggestion[]): void => this.patterns.set(patterns),
              error: (err: unknown): void => {
                console.error('Failed to reload patterns:', err);
                this.toast.error('Restored, but could not look for patterns again');
              },
            });
        },
        error: (error: HttpErrorResponse): void => this.failed(error, 'Failed to restore pattern'),
      });
  }

  private userId(): number {
    return this.authService.user()?.id ?? 0;
  }

  private afterItemsLoaded(): void {
    if (this.pendingSelectId !== null) {
      const created: RecurringTransaction | undefined = this.items().find(
        (i: RecurringTransaction): boolean => i.id === this.pendingSelectId,
      );
      this.pendingSelectId = null;
      if (created && this.mode() === 'add') {
        this.selected.set(created);
        this.go('item');
        return;
      }
    }
    const current: RecurringTransaction | null = this.selected();
    if (!current || this.mode() !== 'item') return;
    const fresh: RecurringTransaction | undefined = this.items().find(
      (i: RecurringTransaction): boolean => i.id === current.id,
    );
    if (fresh) {
      this.selected.set(fresh);
    } else {
      this.closePanel();
      this.toast.error('That item no longer exists.');
    }
  }

  private failed(error: HttpErrorResponse, fallback: string): void {
    console.error(fallback, error);
    this.toast.error(error.error?.detail || fallback);
  }

  private go(mode: RecurringPanelMode, moveFocus = true): void {
    if (!moveFocus) {
      this.focusReturn = null;
      this.mode.set(mode);
      return;
    }
    if (mode === 'overview' && this.mode() === 'overview') return;
    if (this.mode() === 'overview' && mode !== 'overview') {
      this.focusReturn = document.activeElement as HTMLElement | null;
    }
    this.mode.set(mode);
    afterNextRender(
      (): void => {
        const target: HTMLElement | null = this.focusReturn;
        if (mode === 'overview' && target?.isConnected) {
          target.focus();
        } else {
          this.panel()?.focus();
        }
        if (mode === 'overview') this.focusReturn = null;
      },
      { injector: this.injector },
    );
  }

  private confirmDiscardIfDirty(
    proceed: () => void,
    message = 'You have unsaved changes. Discard them?',
    header = 'Discard changes?',
    acceptLabel = 'Discard',
  ): void {
    const mode: RecurringPanelMode = this.mode();
    const dirty: boolean =
      ((mode === 'item' || mode === 'add') && !!this.editForm()?.form.dirty) ||
      (mode === 'review-form' && !!this.reviewForm()?.form.dirty);
    if (!dirty) {
      proceed();
      return;
    }
    this.confirmationService.confirm({
      header,
      message,
      acceptLabel,
      rejectLabel: 'Keep editing',
      acceptButtonStyleClass: 'p-button-danger',
      accept: proceed,
    });
  }
}
