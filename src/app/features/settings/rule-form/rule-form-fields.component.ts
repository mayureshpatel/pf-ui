import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  InputSignal,
  Signal,
  viewChild,
} from '@angular/core';
import { ControlContainer, ReactiveFormsModule } from '@angular/forms';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { MATCH_TYPE_OPTIONS } from './rule-form-base';

@Component({
  selector: 'app-rule-form-fields',
  standalone: true,
  imports: [ReactiveFormsModule, InputNumberModule, InputTextModule, SelectModule],
  templateUrl: './rule-form-fields.component.html',
  viewProviders: [
    { provide: ControlContainer, useFactory: () => inject(ControlContainer, { skipSelf: true }) },
  ],
  host: { class: 'flex flex-col gap-4' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RuleFormFieldsComponent {
  readonly keywordsError: InputSignal<string | null> = input<string | null>(null);
  readonly priorityError: InputSignal<string | null> = input<string | null>(null);
  readonly amountError: InputSignal<string | null> = input<string | null>(null);

  protected readonly matchTypeOptions = MATCH_TYPE_OPTIONS;

  private readonly keywordsField: Signal<ElementRef<HTMLInputElement> | undefined> =
    viewChild<ElementRef<HTMLInputElement>>('keywordsField');

  focusKeywords(): void {
    this.keywordsField()?.nativeElement.focus();
  }
}
