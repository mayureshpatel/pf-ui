import { Directive, ElementRef, inject, input, InputSignal } from '@angular/core';

@Directive({
  selector: '[appRovingFocus]',
  standalone: true,
  host: { '(keydown)': 'onKeydown($event)' },
})
export class RovingFocusDirective {
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef<HTMLElement>);

  readonly items: InputSignal<string> = input<string>('', { alias: 'appRovingFocus' });

  onKeydown(event: KeyboardEvent): void {
    const keys: string[] = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'];
    if (!keys.includes(event.key)) return;
    const buttons: HTMLElement[] = Array.from(
      this.host.nativeElement.querySelectorAll<HTMLElement>(this.items() || 'button'),
    );
    const current: number = buttons.indexOf(document.activeElement as HTMLElement);
    if (current === -1) return;
    let next: number;
    if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = buttons.length - 1;
    else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      next = (current + 1) % buttons.length;
    } else next = (current - 1 + buttons.length) % buttons.length;
    event.preventDefault();
    buttons[next].focus();
  }
}
