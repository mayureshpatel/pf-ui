import {
  ChangeDetectionStrategy,
  Component,
  input,
  InputSignal,
  output,
  OutputEmitterRef,
} from '@angular/core';
import { RULE_KIND_LABELS, RuleKind } from '../../utils/rule-kind';

let nextId = 0;

@Component({
  selector: 'app-rule-kind-chooser',
  standalone: true,
  templateUrl: './rule-kind-chooser.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RuleKindChooserComponent {
  readonly kind: InputSignal<RuleKind> = input.required<RuleKind>();

  readonly options: InputSignal<RuleKind[]> = input<RuleKind[]>(['category', 'merchant']);

  readonly kindChange: OutputEmitterRef<RuleKind> = output<RuleKind>();

  protected readonly labels: Record<RuleKind, string> = RULE_KIND_LABELS;
  protected readonly groupName: string = `rule-kind-${nextId++}`;

  protected choose(option: RuleKind, group: HTMLElement): void {
    group.querySelectorAll('input').forEach((radio: HTMLInputElement): void => {
      radio.checked = radio.value === this.kind();
    });
    this.kindChange.emit(option);
  }
}
