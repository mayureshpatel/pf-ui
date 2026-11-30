import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  InputSignal,
  model,
  ModelSignal,
  output,
  OutputEmitterRef,
  Signal,
} from '@angular/core';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { FormatCurrencyPipe } from '@shared/pipes/format-currency.pipe';
import { CopyPreview } from '../../utils/budget-helpers';
import { RestoreFocusOnHideDirective } from '@shared/directives/restore-focus-on-hide.directive';

@Component({
  selector: 'app-budget-copy-dialog',
  standalone: true,
  imports: [ButtonModule, DialogModule, FormatCurrencyPipe, RestoreFocusOnHideDirective],
  templateUrl: './budget-copy-dialog.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BudgetCopyDialogComponent {
  readonly visible: ModelSignal<boolean> = model.required<boolean>();
  readonly fromName: InputSignal<string> = input.required<string>();
  readonly toName: InputSignal<string> = input.required<string>();
  readonly addCount: InputSignal<number> = input.required<number>();
  readonly overwriteCount: InputSignal<number> = input.required<number>();
  readonly preview: InputSignal<CopyPreview> = input<CopyPreview>({ adds: [], overwrites: [] });

  readonly fill: OutputEmitterRef<void> = output<void>();
  readonly replace: OutputEmitterRef<void> = output<void>();

  readonly title: Signal<string> = computed(
    (): string => `Copy ${this.fromName()}'s limits to ${this.toName()}?`,
  );

  onFill(): void {
    this.fill.emit();
    this.visible.set(false);
  }

  onReplace(): void {
    this.replace.emit();
    this.visible.set(false);
  }

  onCancel(): void {
    this.visible.set(false);
  }
}
