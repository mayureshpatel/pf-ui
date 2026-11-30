import { ChangeDetectionStrategy, Component, input, InputSignal } from '@angular/core';
import { Params, RouterLink } from '@angular/router';

export interface LatestData {
  label: string;
  link: Params;
}

@Component({
  selector: 'app-empty-period',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './empty-period.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmptyPeriodComponent {
  readonly periodLabel: InputSignal<string> = input.required<string>();

  readonly latest: InputSignal<LatestData | null> = input<LatestData | null>(null);
}
