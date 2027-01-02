import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { of } from 'rxjs';
import { MerchantApiService } from '@core/services/merchant-api.service';
import { ToastService } from '@core/services/toast.service';
import { CategoryApiService } from '@features/categories/services/category-api.service';
import { RuleEditFormComponent } from '@features/rules/category-rules/components/rule-edit-form/rule-edit-form.component';
import { RuleMatchListComponent } from '@features/rules/category-rules/components/rule-match-list/rule-match-list.component';
import { CategoryRuleApiService } from '@features/rules/category-rules/services/category-rule-api.service';
import { MerchantRuleEditFormComponent } from '@features/rules/merchant-rules/components/merchant-rule-edit-form/merchant-rule-edit-form.component';
import { MerchantRuleApiService } from '@features/rules/merchant-rules/merchant-rule-api.service';
import { RuleApplicationApiService } from '@features/rules/services/rule-application-api.service';
import { RuleKind } from '@features/rules/utils/rule-kind';
import { MerchantPickerComponent } from '../merchant-picker/merchant-picker.component';
import { TransactionRulePanelComponent } from './transaction-rule-panel.component';
import { TransactionRuleStore } from './transaction-rule.store';

describe('TransactionRulePanelComponent', () => {
  let fixture: ComponentFixture<TransactionRulePanelComponent>;
  let store: TransactionRuleStore;

  const count = (type: Parameters<typeof By.directive>[0]): number =>
    fixture.debugElement.queryAll(By.directive(type)).length;
  const show = async (kind: RuleKind): Promise<void> => {
    store.begin('SHOP', []);
    fixture.detectChanges();
    store.changeKind(kind);
    fixture.detectChanges();
    await fixture.whenStable();
  };

  beforeEach(() => {
    const preview = { previewMatches: vi.fn().mockReturnValue(of({ matches: [], totalCount: 0 })) };
    TestBed.configureTestingModule({
      imports: [TransactionRulePanelComponent],
      providers: [
        {
          provide: CategoryApiService,
          useValue: { getGroupedCategories: vi.fn().mockReturnValue(of([])) },
        },
        {
          provide: MerchantApiService,
          useValue: { getMerchants: vi.fn().mockReturnValue(of({ content: [] })) },
        },
        { provide: CategoryRuleApiService, useValue: preview },
        { provide: MerchantRuleApiService, useValue: preview },
        { provide: RuleApplicationApiService, useValue: {} },
        { provide: ToastService, useValue: { success: vi.fn(), error: vi.fn() } },
      ],
    });
    fixture = TestBed.createComponent(TransactionRulePanelComponent);
    store = TestBed.runInInjectionContext(
      () =>
        new TransactionRuleStore({
          panel: {
            confirmDiscard: (proceed: () => void): void => proceed(),
            watchSession: () => (): boolean => true,
          },
          form: () => fixture.componentInstance.activeForm(),
          close: vi.fn(),
          rulesChanged: vi.fn(),
          rowsChanged: vi.fn(),
        }),
    );
    fixture.componentRef.setInput('rules', store);
  });

  it.each([
    { kind: 'category', form: RuleEditFormComponent, pickers: 0, lists: 1 },
    { kind: 'merchant', form: MerchantRuleEditFormComponent, pickers: 0, lists: 1 },
    { kind: 'both', form: RuleEditFormComponent, pickers: 1, lists: 2 },
  ] as const)(
    'shows the form and match lists for $kind, with the keyword filled in and focused',
    async ({ kind, form, pickers, lists }) => {
      await show(kind);

      expect(fixture.componentInstance.activeForm()).toBeInstanceOf(form);
      expect(count(MerchantPickerComponent)).toBe(pickers);
      expect(count(RuleMatchListComponent)).toBe(lists);
      const keywords = fixture.componentInstance.activeForm()!.form.controls.keywordsInput;
      expect(keywords.value).toBe('SHOP');
      expect(document.activeElement).toBe(
        fixture.nativeElement.querySelector('[formcontrolname="keywordsInput"]'),
      );
    },
  );

  it('has no form to save before a rule is started', () => {
    fixture.detectChanges();

    expect(fixture.componentInstance.activeForm()).toBeUndefined();
  });

  it('keeps a typed keyword when the kind changes', async () => {
    await show('category');
    fixture.componentInstance.activeForm()!.form.controls.keywordsInput.setValue('STORE');

    store.changeKind('merchant');
    fixture.detectChanges();

    expect(fixture.componentInstance.activeForm()!.form.controls.keywordsInput.value).toBe('STORE');
  });
});
