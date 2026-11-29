import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  InputSignal,
  output,
  OutputEmitterRef,
  signal,
  WritableSignal,
} from '@angular/core';
import { FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Merchant } from '@models/merchant.model';
import {
  MerchantRule,
  MerchantRuleCreateRequest,
  MerchantRuleDraft,
  MerchantRuleUpdateRequest,
} from '@models/merchant-rule.model';
import {
  createRuleForm,
  RuleFormBase,
  RuleFormControls,
} from '@features/settings/rule-form/rule-form-base';
import { RuleFormFieldsComponent } from '@features/settings/rule-form/rule-form-fields.component';
import { RuleMatchListComponent } from '@features/settings/category-rules/components/rule-match-list/rule-match-list.component';
import {
  merchantMatchConfig,
  RULE_MATCH_CONFIG,
} from '@features/settings/category-rules/components/rule-match-list/rule-match-config';
import { MerchantRuleApiService } from '@features/settings/merchant-rules/merchant-rule-api.service';

type InlineRuleForm = FormGroup<RuleFormControls>;

/**
 * A merchant rule edited in place in the merchant's own panel (PF-985): the shared rule fields
 * (keywords, match type, priority, amount limits) for a fixed merchant, with their own Save,
 * Cancel and, for a saved rule, Delete, and the live match list under them. Nothing is sent from
 * here: Save emits the request and the Rules section sends it.
 */
@Component({
  selector: 'app-merchant-rule-inline-form',
  standalone: true,
  imports: [ReactiveFormsModule, RuleFormFieldsComponent, RuleMatchListComponent],
  templateUrl: './merchant-rule-inline-form.component.html',
  providers: [
    {
      provide: RULE_MATCH_CONFIG,
      useFactory: () => merchantMatchConfig(inject(MerchantRuleApiService)),
    },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MerchantRuleInlineFormComponent extends RuleFormBase<
  MerchantRule,
  InlineRuleForm,
  MerchantRuleDraft
> {
  /** The merchant every rule here points at. */
  readonly merchant: InputSignal<Merchant> = input.required<Merchant>();

  readonly save: OutputEmitterRef<MerchantRuleCreateRequest | MerchantRuleUpdateRequest> = output<
    MerchantRuleCreateRequest | MerchantRuleUpdateRequest
  >();
  readonly cancelled: OutputEmitterRef<void> = output<void>();

  /** The draft so far, for the match list. */
  protected readonly draft: WritableSignal<MerchantRuleDraft | null> =
    signal<MerchantRuleDraft | null>(null);

  constructor() {
    super();
    this.draftChange.subscribe((draft: MerchantRuleDraft | null): void => this.draft.set(draft));
  }

  protected buildForm(): InlineRuleForm {
    return createRuleForm({});
  }

  protected targetKey(): unknown {
    return null;
  }

  protected targetValue(): Record<string, unknown> {
    return {};
  }

  protected override draftExtras(): Partial<MerchantRuleDraft> {
    return { merchantId: this.merchant().id };
  }

  /** Escape inside the form cancels, so the keyboard can leave without reaching for the mouse. */
  protected onKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    this.cancelled.emit();
  }

  /** Save (or Enter in a field): emits a create or an update for this merchant. */
  submit(): void {
    if (!this.prepareSubmit()) return;
    const common: MerchantRuleCreateRequest = {
      ...this.commonValue(),
      merchantId: this.merchant().id,
    };
    const editing: MerchantRule | null = this.rule();
    this.save.emit(editing ? { id: editing.id, ...common } : common);
  }
}
