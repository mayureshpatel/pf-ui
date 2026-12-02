import { afterEveryRender, Directive, ElementRef, inject, input, InputSignal } from '@angular/core';

@Directive({
  selector: '[appFieldInvalid]',
  standalone: true,
})
export class FieldInvalidDirective {
  readonly appFieldInvalid: InputSignal<boolean> = input<boolean>(false);
  readonly fieldInputId: InputSignal<string> = input.required<string>();
  readonly fieldDescribedBy: InputSignal<string | null> = input<string | null>(null);

  private readonly host: ElementRef<HTMLElement> = inject(ElementRef<HTMLElement>);

  private applied: string | null = null;

  constructor() {
    afterEveryRender((): void => {
      const target: HTMLElement | null = this.host.nativeElement.querySelector(
        `#${CSS.escape(this.fieldInputId())}`,
      );
      if (!target) return;
      if (this.appFieldInvalid()) target.setAttribute('aria-invalid', 'true');
      else target.removeAttribute('aria-invalid');
      const describedBy: string | null = this.fieldDescribedBy();
      if (this.appFieldInvalid() && describedBy) {
        target.setAttribute('aria-describedby', describedBy);
        this.applied = describedBy;
      } else if (this.applied !== null) {
        if (target.getAttribute('aria-describedby') === this.applied) {
          target.removeAttribute('aria-describedby');
        }
        this.applied = null;
      }
    });
  }
}
