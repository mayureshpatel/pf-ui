import { vi, Mock, Mocked } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { By } from '@angular/platform-browser';
import { NEVER, of, Subject, throwError } from 'rxjs';
import { Confirmation, ConfirmationService } from 'primeng/api';
import { CategoryApiService } from '@features/categories/services/category-api.service';
import { ToastService } from '@core/services/toast.service';
import { Category, CategoryGroup } from '@models/category.model';
import { CategoryRule, RuleDraft, RuleMatchPreview } from '@models/category-rule.model';
import { CategoryRulesComponent } from './category-rules.component';
import { CategoryRuleApiService } from './services/category-rule-api.service';
import { SettingsGuard } from '../settings.guard';

const gas = { id: 6, name: 'Gas', color: '' } as Category;
const streaming = { id: 7, name: 'Streaming', color: '' } as Category;
const groups: CategoryGroup[] = [
  { parent: { id: 1, name: 'Bills' } as Category, items: [gas, streaming] },
];
const rule = (
  id: number,
  priority: number,
  keywords: string[],
  category: Category | null,
  over: Partial<CategoryRule> = {},
): CategoryRule =>
  ({
    id,
    userId: 1,
    keywords,
    matchType: 'OR',
    priority,
    category,
    minAmount: null,
    maxAmount: null,
    ...over,
  }) as CategoryRule;
const netflix = rule(1, 1, ['netflix'], streaming);
const shell = rule(2, 5, ['shell', 'chevron'], gas, { minAmount: 10 });

const emptyPreview: RuleMatchPreview = {
  totalMatches: 0,
  willCategorizeCount: 0,
  losesToOtherRuleCount: 0,
  alreadyCategorizedCount: 0,
  truncated: false,
  rows: [],
};

describe('CategoryRulesComponent', () => {
  let fixture: ComponentFixture<CategoryRulesComponent>;
  let component: CategoryRulesComponent;
  let api: Mocked<
    Pick<
      CategoryRuleApiService,
      | 'getRules'
      | 'createRule'
      | 'updateRule'
      | 'deleteRule'
      | 'previewApply'
      | 'applyRules'
      | 'previewMatches'
    >
  >;
  let toast: Mocked<Pick<ToastService, 'success' | 'error' | 'info'>>;
  let confirmation: { confirm: Mock<(c: Confirmation) => void> };
  let guard: SettingsGuard;

  async function create(): Promise<void> {
    fixture = TestBed.createComponent(CategoryRulesComponent);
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
      getRules: vi.fn().mockReturnValue(of([netflix, shell])),
      createRule: vi.fn().mockReturnValue(of(77)),
      updateRule: vi.fn().mockReturnValue(of(2)),
      deleteRule: vi.fn().mockReturnValue(of(undefined)),
      previewApply: vi
        .fn()
        .mockReturnValue(of([{ description: 'NETFLIX', oldValue: 'None', newValue: 'Streaming' }])),
      applyRules: vi.fn().mockReturnValue(of(undefined)),
      previewMatches: vi.fn().mockReturnValue(of(emptyPreview)),
    };
    toast = { success: vi.fn(), error: vi.fn(), info: vi.fn() };
    confirmation = { confirm: vi.fn() };
    await TestBed.configureTestingModule({
      imports: [CategoryRulesComponent, NoopAnimationsModule],
      providers: [
        SettingsGuard,
        { provide: CategoryRuleApiService, useValue: api },
        {
          provide: CategoryApiService,
          useValue: { getGroupedCategories: vi.fn().mockReturnValue(of(groups)) },
        },
        { provide: ToastService, useValue: toast },
        {
          provide: ConfirmationService,
          useValue: { ...confirmation, requireConfirmation$: NEVER },
        },
      ],
    }).compileComponents();
    guard = TestBed.inject(SettingsGuard);
  });

  it('should show rules by priority with their keywords, category and limits', async () => {
    await create();

    expect(rows()).toHaveLength(2);
    expect(rows()[0].textContent).toContain('shell');
    expect(rows()[0].textContent).toContain('chevron');
    expect(rows()[0].textContent).toContain('Gas');
    expect(rows()[0].textContent).toContain('$10 or more');
    expect(rows()[0].textContent).toContain('Priority 5');
    expect(rows()[1].textContent).toContain('netflix');
    expect(text()).toContain('2 rules');
  });

  it('should render a rule with no category without throwing (PF-191)', async () => {
    api.getRules.mockReturnValue(of([rule(3, 0, ['starbucks'], null)]));

    await create();

    expect(rows()[0].textContent).toContain('Uncategorized');
  });

  it('should open a rule in the panel and return to overview on Back and Close', async () => {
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

  it('should filter by keyword and category name and say when nothing matches', async () => {
    await create();
    const search = (value: string): void => {
      const input: HTMLInputElement = fixture.nativeElement.querySelector('#rules-search');
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };

    search('chev');
    const byKeyword = rows().length;
    search('stream');
    const byCategory = rows().length;
    search('zzz');
    const none = text();
    button('Clear search')!.click();
    fixture.detectChanges();

    expect(byKeyword).toBe(1);
    expect(byCategory).toBe(1);
    expect(none).toContain('No rules match');
    expect(rows()).toHaveLength(2);
  });

  it('should save an edited rule with its id, keep it open and say so', async () => {
    await create();
    rows()[0].click();
    await settle();
    makeDirty();

    save();
    await settle();

    expect(api.updateRule).toHaveBeenCalledWith(
      expect.objectContaining({ id: 2, keywords: ['diesel'], priority: 5, categoryId: 6 }),
    );
    expect(toast.success).toHaveBeenCalledWith('Rule saved');
    expect(title()).toBe('Edit rule');
    expect(selected()).toContain('shell');
    expect(api.getRules).toHaveBeenCalledTimes(2);
    expect(guard.dirty()).toBe(false);
  });

  it('should keep the rule open after saving when the server answers an update with no id', async () => {
    await create();
    rows()[0].click();
    await settle();
    api.updateRule.mockReturnValue(of(undefined as unknown as number));
    makeDirty();

    save();
    await settle();
    component.loadRules();
    await settle();

    expect(selected()).toContain('shell');
    expect(title()).toBe('Edit rule');
    expect(toast.info).not.toHaveBeenCalled();
  });

  it('should not trap a phone user in a full-screen sheet when there are no rules', async () => {
    api.getRules.mockReturnValue(of([]));

    await create();
    const empty = fixture.nativeElement.querySelector('aside').className;
    api.getRules.mockReturnValue(of([netflix, shell]));
    component.loadRules();
    await settle();
    rows()[0].click();
    await settle();
    const open = fixture.nativeElement.querySelector('aside').className;

    expect(empty).not.toContain('fixed');
    expect(open).toContain('fixed');
  });

  it('should select the saved rule at once so a click during the reload is not overwritten', async () => {
    await create();
    rows()[0].click();
    await settle();
    makeDirty();
    const reload = new Subject<CategoryRule[]>();
    api.getRules.mockReturnValue(reload);

    save();
    await settle();
    const duringReload = selected();
    rows()[1].click();
    await settle();
    reload.next([netflix, shell]);
    reload.complete();
    await settle();

    expect(duringReload).toContain('shell');
    expect(selected()).toContain('netflix');
    expect(title()).toBe('Edit rule');
  });

  it('should not send a second create while the reload after an add is pending', async () => {
    await create();
    button('Add rule')!.click();
    await settle();
    await choose('#rule-category', 'Gas');
    type('#rule-keywords', 'costco');
    api.getRules.mockReturnValue(new Subject<CategoryRule[]>());

    save();
    await settle();
    save();
    await settle();

    expect(api.createRule).toHaveBeenCalledTimes(1);
    expect(title()).toBe('Edit rule');
  });

  it('should say the rule no longer exists when saving or deleting one deleted elsewhere', async () => {
    await create();
    rows()[0].click();
    await settle();
    api.updateRule.mockReturnValue(
      throwError(() => ({ status: 403, error: { detail: 'Access Denied' } })),
    );
    api.getRules.mockReturnValue(of([netflix]));
    makeDirty();

    save();
    await settle();

    expect(text()).not.toContain('Access Denied');
    expect(toast.info).toHaveBeenCalledWith('That rule no longer exists.');
    expect(rows()).toHaveLength(1);
    expect(title()).toBe('Overview');
  });

  it('should say the rule no longer exists when deleting one deleted elsewhere', async () => {
    await create();
    rows()[0].click();
    await settle();
    api.deleteRule.mockReturnValue(
      throwError(() => ({ status: 404, error: { detail: 'Not found' } })),
    );
    api.getRules.mockReturnValue(of([netflix]));

    button('Delete rule')!.click();
    confirmation.confirm.mock.calls[0][0].accept!();
    await settle();

    expect(toast.error).not.toHaveBeenCalled();
    expect(toast.info).toHaveBeenCalledWith('That rule no longer exists.');
    expect(rows()).toHaveLength(1);
  });

  it('should add a rule, open it and say so', async () => {
    await create();
    api.getRules.mockReturnValue(of([netflix, shell, rule(77, 0, ['costco'], gas)]));
    button('Add rule')!.click();
    await settle();
    await choose('#rule-category', 'Gas');
    type('#rule-keywords', 'costco');

    save();
    await settle();

    expect(api.createRule).toHaveBeenCalledWith(
      expect.objectContaining({ keywords: ['costco'], categoryId: 6 }),
    );
    expect(toast.success).toHaveBeenCalledWith('Rule added');
    expect(title()).toBe('Edit rule');
    expect(selected()).toContain('costco');
  });

  it('should show the server message and stay when saving fails', async () => {
    await create();
    rows()[0].click();
    await settle();
    api.updateRule.mockReturnValue(throwError(() => ({ error: { detail: 'Rule not found.' } })));
    makeDirty();

    save();
    await settle();

    expect(text()).toContain('Rule not found.');
    expect(button('Saving...')).toBeUndefined();
    expect(button('Save changes')).toBeDefined();
    expect(title()).toBe('Edit rule');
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

  it('should ask before deleting and remove the rule', async () => {
    await create();
    rows()[0].click();
    await settle();
    api.getRules.mockReturnValue(of([netflix]));

    button('Delete rule')!.click();
    const asked = confirmation.confirm.mock.calls[0][0];
    asked.accept!();
    await settle();

    expect(asked.message).toContain('shell');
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

    button('Delete rule')!.click();
    confirmation.confirm.mock.calls[0][0].accept!();
    await settle();

    expect(toast.error).toHaveBeenCalledWith('Rule is in use.');
    expect(title()).toBe('Edit rule');
    expect(rows()).toHaveLength(2);
  });

  it('should finish every save after the page closes and say how it went', async () => {
    const value = { keywords: ['zed'], matchType: 'OR', priority: 0, categoryId: 1 };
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
        'Rules successfully applied to transactions.',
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

  it('should tell the settings host that edits being saved are not lost by leaving', async () => {
    await create();
    api.updateRule.mockReturnValue(new Subject<number>());
    rows()[0].click();
    await settle();
    makeDirty();
    const before = guard.losesEdits();

    save();

    expect(before).toBe(true);
    expect(guard.losesEdits()).toBe(false);
    expect(guard.dirty()).toBe(true);
  });

  it('should block a second save while one is in flight', async () => {
    await create();
    const pending = new Subject<number>();
    api.updateRule.mockReturnValue(pending);
    rows()[0].click();
    await settle();
    makeDirty();

    save();
    save();
    await settle();
    button('Saving...')!.click();
    fixture.nativeElement
      .querySelector('aside form')
      .dispatchEvent(new Event('submit', { cancelable: true }));

    expect(api.updateRule).toHaveBeenCalledTimes(1);
    expect(button('Saving...')).toBeDefined();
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
    const first = new Subject<CategoryRule[]>();
    api.getRules.mockReturnValue(first);
    fixture = TestBed.createComponent(CategoryRulesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    const skeleton = fixture.nativeElement.querySelector('p-skeleton');
    first.next([netflix, shell]);
    first.complete();
    await settle();
    const second = new Subject<CategoryRule[]>();
    api.getRules.mockReturnValue(second);
    component.loadRules();
    await settle();

    expect(skeleton).not.toBeNull();
    expect(fixture.nativeElement.querySelector('p-skeleton')).toBeNull();
    expect(isBusy()).toBe(true);
    expect(rows()).toHaveLength(2);
  });

  it('should show the error state and clear stale rows when a reload fails', async () => {
    await create();
    api.getRules.mockReturnValue(throwError(() => new Error('boom')));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    component.loadRules();
    await settle();

    expect(fixture.debugElement.query(By.css('app-page-error-state'))).not.toBeNull();
    expect(rows()).toHaveLength(0);
  });

  it('should drop a slower response from an earlier load', async () => {
    await create();
    const slow = new Subject<CategoryRule[]>();
    const fast = new Subject<CategoryRule[]>();
    api.getRules.mockReturnValueOnce(slow).mockReturnValueOnce(fast);

    component.loadRules();
    component.loadRules();
    fast.next([netflix]);
    fast.complete();
    slow.next([netflix, shell]);
    slow.complete();
    await settle();

    expect(rows()).toHaveLength(1);
    expect(isBusy()).toBe(false);
  });

  it('should open Add with no Back when there are no rules', async () => {
    api.getRules.mockReturnValue(of([]));

    await create();

    expect(title()).toBe('Add rule');
    expect(text()).toContain('No rules yet');
    expect(button('Back')).toBeUndefined();
    expect(button('Close')).toBeUndefined();
    expect(toast.info).not.toHaveBeenCalled();
  });

  it('should return to overview with a toast when the shown rule vanished', async () => {
    await create();
    rows()[0].click();
    await settle();
    api.getRules.mockReturnValue(of([netflix]));

    component.loadRules();
    await settle();

    expect(title()).toBe('Overview');
    expect(toast.info).toHaveBeenCalledWith('That rule no longer exists.');
  });

  it('should preview and apply the rules', async () => {
    await create();

    button('Apply rules')!.click();
    await settle();
    const shown = dialog()?.textContent;
    confirmInDialog('Apply 1 change');
    await settle();

    expect(shown).toContain('NETFLIX');
    expect(shown).toContain('Streaming');
    expect(api.applyRules).toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith('Rules successfully applied to transactions.');
  });

  it('should say when no pending transactions match', async () => {
    api.previewApply.mockReturnValue(of([]));
    await create();

    button('Apply rules')!.click();
    await settle();

    expect(toast.info).toHaveBeenCalledWith('No pending transactions match your current rules.');
    expect(dialog()).toBeNull();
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
    const lastDraft = (): RuleDraft | undefined =>
      api.previewMatches.mock.calls[api.previewMatches.mock.calls.length - 1]?.[0];

    const manyKeywords = (n: number): string =>
      Array.from({ length: n }, (_, i) => `k${i}`).join(', ');
    const elapse = (): void => {
      fixture.detectChanges();
      vi.advanceTimersByTime(300);
      fixture.detectChanges();
    };

    afterEach(() => vi.useRealTimers());

    it('should show the match list while adding a rule', async () => {
      await create();
      expect(matchList()).toBeNull();
      button('Add rule')!.click();
      await settle();
      vi.useFakeTimers();

      type('#rule-keywords', 'costco');
      elapse();

      expect(matchList()).not.toBeNull();
      expect(lastDraft()).toEqual(expect.objectContaining({ ruleId: null, keywords: ['costco'] }));
    });

    it("should show the match list while editing and send the edited rule's id", async () => {
      await create();
      vi.useFakeTimers();

      rows()[0].click();
      elapse();

      expect(matchList()).not.toBeNull();
      expect(lastDraft()).toEqual(
        expect.objectContaining({ ruleId: 2, keywords: ['shell', 'chevron'] }),
      );
    });

    it('should preview the second rule when switching straight from one rule to another', async () => {
      await create();
      vi.useFakeTimers();
      rows()[0].click();
      elapse();
      expect(lastDraft()).toEqual(expect.objectContaining({ ruleId: 2 }));

      rows()[1].click();
      elapse();

      expect(lastDraft()).toEqual(expect.objectContaining({ ruleId: 1, keywords: ['netflix'] }));
    });

    it('should ask to fix the keywords, sending nothing, when there are too many', async () => {
      await create();
      button('Add rule')!.click();
      await settle();
      vi.useFakeTimers();
      const before = api.previewMatches.mock.calls.length;

      type('#rule-keywords', manyKeywords(21));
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

  describe('after the review', () => {
    const openFirst = async (): Promise<void> => {
      rows()[0].focus();
      rows()[0].click();
      await settle();
    };

    it('should keep the open form, with a retry line, when a reload fails', async () => {
      await create();
      await openFirst();
      api.getRules.mockReturnValue(throwError(() => new Error('down')));

      component.loadRules();
      await settle();

      expect(fixture.nativeElement.querySelector('app-rule-edit-form')).toBeTruthy();
      expect(fixture.nativeElement.querySelector('app-page-error-state')).toBeNull();
      expect(rows()).toHaveLength(2);
      expect(fixture.nativeElement.querySelector('[data-testid="reload-failed"]')).toBeTruthy();
    });

    it('should clear the retry line once a reload works', async () => {
      await create();
      await openFirst();
      api.getRules.mockReturnValue(throwError(() => new Error('down')));
      component.loadRules();
      await settle();
      api.getRules.mockReturnValue(of([netflix, shell]));

      (
        fixture.nativeElement.querySelector(
          '[data-testid="reload-failed"] button',
        ) as HTMLButtonElement
      ).click();
      await settle();

      expect(fixture.nativeElement.querySelector('[data-testid="reload-failed"]')).toBeNull();
    });

    it('should say the rule is gone, then switch to Add, when a reload comes back empty', async () => {
      await create();
      await openFirst();
      api.getRules.mockReturnValue(of([]));

      component.loadRules();
      await settle();

      expect(toast.info).toHaveBeenCalledWith('That rule no longer exists.');
      expect(title()).toBe('Add rule');
    });

    it('should list a rule with a repeated keyword without a duplicate-key warning', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      api.getRules.mockReturnValue(of([rule(3, 0, ['coffee', 'coffee'], gas)]));
      await create();
      warn.mockClear();
      error.mockClear();
      api.getRules.mockReturnValue(of([rule(3, 1, ['coffee', 'coffee', 'tea'], gas)]));

      component.loadRules();
      await settle();

      expect(rows()[0].textContent).toContain('tea');
      const logged = [...warn.mock.calls, ...error.mock.calls].flat().map(String).join(' ');
      expect(logged).not.toContain('NG0955');
    });

    it('should put focus on the panel after a delete, not on the row that is about to vanish', async () => {
      await create();
      await openFirst();
      const reload = new Subject<CategoryRule[]>();
      api.getRules.mockReturnValue(reload);
      button('Delete rule')!.click();
      confirmation.confirm.mock.calls[0][0].accept!();

      await settle();
      reload.next([netflix]);
      reload.complete();
      await settle();

      const panel = fixture.nativeElement.querySelector('app-side-panel') as HTMLElement;
      expect(document.activeElement).not.toBe(document.body);
      expect(panel.contains(document.activeElement)).toBe(true);
    });

    it('should close the panel on Escape', async () => {
      await create();
      await openFirst();
      expect(title()).toBe('Edit rule');

      pressEscape();
      await settle();

      expect(title()).toBe('Overview');
    });

    it('should show the add form above the empty list on a phone, with no Back or Close', async () => {
      api.getRules.mockReturnValue(of([]));

      await create();

      const panel = fixture.nativeElement.querySelector('app-side-panel') as HTMLElement;
      expect(panel.className).toContain('order-first');
      expect(text()).toContain('No rules yet');
      expect(button('Back')).toBeUndefined();
      expect(button('Close')).toBeUndefined();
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
