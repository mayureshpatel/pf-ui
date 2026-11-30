import {
  ChangeDetectionStrategy,
  Component,
  input,
  InputSignal,
  output,
  OutputEmitterRef,
} from '@angular/core';

@Component({
  selector: 'app-drill-breadcrumb',
  standalone: true,
  templateUrl: './drill-breadcrumb.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DrillBreadcrumbComponent {
  readonly crumbs: InputSignal<string[]> = input.required<string[]>();
  readonly stepBack: OutputEmitterRef<number> = output<number>();
}
