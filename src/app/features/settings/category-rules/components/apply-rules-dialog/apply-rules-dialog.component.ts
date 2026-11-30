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
import { CommonModule } from '@angular/common';
import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';
import { TableModule } from 'primeng/table';
import { RuleChangePreview } from '@models/category-rule.model';
import { RestoreFocusOnHideDirective } from '@shared/directives/restore-focus-on-hide.directive';

@Component({
  selector: 'app-apply-rules-dialog',
  standalone: true,
  imports: [CommonModule, DialogModule, ButtonModule, TableModule, RestoreFocusOnHideDirective],
  templateUrl: './apply-rules-dialog.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ApplyRulesDialogComponent {
  readonly visible: ModelSignal<boolean> = model.required<boolean>();

  readonly previewItems: InputSignal<RuleChangePreview[]> = input.required<RuleChangePreview[]>();

  readonly fieldLabel: InputSignal<string> = input<string>('Value');

  readonly loading: InputSignal<boolean> = input<boolean>(false);

  readonly confirm: OutputEmitterRef<void> = output<void>();

  readonly totalCount: Signal<number> = computed((): number => this.previewItems().length);

  readonly showsRule: Signal<boolean> = computed((): boolean =>
    this.previewItems().some((item: RuleChangePreview): boolean => !!item.decidedBy),
  );

  readonly applyLabel: Signal<string> = computed((): string => {
    const count: number = this.totalCount();
    return `Apply ${count} ${count === 1 ? 'change' : 'changes'}`;
  });

  readonly isLargeUpdate: Signal<boolean> = computed((): boolean => this.totalCount() > 50);

  onCancel(): void {
    this.visible.set(false);
  }

  onConfirm(): void {
    this.confirm.emit();
  }
}
