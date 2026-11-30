import { ChangeDetectionStrategy, Component, input, InputSignal } from '@angular/core';

@Component({
  selector: 'app-empty-state',
  standalone: true,
  templateUrl: './empty-state.component.html',
  styles: `
    @media (max-width: 1023px) {
      :host ::ng-deep .p-button {
        min-height: 2.75rem;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmptyStateComponent {
  readonly title: InputSignal<string> = input.required<string>();
  readonly description: InputSignal<string> = input<string>('');
}
