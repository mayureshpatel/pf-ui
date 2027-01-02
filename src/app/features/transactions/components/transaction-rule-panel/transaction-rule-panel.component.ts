import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  InputSignal,
  Signal,
  viewChild,
} from '@angular/core';
import { RuleEditFormComponent } from '@features/rules/category-rules/components/rule-edit-form/rule-edit-form.component';
import { RuleMatchListComponent } from '@features/rules/category-rules/components/rule-match-list/rule-match-list.component';
import { RuleKindChooserComponent } from '@features/rules/components/rule-kind-chooser/rule-kind-chooser.component';
import { MerchantRuleEditFormComponent } from '@features/rules/merchant-rules/components/merchant-rule-edit-form/merchant-rule-edit-form.component';
import { MerchantPickerComponent } from '../merchant-picker/merchant-picker.component';
import { TransactionRuleForm, TransactionRuleStore } from './transaction-rule.store';

@Component({
  selector: 'app-transaction-rule-panel',
  standalone: true,
  imports: [
    MerchantPickerComponent,
    MerchantRuleEditFormComponent,
    RuleEditFormComponent,
    RuleKindChooserComponent,
    RuleMatchListComponent,
  ],
  templateUrl: './transaction-rule-panel.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransactionRulePanelComponent {
  readonly rules: InputSignal<TransactionRuleStore> = input.required<TransactionRuleStore>();

  private readonly ruleForm: Signal<RuleEditFormComponent | undefined> =
    viewChild<RuleEditFormComponent>('ruleForm');
  private readonly merchantRuleForm: Signal<MerchantRuleEditFormComponent | undefined> =
    viewChild<MerchantRuleEditFormComponent>('merchantRuleForm');

  readonly activeForm: Signal<TransactionRuleForm | undefined> = computed(
    (): TransactionRuleForm | undefined =>
      this.rules().kind() === 'merchant' ? this.merchantRuleForm() : this.ruleForm(),
  );
}
