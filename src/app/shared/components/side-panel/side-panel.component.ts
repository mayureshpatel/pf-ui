import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  InputSignal,
  output,
  OutputEmitterRef,
  Signal,
  signal,
  WritableSignal,
} from '@angular/core';

const OVERLAY_HOSTS = 'p-toast, p-confirmdialog';

@Component({
  selector: 'app-side-panel',
  standalone: true,
  templateUrl: './side-panel.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidePanelComponent {
  readonly title: InputSignal<string> = input.required<string>();
  readonly headingLevel: InputSignal<2 | 3> = input<2 | 3>(3);
  readonly saving: InputSignal<boolean> = input<boolean>(false);
  readonly valid: InputSignal<boolean> = input<boolean>(true);
  readonly saveLabel: InputSignal<string> = input<string>('Save changes');
  readonly showDelete: InputSignal<boolean> = input<boolean>(false);

  readonly showFooter: InputSignal<boolean> = input<boolean>(true);

  readonly showClose: InputSignal<boolean> = input<boolean>(true);

  readonly sheet: InputSignal<boolean> = input<boolean>(true);
  readonly capHeight: InputSignal<boolean> = input<boolean>(false);

  readonly moveFocus: InputSignal<boolean> = input<boolean>(true);

  readonly submitOnEnter: InputSignal<boolean> = input<boolean>(false);

  readonly invalidSaveFocusable: InputSignal<boolean> = input<boolean>(false);

  private readonly wide: WritableSignal<boolean> = signal(false);

  protected readonly modal: Signal<boolean> = computed((): boolean => this.sheet() && !this.wide());

  readonly save: OutputEmitterRef<void> = output<void>();
  readonly closePanel: OutputEmitterRef<void> = output<void>();
  readonly delete: OutputEmitterRef<void> = output<void>();

  onEscape(event: Event): void {
    if (!event.defaultPrevented) {
      this.closePanel.emit();
    }
  }

  onSave(): void {
    if (!this.saving()) this.save.emit();
  }

  onEnter(event: Event): void {
    const target: EventTarget | null = event.target;
    if (
      !this.submitOnEnter() ||
      event.defaultPrevented ||
      !this.showFooter() ||
      (!this.valid() && !this.invalidSaveFocusable()) ||
      !(target instanceof HTMLInputElement) ||
      target.type === 'checkbox' ||
      target.getAttribute('role') === 'combobox'
    ) {
      return;
    }
    event.preventDefault();
    this.onSave();
  }

  focus(): void {
    this.host.nativeElement.querySelector<HTMLElement>('aside')?.focus();
  }

  private readonly host: ElementRef<HTMLElement> = inject(ElementRef<HTMLElement>);

  private readonly previouslyFocused: HTMLElement | null =
    document.activeElement as HTMLElement | null;

  constructor() {
    const query: MediaQueryList = window.matchMedia('(min-width: 1024px)');
    this.wide.set(query.matches);
    const onChange = (event: MediaQueryListEvent): void => this.wide.set(event.matches);
    query.addEventListener('change', onChange);
    inject(DestroyRef).onDestroy((): void => query.removeEventListener('change', onChange));

    effect((onCleanup): void => {
      if (this.modal()) onCleanup(this.makeOutsideInert());
    });

    afterNextRender((): void => {
      if (this.moveFocus()) this.focus();
    });
    inject(DestroyRef).onDestroy((): void => {
      if (this.moveFocus()) this.previouslyFocused?.focus?.();
    });
  }

  private makeOutsideInert(): () => void {
    const marked: HTMLElement[] = [];
    let node: HTMLElement | null = this.host.nativeElement;
    while (node?.parentElement && node.parentElement !== document.body) {
      for (const sibling of Array.from(node.parentElement.children)) {
        if (
          sibling !== node &&
          sibling instanceof HTMLElement &&
          !sibling.hasAttribute('inert') &&
          !sibling.matches(OVERLAY_HOSTS)
        ) {
          sibling.setAttribute('inert', '');
          marked.push(sibling);
        }
      }
      node = node.parentElement;
    }
    return (): void =>
      marked.forEach((element: HTMLElement): void => element.removeAttribute('inert'));
  }
}
