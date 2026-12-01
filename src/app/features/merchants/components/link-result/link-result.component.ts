import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  InputSignal,
  output,
  OutputEmitterRef,
  Signal,
  signal,
  untracked,
  viewChild,
  WritableSignal,
} from '@angular/core';
import { LastLink, lastLinkText, UndoOutcome, undoneText } from '../../utils/link-helpers';

@Component({
  selector: 'app-link-result',
  standalone: true,
  templateUrl: './link-result.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LinkResultComponent {
  readonly link: InputSignal<LastLink | null> = input.required<LastLink | null>();
  readonly undoing: InputSignal<boolean> = input<boolean>(false);
  readonly undone: InputSignal<UndoOutcome | null> = input<UndoOutcome | null>(null);

  readonly undo: OutputEmitterRef<void> = output<void>();
  readonly dismiss: OutputEmitterRef<void> = output<void>();

  private readonly dismissButton: Signal<ElementRef<HTMLButtonElement> | undefined> =
    viewChild<ElementRef<HTMLButtonElement>>('dismissButton');
  private readonly undoButton: Signal<ElementRef<HTMLButtonElement> | undefined> =
    viewChild<ElementRef<HTMLButtonElement>>('undoButton');
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef<HTMLElement>);
  private readonly undoPressed: WritableSignal<boolean> = signal(false);

  constructor() {
    effect((): void => {
      const outcome: UndoOutcome | null = this.undone();
      if (outcome === null || !untracked(this.undoPressed)) return;
      this.undoPressed.set(false);
      const active: Element | null = document.activeElement;
      const dropped: boolean = active === null || active === document.body;
      if (dropped || this.host.nativeElement.contains(active)) {
        const target = outcome.failed ? this.undoButton() : this.dismissButton();
        target?.nativeElement.focus();
      }
    });
    effect((): void => {
      this.link();
      untracked((): void => this.undoPressed.set(false));
    });
  }

  onUndo(): void {
    this.undoPressed.set(true);
    this.undo.emit();
  }

  readonly text: Signal<string> = computed((): string => {
    const link: LastLink | null = this.link();
    if (!link) return '';
    const outcome: UndoOutcome | null = this.undone();
    return outcome ? undoneText(outcome) : lastLinkText(link);
  });
}
