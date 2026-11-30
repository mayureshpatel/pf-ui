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
  readonly merchant: InputSignal<Merchant> = input.required<Merchant>();

  readonly save: OutputEmitterRef<MerchantRuleCreateRequest | MerchantRuleUpdateRequest> = output<
    MerchantRuleCreateRequest | MerchantRuleUpdateRequest
  >();
  readonly cancelled: OutputEmitterRef<void> = output<void>();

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

  protected onKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    this.cancelled.emit();
  }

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
