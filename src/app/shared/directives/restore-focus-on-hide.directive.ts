import { Directive, DestroyRef, DoCheck, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ConfirmDialog } from 'primeng/confirmdialog';
import { Dialog } from 'primeng/dialog';
import { Observable } from 'rxjs';

interface FocusRestoringDialog {
  visible: boolean;
  closeAriaLabel: string | undefined;
  onHide: Observable<unknown>;
}

@Directive({
  selector: '[appRestoreFocusOnHide]',
  standalone: true,
})
export class RestoreFocusOnHideDirective implements DoCheck {
  private readonly dialog: FocusRestoringDialog =
    inject(Dialog, { self: true, optional: true }) ?? inject(ConfirmDialog, { self: true });
  private readonly destroyRef: DestroyRef = inject(DestroyRef);

  private triggerElement: HTMLElement | null = null;
  private wasVisible = false;

  constructor() {
    this.dialog.closeAriaLabel ??= 'Close';
    this.dialog.onHide.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((): void => {
      this.triggerElement?.focus?.();
      this.triggerElement = null;
    });
  }

  ngDoCheck(): void {
    const isVisible: boolean = this.dialog.visible;
    if (isVisible && !this.wasVisible) {
      this.triggerElement = document.activeElement as HTMLElement;
    }
    this.wasVisible = isVisible;
  }
}
