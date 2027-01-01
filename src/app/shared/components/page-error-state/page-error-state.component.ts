import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  InputSignal,
  output,
  OutputEmitterRef,
  signal,
  WritableSignal,
} from '@angular/core';
import { ButtonModule } from 'primeng/button';

@Component({
  selector: 'app-page-error-state',
  standalone: true,
  imports: [ButtonModule],
  templateUrl: './page-error-state.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageErrorStateComponent {
  readonly heading: InputSignal<string> = input("Couldn't load this page");

  readonly busy: InputSignal<boolean> = input(false);

  readonly message: InputSignal<string> = input('Something went wrong while loading this page.');

  readonly retry: OutputEmitterRef<void> = output<void>();

  protected readonly retrying: WritableSignal<boolean> = signal(false);

  private readonly destroyRef: DestroyRef = inject(DestroyRef);

  protected onRetry(): void {
    this.retrying.set(true);
    this.retry.emit();
    const timer = setTimeout((): void => this.retrying.set(false), 800);
    this.destroyRef.onDestroy((): void => clearTimeout(timer));
  }
}
