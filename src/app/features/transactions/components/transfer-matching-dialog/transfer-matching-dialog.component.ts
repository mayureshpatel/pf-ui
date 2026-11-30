import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  model,
  ModelSignal,
  output,
  OutputEmitterRef,
  Signal,
  signal,
  WritableSignal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { TableModule } from 'primeng/table';
import { TooltipModule } from 'primeng/tooltip';
import { TagModule } from 'primeng/tag';

import { TransferSuggestion } from '@models/transaction.model';
import { TransactionApiService } from '../../services/transaction-api.service';
import { ToastService } from '@core/services/toast.service';
import { FormatCurrencyPipe } from '@shared/pipes/format-currency.pipe';
import { RestoreFocusOnHideDirective } from '@shared/directives/restore-focus-on-hide.directive';

const HIGH_CONFIDENCE = 0.9;

export interface SuggestionRow extends TransferSuggestion {
  group: 'Ready to approve' | 'Needs review';
}

interface ApprovedBatch {
  ids: number[];
  items: TransferSuggestion[];
}

@Component({
  selector: 'app-transfer-matching-dialog',
  standalone: true,
  imports: [
    CommonModule,
    ButtonModule,
    DialogModule,
    TableModule,
    TooltipModule,
    TagModule,
    FormatCurrencyPipe,
    RestoreFocusOnHideDirective,
  ],
  templateUrl: './transfer-matching-dialog.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransferMatchingDialogComponent {
  private readonly transactionApi: TransactionApiService = inject(TransactionApiService);
  private readonly toast: ToastService = inject(ToastService);

  readonly visible: ModelSignal<boolean> = model.required<boolean>();

  readonly complete: OutputEmitterRef<void> = output<void>();

  readonly suggestions: WritableSignal<TransferSuggestion[]> = signal([]);

  readonly loading: WritableSignal<boolean> = signal(false);

  readonly processing: WritableSignal<boolean> = signal(false);

  readonly lastApproved: WritableSignal<ApprovedBatch | null> = signal(null);

  readonly highConfidence: Signal<TransferSuggestion[]> = computed((): TransferSuggestion[] =>
    this.suggestions().filter((s: TransferSuggestion): boolean => isHighConfidence(s)),
  );

  readonly rows: Signal<SuggestionRow[]> = computed((): SuggestionRow[] => {
    const ordered: TransferSuggestion[] = [...this.suggestions()];
    ordered.sort(
      (a: TransferSuggestion, b: TransferSuggestion): number =>
        b.confidenceScore - a.confidenceScore,
    );
    return ordered.map((s: TransferSuggestion): SuggestionRow => ({
      ...s,
      group: isHighConfidence(s) ? 'Ready to approve' : 'Needs review',
    }));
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

  private loadSuggestions(): void {
    this.loading.set(true);
    this.transactionApi.getTransferSuggestions().subscribe({
      next: (data: TransferSuggestion[]): void => {
        this.suggestions.set(dedupeMirroredPairs(data));
        this.lastApproved.set(null);
        this.loading.set(false);
      },
      error: (): void => {
        this.toast.error('Failed to analyze transfer patterns.');
        this.loading.set(false);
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
    if (items.length === 0) return;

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

        const processedIds = new Set(ids);
        this.suggestions.update((current: TransferSuggestion[]): TransferSuggestion[] =>
          current.filter(
            (s: TransferSuggestion): boolean =>
              !processedIds.has(s.sourceTransaction.id) &&
              !processedIds.has(s.targetTransaction.id),
          ),
        );

        this.lastApproved.set({ ids, items });
        this.processing.set(false);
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
    if (batch === null) return;

    this.processing.set(true);
    this.transactionApi.unmarkAsTransfer(batch.ids).subscribe({
      next: (): void => {
        this.suggestions.update((current: TransferSuggestion[]): TransferSuggestion[] => [
          ...current,
          ...batch.items,
        ]);
        this.lastApproved.set(null);
        this.processing.set(false);
        this.toast.success('Approval undone', 'The pairs are back in the list.');
        this.complete.emit();
      },
      error: (): void => {
        this.toast.error('Could not undo the approval', 'The transfers are still approved.');
        this.processing.set(false);
      },
    });
  }

  ignoreMatch(suggestion: TransferSuggestion): void {
    this.suggestions.update((current: TransferSuggestion[]): TransferSuggestion[] =>
      current.filter(
        (s: TransferSuggestion): boolean =>
          s.sourceTransaction.id !== suggestion.sourceTransaction.id ||
          s.targetTransaction.id !== suggestion.targetTransaction.id,
      ),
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
  return [...byPair.values()];
}
