import { DISCARD_CHANGES } from '@core/services/page-panel';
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
  model,
  ModelSignal,
  output,
  OutputEmitterRef,
  Signal,
  signal,
  untracked,
  viewChild,
  WritableSignal,
} from '@angular/core';
import { ConfirmationService } from 'primeng/api';
import { Dialog, DialogModule } from 'primeng/dialog';

import { Account } from '@models/account.model';
import { RestoreFocusOnHideDirective } from '@shared/directives/restore-focus-on-hide.directive';
import { BatchFile, CsvImportBatchStore, ReviewRow } from './csv-import-batch.store';
import { CsvImportFilesStepComponent } from './csv-import-files-step.component';
import { CsvImportResultStepComponent } from './csv-import-result-step.component';
import { CsvImportReviewStepComponent } from './csv-import-review-step.component';

export type ImportStep = 'files' | 'review' | 'result';

interface StepInfo {
  id: ImportStep;
  label: string;
  heading: string;
}

const STEPS: StepInfo[] = [
  { id: 'files', label: 'Files', heading: 'Choose files' },
  { id: 'review', label: 'Review & edit', heading: 'Review & edit transactions' },
  { id: 'result', label: 'Result', heading: 'Import result' },
];

@Component({
  selector: 'app-csv-import-dialog',
  standalone: true,
  imports: [
    DialogModule,
    RestoreFocusOnHideDirective,
    CsvImportFilesStepComponent,
    CsvImportReviewStepComponent,
    CsvImportResultStepComponent,
  ],
  providers: [CsvImportBatchStore],
  templateUrl: './csv-import-dialog.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'onEscape($event)' },
})
export class CsvImportDialogComponent {
  private readonly store: CsvImportBatchStore = inject(CsvImportBatchStore);
  private readonly confirmationService: ConfirmationService = inject(ConfirmationService);
  private readonly injector: Injector = inject(Injector);

  readonly visible: ModelSignal<boolean> = model.required<boolean>();

  readonly accounts: InputSignal<Account[]> = input.required<Account[]>();

  readonly importComplete: OutputEmitterRef<void> = output<void>();

  readonly reviewTransfers: OutputEmitterRef<void> = output<void>();

  readonly steps: StepInfo[] = STEPS;
  readonly step: WritableSignal<ImportStep> = signal('files');
  readonly currentStep: Signal<StepInfo> = computed((): StepInfo =>
    STEPS.find((s: StepInfo): boolean => s.id === this.step())!,
  );
  readonly stepIndex: Signal<number> = computed((): number =>
    STEPS.findIndex((s: StepInfo): boolean => s.id === this.step()),
  );

  readonly previewing: Signal<boolean> = this.store.previewing;
  readonly committing: Signal<boolean> = this.store.committing;
  readonly canPreview: Signal<boolean> = this.store.canPreview;
  readonly canCommit: Signal<boolean> = this.store.canCommit;
  readonly previewProgress = this.store.previewProgress;

  readonly unreadableFiles: Signal<BatchFile[]> = computed((): BatchFile[] =>
    this.store
      .items()
      .filter((f: BatchFile): boolean => f.status === 'failed' && f.failedAt === 'preview'),
  );

  readonly importCount: Signal<number> = computed((): number =>
    this.store
      .items()
      .filter((f: BatchFile): boolean => f.status === 'ready')
      .reduce(
        (sum: number, f: BatchFile): number =>
          sum + f.rows.filter((r: ReviewRow): boolean => r.skip === null).length,
        0,
      ),
  );

  private readonly committedCount: Signal<number> = computed(
    (): number =>
      this.store.items().filter((f: BatchFile): boolean => f.status === 'committed').length,
  );

  private readonly dialog = viewChild(Dialog);
  private readonly heading = viewChild<ElementRef<HTMLElement>>('stepHeading');

  private reportedCommitted = 0;
  private transfersRequested = false;

  constructor() {
    effect((): void => this.store.setAccounts(this.accounts()));
    effect((): void => {
      const committed: number = this.committedCount();
      if (committed > this.reportedCommitted) {
        untracked((): void => this.importComplete.emit());
      }
      this.reportedCommitted = committed;
    });
  }

  async preview(): Promise<void> {
    if (!this.canPreview()) return;
    await this.store.previewAll();
    if (this.step() !== 'files') return;
    const items: BatchFile[] = this.store.items();
    const unfinished: boolean = items.some(
      (f: BatchFile): boolean => f.status === 'pending' || f.status === 'previewing',
    );
    if (!unfinished && items.some((f: BatchFile): boolean => f.status === 'ready')) {
      this.goTo('review');
    }
  }

  stopPreview(): void {
    this.store.cancelPreview();
  }

  back(): void {
    if (this.committing()) return;
    this.goTo('files');
  }

  async commit(): Promise<void> {
    if (!this.canCommit()) return;
    await this.store.commit();
    this.goTo('result');
  }

  requestClose(): void {
    if (this.committing()) return;
    if (this.step() === 'result' || this.store.items().length === 0) {
      this.close();
      return;
    }
    const asker: Element | null = document.activeElement;
    this.confirmationService.confirm({
      ...DISCARD_CHANGES,
      header: 'Discard import?',
      message: 'The files you chose and any edits you made will be lost. Discard them?',
      rejectLabel: 'Keep importing',
      accept: (): void => this.close(),
      reject: (): void => this.restoreFocus(asker),
    });
  }

  onEscape(event: Event): void {
    if (!this.visible() || event.defaultPrevented) return;
    const target: Node | null = event.target as Node | null;
    const onBody: boolean = target === document.body;
    const container: HTMLElement | null | undefined = this.dialog()?.container();
    if (!onBody && (!container || !container.contains(target))) return;
    event.preventDefault();
    this.requestClose();
  }

  onReviewTransfers(): void {
    this.transfersRequested = true;
    this.close();
  }

  onShow(): void {
    this.focusHeading();
  }

  onHide(): void {
    this.store.reset();
    this.step.set('files');
    if (!this.transfersRequested) return;
    this.transfersRequested = false;
    this.reviewTransfers.emit();
  }

  private close(): void {
    this.store.cancelPreview();
    this.visible.set(false);
  }

  private goTo(step: ImportStep): void {
    this.step.set(step);
    this.focusHeading();
  }

  private restoreFocus(asker: Element | null): void {
    const container: HTMLElement | null | undefined = this.dialog()?.container();
    const focus = (): void => {
      if (!this.visible()) return;
      const active: Element | null = document.activeElement;
      if (active && active !== document.body && !active.closest('.p-confirmdialog')) return;
      const target: Element | null =
        asker instanceof HTMLElement && asker.isConnected && !!container?.contains(asker)
          ? asker
          : (this.heading()?.nativeElement ?? null);
      if (target instanceof HTMLElement && document.activeElement !== target) target.focus();
    };
    requestAnimationFrame((): void => {
      focus();
      setTimeout(focus, 300);
    });
  }

  private focusHeading(): void {
    afterNextRender((): void => this.heading()?.nativeElement.focus(), { injector: this.injector });
  }
}
