import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  model,
  ModelSignal,
  output,
  OutputEmitterRef,
  Signal,
  signal,
  viewChild,
  WritableSignal,
} from '@angular/core';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';

import { TransactionType, TransferSuggestion } from '@models/transaction.model';
import { TransactionApiService } from '../../services/transaction-api.service';
import { ToastService } from '@core/services/toast.service';
import { FormatCurrencyPipe } from '@shared/pipes/format-currency.pipe';
import { RestoreFocusOnHideDirective } from '@shared/directives/restore-focus-on-hide.directive';

const HIGH_CONFIDENCE = 0.9;

interface SuggestionGroup {
  id: string;
  name: 'Ready to approve' | 'Needs review';
  pairs: TransferSuggestion[];
}

interface ApprovedBatch {
  ids: number[];
  items: TransferSuggestion[];
  removed: TransferSuggestion[];
}

@Component({
  selector: 'app-transfer-matching-dialog',
  standalone: true,
  imports: [ButtonModule, DialogModule, FormatCurrencyPipe, RestoreFocusOnHideDirective],
  templateUrl: './transfer-matching-dialog.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransferMatchingDialogComponent {
  private readonly transactionApi: TransactionApiService = inject(TransactionApiService);
  private readonly toast: ToastService = inject(ToastService);
  private readonly injector: Injector = inject(Injector);
  private readonly reviewArea = viewChild<ElementRef<HTMLElement>>('reviewArea');

  readonly visible: ModelSignal<boolean> = model.required<boolean>();

  readonly complete: OutputEmitterRef<void> = output<void>();

  readonly suggestions: WritableSignal<TransferSuggestion[]> = signal([]);

  readonly loading: WritableSignal<boolean> = signal(false);

  readonly loadFailed: WritableSignal<boolean> = signal(false);

  readonly processing: WritableSignal<boolean> = signal(false);

  readonly lastApproved: WritableSignal<ApprovedBatch | null> = signal(null);

  readonly highConfidence: Signal<TransferSuggestion[]> = computed((): TransferSuggestion[] =>
    this.suggestions().filter((s: TransferSuggestion): boolean => isHighConfidence(s)),
  );

  readonly groups: Signal<SuggestionGroup[]> = computed((): SuggestionGroup[] => {
    const ordered: TransferSuggestion[] = [...this.suggestions()].sort(
      (a: TransferSuggestion, b: TransferSuggestion): number =>
        b.confidenceScore - a.confidenceScore,
    );
    const all: SuggestionGroup[] = [
      {
        id: 'transfers-ready',
        name: 'Ready to approve',
        pairs: ordered.filter((s: TransferSuggestion): boolean => isHighConfidence(s)),
      },
      {
        id: 'transfers-check',
        name: 'Needs review',
        pairs: ordered.filter((s: TransferSuggestion): boolean => !isHighConfidence(s)),
      },
    ];
    return all.filter((g: SuggestionGroup): boolean => g.pairs.length > 0);
  });

  readonly approveAllLabel: Signal<string> = computed((): string => {
    const count: number = this.highConfidence().length;
    return count === 0 ? 'Approve pairs' : `Approve ${count} ${count === 1 ? 'pair' : 'pairs'}`;
  });

  protected readonly Math = Math;

  constructor() {
    effect((): void => {
      if (this.visible()) {
        this.loadSuggestions();
      }
    });
  }

  loadSuggestions(): void {
    this.loading.set(true);
    this.loadFailed.set(false);
    this.transactionApi.getTransferSuggestions().subscribe({
      next: (data: TransferSuggestion[]): void => {
        this.suggestions.set(dedupeMirroredPairs(data));
        this.lastApproved.set(null);
        this.loading.set(false);
        this.keepFocus(0);
      },
      error: (): void => {
        this.suggestions.set([]);
        this.lastApproved.set(null);
        this.loadFailed.set(true);
        this.loading.set(false);
        this.keepFocus(0);
      },
    });
  }

  onHide(): void {
    this.visible.set(false);
  }

  confirmMatch(suggestion: TransferSuggestion): void {
    this.processMatch([suggestion]);
  }

  confirmAll(): void {
    this.processMatch(this.highConfidence());
  }

  private processMatch(items: TransferSuggestion[]): void {
    if (items.length === 0 || this.processing()) return;
    const index: number = this.positionOf(items[0]);

    this.processing.set(true);
    const ids: number[] = items.flatMap((s: TransferSuggestion): number[] => [
      s.sourceTransaction.id,
      s.targetTransaction.id,
    ]);

    this.transactionApi.markAsTransfer(ids).subscribe({
      next: (): void => {
        this.toast.success(
          `Approved ${items.length} transfer ${items.length === 1 ? 'pair' : 'pairs'}`,
        );

        const processedIds = new Set<number>(ids);
        const isProcessed = (s: TransferSuggestion): boolean =>
          processedIds.has(s.sourceTransaction.id) || processedIds.has(s.targetTransaction.id);
        const current: TransferSuggestion[] = this.suggestions();
        this.suggestions.set(current.filter((s: TransferSuggestion): boolean => !isProcessed(s)));

        this.lastApproved.set({ ids, items, removed: current.filter(isProcessed) });
        this.processing.set(false);
        this.keepFocus(index);
        this.complete.emit();
      },
      error: (): void => {
        this.toast.error('Could not approve the transfers', 'Nothing was changed. Try again.');
        this.processing.set(false);
      },
    });
  }

  undoLastApproval(): void {
    const batch: ApprovedBatch | null = this.lastApproved();
    if (batch === null || this.processing()) return;

    this.processing.set(true);
    this.transactionApi.unmarkAsTransfer(batch.ids).subscribe({
      next: (): void => {
        this.suggestions.update((current: TransferSuggestion[]): TransferSuggestion[] => [
          ...current,
          ...batch.removed,
        ]);
        this.lastApproved.set(null);
        this.processing.set(false);
        this.toast.success('Approval undone', 'The pairs are back in the list.');
        this.keepFocus(0);
        this.complete.emit();
      },
      error: (): void => {
        this.toast.error('Could not undo the approval', 'The transfers are still approved.');
        this.processing.set(false);
      },
    });
  }

  ignoreMatch(suggestion: TransferSuggestion): void {
    const index: number = this.positionOf(suggestion);
    this.suggestions.update((current: TransferSuggestion[]): TransferSuggestion[] =>
      current.filter(
        (s: TransferSuggestion): boolean =>
          s.sourceTransaction.id !== suggestion.sourceTransaction.id ||
          s.targetTransaction.id !== suggestion.targetTransaction.id,
      ),
    );
    this.keepFocus(index);
  }

  private positionOf(suggestion: TransferSuggestion): number {
    const shown: TransferSuggestion[] = this.groups().flatMap(
      (g: SuggestionGroup): TransferSuggestion[] => g.pairs,
    );
    return Math.max(shown.indexOf(suggestion), 0);
  }

  private keepFocus(index: number): void {
    afterNextRender(
      (): void => {
        const active: Element | null = document.activeElement;
        if (active !== null && active !== document.body) return;
        const root: HTMLElement | undefined = this.reviewArea()?.nativeElement;
        const pairs: HTMLElement[] = Array.from(
          root?.querySelectorAll<HTMLElement>('[data-testid="transfer-pair"]') ?? [],
        );
        const next: HTMLElement | undefined | null =
          pairs[Math.min(index, pairs.length - 1)] ??
          root?.querySelector<HTMLElement>(
            '[data-testid="undo-approval"], [data-testid="transfers-retry"]',
          );
        next?.querySelector<HTMLButtonElement>('button')?.focus();
      },
      { injector: this.injector },
    );
  }
}

function isHighConfidence(suggestion: TransferSuggestion): boolean {
  return suggestion.confidenceScore >= HIGH_CONFIDENCE;
}

function dedupeMirroredPairs(data: TransferSuggestion[]): TransferSuggestion[] {
  const byPair = new Map<string, TransferSuggestion>();
  for (const suggestion of data) {
    const a: number = suggestion.sourceTransaction.id;
    const b: number = suggestion.targetTransaction.id;
    const key = `${Math.min(a, b)}:${Math.max(a, b)}`;
    const existing: TransferSuggestion | undefined = byPair.get(key);
    if (existing === undefined || suggestion.confidenceScore > existing.confidenceScore) {
      byPair.set(key, suggestion);
    }
  }
  return [...byPair.values()].map(moneyOutFirst);
}

function moneyOutFirst(suggestion: TransferSuggestion): TransferSuggestion {
  const { sourceTransaction, targetTransaction } = suggestion;
  const isIncoming: boolean =
    sourceTransaction.type === TransactionType.INCOME ||
    sourceTransaction.type === TransactionType.TRANSFER_IN;
  if (!isIncoming) return suggestion;
  return {
    ...suggestion,
    sourceTransaction: targetTransaction,
    targetTransaction: sourceTransaction,
  };
}
