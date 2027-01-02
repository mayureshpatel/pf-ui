import { vi, Mock, Mocked } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { By } from '@angular/platform-browser';
import { NEVER, of, Subject, throwError } from 'rxjs';
import { Confirmation, ConfirmationService } from 'primeng/api';
import { MerchantApiService } from '@features/merchants/services/merchant-api.service';
import { ToastService } from '@core/services/toast.service';
import { Merchant } from '@models/merchant.model';
import {
  MerchantRule,
  MerchantRuleChangePreview,
  MerchantRuleDraft,
  MerchantRuleMatchPreview,
} from '@models/merchant-rule.model';
import { SettingsGuard } from '../settings.guard';
import { MerchantRuleApiService } from './merchant-rule-api.service';
import { MerchantRulesComponent } from './merchant-rules.component';

const kroger = { id: 6, userId: 1, name: 'Kroger' } as Merchant;
const netflixCo = { id: 7, userId: 1, name: 'Netflix' } as Merchant;
const rule = (
  id: number,
  priority: number,
  keywords: string[],
  merchant: Merchant | null,
  over: Partial<MerchantRule> = {},
): MerchantRule => ({
  id,
  userId: 1,
  keywords,
  matchType: 'OR',
  priority,
  merchant,
  minAmount: null,
  maxAmount: null,
  ...over,
});
const netflix = rule(1, 1, ['netflix'], netflixCo);
const fuel = rule(2, 5, ['kroger fuel', 'fuelperks'], kroger, { minAmount: 10 });

const emptyPreview: MerchantRuleMatchPreview = {
  targetMerchantName: null,
  totalMatches: 0,
  willAssignCount: 0,
  losesToOtherRuleCount: 0,
  alreadyHasMerchantCount: 0,
  linkedCount: 0,
  truncated: false,
  rows: [],
};
const change: MerchantRuleChangePreview = {
  transactionId: 1,
  date: '2026-10-01T00:00:00Z',
  description: 'KROGER FUEL #12',
  amount: -40,
  accountName: 'Checking',
  merchant: kroger,
  rule: { id: 2, keywords: ['kroger fuel', 'fuelperks'], merchantName: 'Kroger', priority: 5 },
};

describe('MerchantRulesComponent', () => {
  let fixture: ComponentFixture<MerchantRulesComponent>;
  let component: MerchantRulesComponent;
  let api: Mocked<
    Pick<
      MerchantRuleApiService,
      | 'getRules'
      | 'createRule'
      | 'updateRule'
      | 'deleteRule'
      | 'previewApply'
      | 'applyRules'
      | 'previewMatches'
    >
  >;
  let getMerchants: Mock;
  let toast: Mocked<Pick<ToastService, 'success' | 'error' | 'info'>>;
  let confirmation: { confirm: Mock<(c: Confirmation) => void> };
  let guard: SettingsGuard;

  async function create(): Promise<void> {
    fixture = TestBed.createComponent(MerchantRulesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await settle();
  }
  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const text = (): string => fixture.nativeElement.textContent.replace(/\s+/g, ' ');
  const rows = (): HTMLButtonElement[] =>
    Array.from(fixture.nativeElement.querySelectorAll('[data-rule-row]'));
  const button = (label: string): HTMLButtonElement | undefined =>
    (Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[]).find(
      (b) => b.textContent?.trim() === label || b.getAttribute('aria-label') === label,
    );
  const title = (): string => fixture.nativeElement.querySelector('aside h3').textContent.trim();
  const selected = (): string | undefined =>
    rows()
      .find((r) => r.getAttribute('aria-current') === 'true')
      ?.textContent?.trim();
  const isBusy = (): boolean => fixture.nativeElement.querySelector('[aria-busy="true"]') !== null;
  const type = (selector: string, value: string): void => {
    const input: HTMLInputElement = fixture.nativeElement.querySelector(selector);
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const makeDirty = (): void => type('#rule-keywords', 'diesel');
  const save = (): void => (button('Save changes') ?? button('Save rule'))!.click();
  const dialog = (): HTMLElement | null => document.querySelector('.p-dialog');
  const confirmInDialog = (label: string): void =>
    Array.from(dialog()!.querySelectorAll('button'))
      .find((b) => b.textContent?.trim() === label)!
      .click();
  const options = (): HTMLElement[] =>
    Array.from(document.querySelectorAll('[role="option"]:not(.p-select-option-group)'));
  const choose = async (field: string, name: string): Promise<void> => {
    fixture.nativeElement.querySelector(field).click();
    await settle();
    options()
      .find((o) => o.textContent?.trim() === name)!
      .click();
    await settle();
  };
  const pressEscape = (): void => {
    fixture.nativeElement
      .querySelector('app-side-panel aside')
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  };

  beforeEach(async () => {
    api = {
      getRules: vi.fn().mockReturnValue(of([netflix, fuel])),
      createRule: vi.fn().mockReturnValue(of(77)),
      updateRule: vi.fn().mockReturnValue(of(1)),
      deleteRule: vi.fn().mockReturnValue(of(undefined)),
      previewApply: vi.fn().mockReturnValue(of([change])),
      applyRules: vi.fn().mockReturnValue(of(3)),
      previewMatches: vi.fn().mockReturnValue(of(emptyPreview)),
    };
    getMerchants = vi.fn().mockReturnValue(of({ content: [kroger, netflixCo] }));
    toast = { success: vi.fn(), error: vi.fn(), info: vi.fn() };
    confirmation = { confirm: vi.fn() };
    await TestBed.configureTestingModule({
      imports: [MerchantRulesComponent, NoopAnimationsModule],
      providers: [
        SettingsGuard,
        { provide: MerchantRuleApiService, useValue: api },
        { provide: MerchantApiService, useValue: { getMerchants } },
        { provide: ToastService, useValue: toast },
        {
          provide: ConfirmationService,
          useValue: { ...confirmation, requireConfirmation$: NEVER },
        },
      ],
    }).compileComponents();
    guard = TestBed.inject(SettingsGuard);
  });

  it('should show rules by priority with their keywords, merchant, limits and priority', async () => {
    await create();

    expect(rows()).toHaveLength(2);
    expect(rows()[0].textContent).toContain('kroger fuel');
    expect(rows()[0].textContent).toContain('fuelperks');
    expect(rows()[0].textContent).toContain('Kroger');
    expect(rows()[0].textContent).toContain('$10 or more');
    expect(rows()[0].textContent).toContain('Priority 5');
    expect(rows()[1].textContent).toContain('netflix');
    expect(text()).toContain('Merchant rules');
    expect(text()).toContain('2 rules');
  });

  it('should show how the keywords combine between them', async () => {
    api.getRules.mockReturnValue(of([rule(3, 0, ['a', 'b'], kroger, { matchType: 'AND' })]));

    await create();

    expect(rows()[0].textContent).toContain('and');
  });

  it('should load the merchants the way the import review step does', async () => {
    await create();

    expect(getMerchants).toHaveBeenCalledWith(null, { page: 0, size: 2000, sort: 'name' });
    button('Add rule')!.click();
    await settle();
    fixture.nativeElement.querySelector('#rule-merchant').click();
    await settle();
    expect(options().map((o) => o.textContent?.trim())).toEqual(['Kroger', 'Netflix']);
  });

  it('should say so, and keep working, when the merchants fail to load', async () => {
    getMerchants.mockReturnValue(throwError(() => new Error('boom')));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    await create();

    expect(toast.error).toHaveBeenCalledWith('Failed to load merchants.');
    expect(rows()).toHaveLength(2);
  });

  it('should render a rule with no merchant without throwing', async () => {
    api.getRules.mockReturnValue(of([rule(3, 0, ['starbucks'], null)]));

    await create();

    expect(rows()[0].textContent).toContain('No merchant');
  });

  it('should open a rule in the panel and return to overview on Close', async () => {
    await create();

    rows()[0].click();
    await settle();
    const opened = title();
    button('Close')!.click();
    await settle();
    const afterClose = title();
    rows()[1].click();
    await settle();
    pressEscape();
    await settle();

    expect(opened).toBe('Edit rule');
    expect(afterClose).toBe('Overview');
    expect(title()).toBe('Overview');
  });

  it('should filter by keyword and merchant name and say when nothing matches', async () => {
    await create();
    const search = (value: string): void => {
      const input: HTMLInputElement = fixture.nativeElement.querySelector('#rules-search');
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };

    search('fuelp');
    const byKeyword = rows().length;
    search('netfl');
    const byMerchant = rows().length;
    search('zzz');
    const none = text();
    button('Clear search')!.click();
    fixture.detectChanges();

    expect(byKeyword).toBe(1);
    expect(byMerchant).toBe(1);
    expect(none).toContain('No rules match');
    expect(rows()).toHaveLength(2);
  });

  it('should explain itself when there are no rules', async () => {
    api.getRules.mockReturnValue(of([]));

    await create();

    expect(text()).toContain('No rules yet');
    expect(title()).toBe('Add rule');
    expect(button('Back')).toBeUndefined();
  });

  it('should save an edited rule with its id and merchant, keep it open and say so', async () => {
    await create();
    rows()[0].click();
    await settle();
    makeDirty();

    save();
    await settle();

    expect(api.updateRule).toHaveBeenCalledWith(
      expect.objectContaining({ id: 2, keywords: ['diesel'], priority: 5, merchantId: 6 }),
    );
    expect(toast.success).toHaveBeenCalledWith('Rule saved');
    expect(title()).toBe('Edit rule');
    expect(selected()).toContain('kroger fuel');
    expect(api.getRules).toHaveBeenCalledTimes(2);
    expect(guard.dirty()).toBe(false);
  });

  it('should add a rule, open it and say so', async () => {
    await create();
    button('Add rule')!.click();
    await settle();
    await choose('#rule-merchant', 'Kroger');
    type('#rule-keywords', 'costco, sams');
    api.getRules.mockReturnValue(of([netflix, fuel, rule(77, 0, ['costco', 'sams'], kroger)]));

    save();
    await settle();

    expect(api.createRule).toHaveBeenCalledWith({
      keywords: ['costco', 'sams'],
      matchType: 'OR',
      merchantId: 6,
      priority: 0,
      minAmount: null,
      maxAmount: null,
    });
    expect(toast.success).toHaveBeenCalledWith('Rule added');
    expect(selected()).toContain('costco');
    expect(title()).toBe('Edit rule');
  });

  it('should not send a rule without a merchant', async () => {
    await create();
    button('Add rule')!.click();
    await settle();
    type('#rule-keywords', 'costco');

    save();
    await settle();

    expect(api.createRule).not.toHaveBeenCalled();
    expect(text()).toContain('Choose a merchant.');
  });

  it('should not send a second create while the reload after an add is pending', async () => {
    await create();
    button('Add rule')!.click();
    await settle();
    await choose('#rule-merchant', 'Kroger');
    type('#rule-keywords', 'costco');
    api.getRules.mockReturnValue(new Subject<MerchantRule[]>());

    save();
    await settle();
    save();
    await settle();

    expect(api.createRule).toHaveBeenCalledTimes(1);
    expect(title()).toBe('Edit rule');
  });

  it('should show the server message and stay when saving fails', async () => {
    await create();
    rows()[0].click();
    await settle();
    api.updateRule.mockReturnValue(
      throwError(() => ({ status: 400, error: { detail: 'Too many keywords' } })),
    );
    vi.spyOn(console, 'error').mockImplementation(() => {});
    makeDirty();

    save();
    await settle();

    expect(text()).toContain('Too many keywords');
    expect(title()).toBe('Edit rule');
    expect(guard.dirty()).toBe(true);
  });

  it('should say the rule no longer exists when saving one deleted elsewhere', async () => {
    await create();
    rows()[0].click();
    await settle();
    api.updateRule.mockReturnValue(throwError(() => ({ status: 404, error: {} })));
    api.getRules.mockReturnValue(of([netflix]));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    makeDirty();

    save();
    await settle();

    expect(toast.info).toHaveBeenCalledWith('That rule no longer exists.');
    expect(rows()).toHaveLength(1);
    expect(title()).toBe('Overview');
  });

  it('should ask before discarding a dirty form on every route', async () => {
    await create();
    const routes: [string, () => void][] = [
      ['another row', () => rows()[1].click()],
      ['add', () => button('Add rule')!.click()],
      ['close', () => button('Close')!.click()],
      ['Escape', pressEscape],
    ];

    for (const [name, go] of routes) {
      rows()[0].click();
      await settle();
      makeDirty();
      confirmation.confirm.mockClear();
      go();

      expect(confirmation.confirm, name).toHaveBeenCalledTimes(1);
      expect(confirmation.confirm.mock.calls[0][0].header).toBe('Discard changes?');
      confirmation.confirm.mock.calls[0][0].accept!();
      await settle();
      button('Close')?.click();
      await settle();
    }
  });

  it('should tell the settings host when the form is dirty', async () => {
    await create();
    rows()[0].click();
    await settle();

    const clean = guard.dirty();
    makeDirty();

    expect(clean).toBe(false);
    expect(guard.dirty()).toBe(true);
  });

  it('should stop telling the settings host once it is destroyed', async () => {
    await create();
    rows()[0].click();
    await settle();
    makeDirty();

    fixture.destroy();

    expect(guard.dirty()).toBe(false);
  });

  it('should ask before deleting and remove the rule', async () => {
    await create();
    rows()[0].click();
    await settle();
    api.getRules.mockReturnValue(of([netflix]));

    button('Delete rule')!.click();
    const asked = confirmation.confirm.mock.calls[0][0];
    asked.accept!();
    await settle();

    expect(asked.message).toContain('kroger fuel');
    expect(api.deleteRule).toHaveBeenCalledWith(2);
    expect(toast.success).toHaveBeenCalledWith('Rule deleted');
    expect(title()).toBe('Overview');
    expect(rows()).toHaveLength(1);
  });

  it("should show the server's message and keep the rule when delete is refused", async () => {
    await create();
    rows()[0].click();
    await settle();
    api.deleteRule.mockReturnValue(throwError(() => ({ error: { detail: 'Rule is in use.' } })));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    button('Delete rule')!.click();
    confirmation.confirm.mock.calls[0][0].accept!();
    await settle();

    expect(toast.error).toHaveBeenCalledWith('Rule is in use.');
    expect(title()).toBe('Edit rule');
    expect(rows()).toHaveLength(2);
  });

  it('should finish every save after the page closes and say how it went', async () => {
    const value = { keywords: ['zed'], matchType: 'OR', priority: 0, merchantId: 6 };
    const gone = { status: 404 };
    const saves: [
      string,
      { mockReturnValue(value: never): unknown },
      () => void,
      string,
      string,
    ][] = [
      [
        'add',
        api.createRule,
        () => component.saveRule(value as never),
        'Rule added',
        'That rule no longer exists.',
      ],
      [
        'edit',
        api.updateRule,
        () => component.saveRule({ ...value, id: 1 } as never),
        'Rule saved',
        'That rule no longer exists.',
      ],
      [
        'delete',
        api.deleteRule,
        () => {
          component.openRule(component['rules']()[0]);
          component.deleteSelected();
          confirmation.confirm.mock.calls.at(-1)![0].accept!();
        },
        'Rule deleted',
        'That rule no longer exists.',
      ],
      [
        'apply',
        api.applyRules,
        () => component.confirmApply(),
        '3 transactions got a merchant.',
        'Failed to apply rules.',
      ],
    ];
    for (const [name, request, start, done, whenGone] of saves) {
      for (const error of [null, { status: 400, error: { detail: 'Refused' } }, gone]) {
        await create();
        const pending = new Subject<unknown>();
        request.mockReturnValue(pending as never);
        start();
        toast.success.mockClear();
        toast.error.mockClear();
        api.getRules.mockClear();

        fixture.destroy();
        if (error) pending.error(error);
        else pending.next(3);

        expect(toast.success.mock.calls, name).toEqual(error ? [] : [[done]]);
        const reason: string = error === gone ? whenGone : 'Refused';
        expect(toast.error.mock.calls, name).toEqual(error ? [[reason]] : []);
        expect(api.getRules, name).not.toHaveBeenCalled();
      }
    }
  });

  it('should apply the rules once when asked twice', async () => {
    await create();
    api.applyRules.mockReturnValue(new Subject<never>());

    component.confirmApply();
    component.confirmApply();
    component.openApplyPreview();

    expect(api.applyRules).toHaveBeenCalledTimes(1);
    expect(api.previewApply).not.toHaveBeenCalled();
  });

  it('should block a second save while one is in flight', async () => {
    await create();
    api.updateRule.mockReturnValue(new Subject<number>());
    rows()[0].click();
    await settle();
    makeDirty();

    save();
    save();
    await settle();
    button('Saving...')!.click();

    expect(api.updateRule).toHaveBeenCalledTimes(1);
  });

  it('should block a second delete while one is in flight', async () => {
    await create();
    api.deleteRule.mockReturnValue(new Subject<void>());
    rows()[0].click();
    await settle();

    button('Delete rule')!.click();
    const asked = confirmation.confirm.mock.calls[0][0];
    asked.accept!();
    asked.accept!();

    expect(api.deleteRule).toHaveBeenCalledTimes(1);
  });

  it('should show a skeleton on the first load and dim on a reload', async () => {
    const first = new Subject<MerchantRule[]>();
    api.getRules.mockReturnValue(first);
    fixture = TestBed.createComponent(MerchantRulesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    const skeleton = fixture.nativeElement.querySelector('p-skeleton');
    first.next([netflix, fuel]);
    first.complete();
    await settle();
    api.getRules.mockReturnValue(new Subject<MerchantRule[]>());
    component.loadRules();
    await settle();

    expect(skeleton).not.toBeNull();
    expect(fixture.nativeElement.querySelector('p-skeleton')).toBeNull();
    expect(isBusy()).toBe(true);
    expect(rows()).toHaveLength(2);
  });

  it('should show the error state, with a retry, when the first load fails', async () => {
    api.getRules.mockReturnValue(throwError(() => new Error('boom')));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    await create();

    expect(fixture.debugElement.query(By.css('app-page-error-state'))).not.toBeNull();
    expect(toast.error).not.toHaveBeenCalled();
    expect(rows()).toHaveLength(0);
  });

  it('should keep the open form, with a retry line, when a reload fails', async () => {
    await create();
    rows()[0].click();
    await settle();
    api.getRules.mockReturnValue(throwError(() => new Error('boom')));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    component.loadRules();
    await settle();

    expect(fixture.nativeElement.querySelector('[data-testid="reload-failed"]')).not.toBeNull();
    expect(title()).toBe('Edit rule');
    expect(rows()).toHaveLength(2);
  });

  it('should return to overview with a toast when the shown rule vanished', async () => {
    await create();
    rows()[0].click();
    await settle();
    api.getRules.mockReturnValue(of([netflix]));

    component.loadRules();
    await settle();

    expect(toast.info).toHaveBeenCalledWith('That rule no longer exists.');
    expect(title()).toBe('Overview');
  });

  describe('apply', () => {
    it('should preview the changes with the merchant and the deciding rule, then apply and say how many', async () => {
      await create();

      button('Apply rules')!.click();
      await settle();
      const shown = dialog()!.textContent!.replace(/\s+/g, ' ');
      confirmInDialog('Apply 1 change');
      await settle();

      expect(shown).toContain('Apply merchant rules');
      expect(shown).toContain('Decided by');
      expect(shown).toContain('KROGER FUEL #12');
      expect(shown).toContain('Unset');
      expect(shown).toContain('Kroger');
      expect(shown).toContain('a rule with keywords "kroger fuel", "fuelperks" (priority 5)');
      expect(api.applyRules).toHaveBeenCalled();
      expect(toast.success).toHaveBeenCalledWith('3 transactions got a merchant.');
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(dialog()).toBeNull();
      });
    });

    it('should say "1 transaction" for a single change', async () => {
      api.applyRules.mockReturnValue(of(1));
      await create();

      button('Apply rules')!.click();
      await settle();
      confirmInDialog('Apply 1 change');

      expect(toast.success).toHaveBeenCalledWith('1 transaction got a merchant.');
    });

    it('should say when no transaction would change', async () => {
      api.previewApply.mockReturnValue(of([]));
      await create();

      button('Apply rules')!.click();
      await settle();

      expect(toast.info).toHaveBeenCalledWith(
        'No transactions without a merchant match your current rules.',
      );
      expect(dialog()).toBeNull();
    });

    it("should show the server's message when the preview or the apply fails", async () => {
      await create();
      vi.spyOn(console, 'error').mockImplementation(() => {});
      api.applyRules.mockReturnValue(throwError(() => ({ error: {} })));
      api.previewApply.mockReturnValueOnce(throwError(() => ({ error: { detail: 'No preview' } })));

      button('Apply rules')!.click();
      await settle();
      const afterFailedPreview = dialog();
      button('Apply rules')!.click();
      await settle();
      confirmInDialog('Apply 1 change');
      await settle();

      expect(afterFailedPreview).toBeNull();
      expect(toast.error).toHaveBeenCalledWith('No preview');
      expect(toast.error).toHaveBeenCalledWith('Failed to apply rules.');
      expect(dialog()).not.toBeNull();
    });
  });

  it('should move focus into the panel and back to the opener', async () => {
    await create();
    document.body.appendChild(fixture.nativeElement);
    const opener = rows()[0];
    opener.focus();

    opener.click();
    await settle();
    await new Promise((resolve) => setTimeout(resolve));
    const inPanel = document.activeElement?.tagName;
    button('Close')!.click();
    await settle();
    await new Promise((resolve) => setTimeout(resolve));

    expect(inPanel).toBe('ASIDE');
    expect(document.activeElement).toBe(rows()[0]);
    fixture.nativeElement.remove();
  });

  describe('match list', () => {
    const matchList = (): HTMLElement | null =>
      fixture.nativeElement.querySelector('app-rule-match-list');
    const lastDraft = (): MerchantRuleDraft | undefined =>
      api.previewMatches.mock.calls[api.previewMatches.mock.calls.length - 1]?.[0];
    const elapse = (): void => {
      fixture.detectChanges();
      vi.advanceTimersByTime(300);
      fixture.detectChanges();
    };

    afterEach(() => vi.useRealTimers());

    it('should preview a new draft with the chosen merchant, in merchant wording', async () => {
      await create();
      button('Add rule')!.click();
      await settle();
      await choose('#rule-merchant', 'Kroger');
      vi.useFakeTimers();
      api.previewMatches.mockReturnValue(
        of({
          ...emptyPreview,
          targetMerchantName: 'Kroger',
          totalMatches: 1,
          willAssignCount: 1,
          rows: [
            {
              transactionId: 4,
              date: '2026-10-05T00:00:00Z',
              description: 'KROGER #431',
              amount: -20,
              accountName: 'Checking',
              currentMerchant: null,
              verdict: 'WILL_ASSIGN',
              otherRules: [],
              winningRule: null,
            },
          ],
        } as MerchantRuleMatchPreview),
      );

      type('#rule-keywords', 'kroger');
      elapse();
      fixture.detectChanges();

      expect(lastDraft()).toEqual(
        expect.objectContaining({ ruleId: null, keywords: ['kroger'], merchantId: 6 }),
      );
      expect(matchList()!.textContent).toContain('will be assigned to Kroger');
      expect(matchList()!.textContent).toContain('Will be assigned to Kroger');
    });

    it("should show the match list while editing and send the edited rule's id", async () => {
      await create();
      vi.useFakeTimers();

      rows()[0].click();
      elapse();

      expect(matchList()).not.toBeNull();
      expect(lastDraft()).toEqual(
        expect.objectContaining({
          ruleId: 2,
          keywords: ['kroger fuel', 'fuelperks'],
          merchantId: 6,
        }),
      );
    });

    it('should ask to fix the keywords, sending nothing, when there are too many', async () => {
      await create();
      button('Add rule')!.click();
      await settle();
      vi.useFakeTimers();
      const before = api.previewMatches.mock.calls.length;

      type('#rule-keywords', Array.from({ length: 21 }, (_, i) => `k${i}`).join(', '));
      elapse();

      expect(matchList()!.textContent).toContain('Fix the keywords to see matches');
      expect(api.previewMatches.mock.calls.length).toBe(before);
    });

    it('should clear the draft when the panel closes', async () => {
      await create();
      rows()[0].click();
      await settle();
      expect(matchList()).not.toBeNull();
      button('Close')!.click();
      await settle();
      const afterClose = matchList();
      vi.useFakeTimers();
      const before = api.previewMatches.mock.calls.length;

      button('Add rule')!.click();
      elapse();

      expect(afterClose).toBeNull();
      expect(matchList()).not.toBeNull();
      expect(api.previewMatches.mock.calls.length).toBe(before);
    });
  });

  describe('a slow save that finishes after another panel was opened (PF-1185)', () => {
    const discard = (): void => confirmation.confirm.mock.lastCall![0].accept!();

    it.each(['save', 'delete'] as const)(
      'should leave the other panel and its edits alone after %s',
      async (action) => {
        await create();
        const response = new Subject<never>();
        api.updateRule.mockReturnValue(response);
        api.deleteRule.mockReturnValue(response);
        rows()[0].click();
        await settle();
        makeDirty();
        if (action === 'save') save();
        else {
          button('Delete rule')!.click();
          discard();
        }
        rows()[1].click();
        discard();
        await settle();
        const opened = selected();
        makeDirty();
        api.getRules.mockClear();

        response.next(undefined as never);
        response.complete();
        await settle();

        expect(opened).toBeTruthy();
        expect(selected()).toBe(opened);
        expect(guard.dirty()).toBe(true);
        expect(toast.success).toHaveBeenCalledTimes(1);
        expect(api.getRules).toHaveBeenCalledTimes(1);
      },
    );

    it('should show a failed save as a message, not inside the other panel', async () => {
      await create();
      const response = new Subject<never>();
      api.updateRule.mockReturnValue(response);
      rows()[0].click();
      await settle();
      makeDirty();
      save();
      rows()[1].click();
      discard();
      await settle();

      response.error({ status: 400, error: { detail: 'Not allowed' } });
      await settle();

      expect(toast.error).toHaveBeenCalledExactlyOnceWith('Not allowed');
      expect(fixture.nativeElement.querySelector('aside').textContent).not.toContain('Not allowed');
    });
  });
});
