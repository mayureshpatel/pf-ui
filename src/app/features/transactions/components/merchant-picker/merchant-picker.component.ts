import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  InputSignal,
  model,
  ModelSignal,
  signal,
  Signal,
  WritableSignal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SelectModule } from 'primeng/select';
import { Merchant } from '@models/merchant.model';
import {
  merchantOptions,
  NEW_MERCHANT_ID,
} from '@features/settings/merchant-rules/utils/merchant-options';

@Component({
  selector: 'app-merchant-picker',
  standalone: true,
  imports: [FormsModule, SelectModule],
  templateUrl: './merchant-picker.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MerchantPickerComponent {
  readonly merchants: InputSignal<Merchant[]> = input.required<Merchant[]>();

  readonly allowCreate: InputSignal<boolean> = input<boolean>(false);

  readonly error: InputSignal<string | null> = input<string | null>(null);

  readonly value: ModelSignal<Merchant | null> = model<Merchant | null>(null);

  private readonly filterText: WritableSignal<string> = signal('');

  readonly options: Signal<Merchant[]> = computed((): Merchant[] =>
    merchantOptions(this.merchants(), this.filterText(), this.allowCreate()),
  );

  onFilter(event: { filter?: string | null }): void {
    this.filterText.set((event.filter ?? '').trim());
  }

  protected isCreateOption(merchant: Merchant): boolean {
    return merchant.id === NEW_MERCHANT_ID;
  }
}
