import {
  ChangeDetectionStrategy,
  Component,
  effect,
  input,
  InputSignal,
  output,
  OutputEmitterRef,
  signal,
  WritableSignal,
} from '@angular/core';

@Component({
  selector: 'app-undo-toast',
  standalone: true,
  templateUrl: './undo-toast.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UndoToastComponent {
  readonly message: InputSignal<string | null> = input.required<string | null>();

  readonly lifeMs: InputSignal<number> = input<number>(10000);

  readonly undo: OutputEmitterRef<void> = output<void>();

  readonly dismissed: OutputEmitterRef<void> = output<void>();

  protected readonly held: WritableSignal<boolean> = signal(false);

  constructor() {
    effect((onCleanup: (cleanupFn: () => void) => void): void => {
      if (this.message() === null || this.held()) return;
      const timer: ReturnType<typeof setTimeout> = setTimeout(
        (): void => this.dismissed.emit(),
        this.lifeMs(),
      );
      onCleanup((): void => clearTimeout(timer));
    });
  }

  protected onFocusOut(event: FocusEvent, toast: HTMLElement): void {
    if (!toast.contains(event.relatedTarget as Node | null)) {
      this.held.set(false);
    }
  }
}
