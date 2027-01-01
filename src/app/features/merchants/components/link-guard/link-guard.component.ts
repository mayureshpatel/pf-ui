import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  InputSignal,
  output,
  OutputEmitterRef,
  Signal,
  viewChild,
} from '@angular/core';
import { LookAlikeWarning } from '@models/merchant.model';
import { warnedDescriptions, warningText } from '../../utils/link-helpers';

let nextGuardId = 0;

@Component({
  selector: 'app-link-guard',
  standalone: true,
  templateUrl: './link-guard.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LinkGuardComponent {
  readonly targetName: InputSignal<string> = input.required<string>();
  readonly warnings: InputSignal<LookAlikeWarning[]> = input.required<LookAlikeWarning[]>();
  readonly descriptions: InputSignal<string[]> = input.required<string[]>();

  readonly checkFailed: InputSignal<boolean> = input<boolean>(false);

  readonly tryAgain: OutputEmitterRef<string[]> = output<string[]>();
  readonly leaveOut: OutputEmitterRef<string[]> = output<string[]>();
  readonly linkAnyway: OutputEmitterRef<string[]> = output<string[]>();
  readonly dismiss: OutputEmitterRef<void> = output<void>();

  private readonly guardId: number = nextGuardId++;
  readonly titleId = `link-guard-title-${this.guardId}`;
  readonly failedTextId = `link-guard-failed-${this.guardId}`;

  private readonly firstChoice = viewChild<ElementRef<HTMLButtonElement>>('firstChoice');

  readonly sentences: Signal<string[]> = computed((): string[] =>
    this.warnings().map((w: LookAlikeWarning): string =>
      warningText(w, this.descriptions().length, this.targetName()),
    ),
  );
  readonly remaining: Signal<string[]> = computed((): string[] => {
    const warned: Set<string> = warnedDescriptions(this.warnings());
    return this.descriptions().filter((d: string): boolean => !warned.has(d));
  });
  readonly leaveOutLabel: Signal<string> = computed((): string => {
    const left: number = this.remaining().length;
    if (left === 0) return "Don't link these";
    return `Leave those out, link ${left}`;
  });

  constructor() {
    afterNextRender((): void => this.firstChoice()?.nativeElement.focus());
  }

  onKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    this.dismiss.emit();
  }
}
