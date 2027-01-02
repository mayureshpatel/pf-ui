import { vi, Mock, Mocked } from 'vitest';
import { ChangeDetectionStrategy, Component, output } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';
import { Confirmation, ConfirmationService } from 'primeng/api';

import { MerchantsComponent } from './merchants.component';
import { MerchantApiService } from '@core/services/merchant-api.service';
import { MerchantEditFormComponent } from './components/merchant-edit-form/merchant-edit-form.component';
import { UnlinkedGroupsComponent } from './components/unlinked-groups/unlinked-groups.component';
import { MerchantRulesSectionComponent } from '@features/rules/components/merchant-rules-section/merchant-rules-section.component';
import { RuleOfferComponent } from '@features/rules/components/rule-offer/rule-offer.component';
import { MerchantRulesComponent } from '@features/rules/merchant-rules/merchant-rules.component';
import { MerchantRuleApiService } from '@features/rules/merchant-rules/merchant-rule-api.service';
import { SettingsGuard } from '@core/services/settings.guard';
import { TransactionApiService } from '@features/transactions/services/transaction-api.service';
import { AuthService } from '@core/auth/auth.service';
import { ToastService } from '@core/services/toast.service';
import {
  DescriptionGroup,
  DescriptionLinkResult,
  DescriptionLinkUndoResult,
  LookAlikeWarning,
  Merchant,
  MerchantDescriptionLink,
  TransactionDescription,
} from '@models/merchant.model';
import { timesRead } from '../../testing/read-aloud';

const LINK_RESULT: DescriptionLinkResult = {
  merchantId: 1,
  linkedCount: 1,
  movedCount: 0,
  transactionsFilled: 0,
  linkChanges: [],
  filledTransactionIds: [],
};

const merchant = (id: number, name: string, over: Partial<Merchant> = {}): Merchant => ({
  id,
  userId: 1,
  name,
  city: null,
  state: null,
  postalCode: null,
  country: null,
  linkCount: 0,
  ...over,
});
const amazon = merchant(1, 'Amazon', { city: 'Seattle', state: 'WA', linkCount: 2 });
const costco = merchant(2, 'Costco', { linkCount: 1 });
const shell = merchant(3, 'Shell');
const list = [amazon, costco, shell];
const links: MerchantDescriptionLink[] = [
  { id: 10, merchantId: 1, description: 'AMZN MKTP' },
  { id: 11, merchantId: 1, description: 'AMAZON.COM' },
];
const row = (description: string, merchantId: number | null = null): TransactionDescription => ({
  description,
  transactionCount: 3,
  merchantId,
  merchantName: merchantId === null ? null : 'Someone',
});
const group = (name: string, variants: string[] = [name]): DescriptionGroup => ({
  key: name.toLowerCase(),
  displayName: name,
  variantCount: variants.length,
  transactionCount: 3 * variants.length,
  variants: variants.map((v) => row(v)),
  similarKeys: [],
});
const page = <T>(content: T[], total = content.length) => ({
  content,
  page: { totalElements: total, totalPages: 1, number: 0, size: 20 },
});

@Component({
  selector: 'app-merchant-rules',
  standalone: true,
  template: '<p>merchant rules section</p>',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class MerchantRulesStubComponent {
  readonly openMerchant = output<Merchant>();
}

describe('MerchantsComponent', () => {
  let component: MerchantsComponent;
  let fixture: ComponentFixture<MerchantsComponent>;
  let mockApi: Mocked<
    Pick<
      MerchantApiService,
      | 'getMerchants'
      | 'createMerchant'
      | 'updateMerchant'
      | 'deleteMerchant'
      | 'getDescriptionLinks'
      | 'addDescriptionLink'
      | 'addDescriptionLinks'
      | 'deleteDescriptionLink'
      | 'suggestMerchants'
      | 'checkDescriptionLinks'
      | 'undoDescriptionLinks'
    >
  >;
  let mockTransactions: Mocked<
    Pick<TransactionApiService, 'getDescriptions' | 'getDescriptionGroups'>
  >;
  let mockToast: Mocked<Pick<ToastService, 'success' | 'error'>>;
  let mockRuleApi: Mocked<
    Pick<
      MerchantRuleApiService,
      'coverage' | 'previewMatches' | 'createRule' | 'createAndApply' | 'getRulesForMerchant'
    >
  >;
  let mockConfirmation: {
    confirm: Mock<(confirmation: Confirmation) => void>;
    requireConfirmation$: Subject<Confirmation | null>;
  };
  let mockRouter: Mocked<Pick<Router, 'navigate'>>;
  let queryParams: BehaviorSubject<Params>;
  let startParams: Params = {};

  const confirmAccept = (index = 0): void =>
    mockConfirmation.confirm.mock.calls[index][0].accept!();
  const dirtyForm = (): void => {
    fixture.detectChanges();
    const form = fixture.debugElement.query(By.directive(MerchantEditFormComponent))
      .componentInstance as MerchantEditFormComponent;
    form.form.markAsDirty();
  };
  const aside = (): HTMLElement => fixture.nativeElement.querySelector('app-side-panel aside');

  afterEach(() => vi.unstubAllGlobals());

  beforeEach(async () => {
    mockApi = {
      getMerchants: vi.fn().mockReturnValue(of(page(list, 312))),
      createMerchant: vi.fn().mockReturnValue(of(99)),
      updateMerchant: vi.fn().mockReturnValue(of(1)),
      deleteMerchant: vi.fn().mockReturnValue(of(undefined)),
      getDescriptionLinks: vi.fn().mockReturnValue(of(links)),
      addDescriptionLink: vi.fn().mockReturnValue(of(LINK_RESULT)),
      addDescriptionLinks: vi.fn().mockReturnValue(of(LINK_RESULT)),
      deleteDescriptionLink: vi.fn().mockReturnValue(of(undefined)),
      suggestMerchants: vi.fn().mockReturnValue(of([])),
      checkDescriptionLinks: vi.fn().mockReturnValue(of({ merchantId: 1, warnings: [] })),
      undoDescriptionLinks: vi.fn().mockReturnValue(
        of({
          linksRestored: 1,
          linksSkipped: 0,
          transactionsRestored: 0,
          skippedTransactionIds: [],
        }),
      ),
    };
    mockTransactions = {
      getDescriptions: vi
        .fn()
        .mockImplementation((p: { unlinkedOnly?: boolean; size: number }) =>
          p.size === 1
            ? of(page([], p.unlinkedOnly ? 47 : 100))
            : of(page([row('AMZN MKTP'), row('COSTCO #12', 2)], 2)),
        ),
      getDescriptionGroups: vi.fn().mockReturnValue(
        of({
          content: [
            {
              key: 'kroger fuel ctr',
              displayName: 'KROGER FUEL CTR',
              variantCount: 1,
              transactionCount: 3,
              variants: [row('KROGER FUEL CTR #1')],
              similarKeys: [],
            },
          ],
          page: { totalElements: 1, totalPages: 1, number: 0, size: 25 },
          unlinkedDescriptionCount: 45,
        }),
      ),
    };
    mockToast = { success: vi.fn(), error: vi.fn() };
    mockRuleApi = {
      coverage: vi.fn().mockReturnValue(of({ merchantId: 1, coveredDescriptions: [], rules: [] })),
      previewMatches: vi.fn().mockReturnValue(new Subject()),
      createRule: vi.fn().mockReturnValue(of(9)),
      createAndApply: vi.fn(),
      getRulesForMerchant: vi.fn().mockReturnValue(
        of([
          {
            id: 7,
            userId: 1,
            keywords: ['amzn'],
            matchType: 'OR',
            priority: 0,
            merchant: amazon,
            minAmount: null,
            maxAmount: null,
          },
        ]),
      ),
    };
    mockConfirmation = { confirm: vi.fn(), requireConfirmation$: new Subject() };
    mockRouter = { navigate: vi.fn() };
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockReturnValue({
        matches: true,
        addEventListener: (): void => undefined,
        removeEventListener: (): void => undefined,
      }),
    );
    queryParams = new BehaviorSubject<Params>(startParams);

    await TestBed.configureTestingModule({
      imports: [MerchantsComponent, NoopAnimationsModule],
      providers: [
        { provide: MerchantApiService, useValue: mockApi },
        { provide: TransactionApiService, useValue: mockTransactions },
        { provide: AuthService, useValue: { user: () => ({ id: 1 }) } },
        { provide: ToastService, useValue: mockToast },
        { provide: MerchantRuleApiService, useValue: mockRuleApi },
        { provide: ConfirmationService, useValue: mockConfirmation },
        { provide: Router, useValue: mockRouter },
        {
          provide: ActivatedRoute,
          useValue: {
            queryParams,
            get snapshot() {
              return { queryParams: startParams };
            },
          },
        },
      ],
    })
      .overrideComponent(MerchantsComponent, {
        remove: { imports: [MerchantRulesComponent] },
        add: { imports: [MerchantRulesStubComponent] },
      })
      .compileComponents();

    fixture = TestBed.createComponent(MerchantsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  describe('leaving during a save', () => {
    it('should finish every save after the page closes and say how it went', () => {
      const saves: [string, { mockReturnValue(value: never): unknown }, () => void, string][] = [
        [
          'add',
          mockApi.createMerchant,
          () => component.saveMerchant({ name: 'Zed' }),
          'Merchant added',
        ],
        [
          'edit',
          mockApi.updateMerchant,
          () => component.saveMerchant({ id: 1, name: 'Zed' }),
          'Merchant updated',
        ],
        [
          'delete',
          mockApi.deleteMerchant,
          () => {
            component.openMerchant(amazon);
            component.deleteMerchant();
            mockConfirmation.confirm.mock.calls.at(-1)![0].accept!();
          },
          'Merchant deleted',
        ],
        [
          'remove link',
          mockApi.deleteDescriptionLink,
          () => {
            component.openMerchant(amazon);
            component.removeLink(links[0]);
          },
          'Link removed',
        ],
      ];
      for (const [name, request, start, done] of saves) {
        for (const fails of [false, true]) {
          fixture = TestBed.createComponent(MerchantsComponent);
          component = fixture.componentInstance;
          fixture.detectChanges();
          const pending = new Subject<unknown>();
          request.mockReturnValue(pending as never);
          start();
          mockToast.success.mockClear();
          mockToast.error.mockClear();
          mockApi.getMerchants.mockClear();

          fixture.destroy();
          if (fails) pending.error({ status: 400, error: { detail: 'Refused' } });
          else pending.next(1);

          expect(mockToast.success.mock.calls, name).toEqual(fails ? [] : [[done]]);
          expect(mockToast.error.mock.calls, name).toEqual(fails ? [['Refused']] : []);
          expect(mockApi.getMerchants, name).not.toHaveBeenCalled();
        }
      }
    });
  });

  describe('loading', () => {
    it('should open on the overview with the merchant total and the unlinked figure', () => {
      expect(component.mode()).toBe('overview');
      expect(component.merchants().map((m) => m.name)).toEqual(['Amazon', 'Costco', 'Shell']);
      expect(component.totalRecords()).toBe(312);
      expect(component.unlinkedCount()).toBe(47);
      expect(component.hasTransactions()).toBe(true);
      expect(fixture.nativeElement.textContent).toContain('312 merchants');
    });

    it('should show the error page when the very first load fails', () => {
      mockApi.getMerchants.mockReturnValue(throwError(() => new Error('down')));

      fixture = TestBed.createComponent(MerchantsComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
      fixture.detectChanges();

      expect(component.merchants()).toEqual([]);
      expect(fixture.nativeElement.querySelector('app-page-error-state')).toBeTruthy();
    });

    it('should keep the search box and show an inline retry when a later load fails', () => {
      mockApi.getMerchants.mockReturnValue(throwError(() => new Error('down')));

      component.onSearchInput('amz');
      vi.useFakeTimers();
      vi.advanceTimersByTime(300);
      vi.useRealTimers();
      component.loadMerchants();
      fixture.detectChanges();

      const el: HTMLElement = fixture.nativeElement;
      expect(el.querySelector('app-page-error-state')).toBeNull();
      expect(el.querySelector('input[aria-label="Search merchants"]')).not.toBeNull();
      expect(el.querySelector('[data-testid="list-error"]')).not.toBeNull();
      expect(el.querySelector('[data-testid="page-status"]')?.textContent?.trim()).toBe(
        "Couldn't load merchants.",
      );
      expect(el.querySelector('app-merchant-overview')).not.toBeNull();
    });

    it('should reload and focus the search box when Retry is pressed', () => {
      mockApi.getMerchants.mockReturnValue(throwError(() => new Error('down')));
      component.page.set(1);
      component.loadMerchants();
      fixture.detectChanges();
      mockApi.getMerchants.mockClear();
      mockApi.getMerchants.mockReturnValue(of(page([amazon], 1)));

      (fixture.nativeElement as HTMLElement)
        .querySelector<HTMLButtonElement>('[data-testid="list-retry"]')
        ?.click();
      fixture.detectChanges();

      expect(mockApi.getMerchants).toHaveBeenCalledTimes(1);
      expect(document.activeElement).toBe(
        fixture.nativeElement.querySelector('input[aria-label="Search merchants"]'),
      );
    });

    it('should drop a slower response from an earlier load', () => {
      const pending: Subject<ReturnType<typeof page<Merchant>>>[] = [];
      mockApi.getMerchants.mockImplementation(() => {
        const request = new Subject<ReturnType<typeof page<Merchant>>>();
        pending.push(request);
        return request;
      });

      component.loadMerchants();
      component.loadMerchants();
      pending[1].next(page([shell]));
      pending[0].next(page([amazon]));

      expect(component.merchants().map((m) => m.name)).toEqual(['Shell']);
    });

    it('should keep the same panel element mounted across a reload', () => {
      const panel = fixture.nativeElement.querySelector('app-side-panel');

      component.loadMerchants();
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('app-side-panel')).toBe(panel);
    });
  });

  describe('search and paging', () => {
    it('should debounce the search, return to page 1 and pass the term to the api', () => {
      vi.useFakeTimers();
      component.setPage(2);
      mockApi.getMerchants.mockClear();

      component.onSearchInput('co');
      component.onSearchInput('cost');
      vi.advanceTimersByTime(300);

      expect(mockApi.getMerchants).toHaveBeenCalledTimes(1);
      expect(mockApi.getMerchants).toHaveBeenCalledWith('cost', { page: 0, size: 20 }, null);
      vi.useRealTimers();
    });

    it('should change page and leave the panel as it is', () => {
      component.openMerchant(amazon);
      mockApi.getMerchants.mockClear();

      component.setPage(1);

      expect(mockApi.getMerchants).toHaveBeenCalledWith(null, { page: 1, size: 20 }, null);
      expect(component.mode()).toBe('merchant');
      expect(component.selected()?.id).toBe(1);
    });

    it('should clear the search and reload from page 1', () => {
      component.searchTerm.set('zzz');
      mockApi.getMerchants.mockClear();

      component.clearSearch();

      expect(component.searchTerm()).toBe('');
      expect(mockApi.getMerchants).toHaveBeenCalledWith(null, { page: 0, size: 20 }, null);
    });

    it('should say what can be searched', () => {
      const search = fixture.nativeElement.querySelector(
        'input[aria-label="Search merchants"]',
      ) as HTMLInputElement;
      expect(search.placeholder).toBe('Search by name');
    });
  });

  describe('filter chips', () => {
    const chips = (): HTMLButtonElement[] =>
      Array.from(fixture.nativeElement.querySelectorAll('[data-testid="merchant-filter"]'));
    const count = (): string =>
      (
        fixture.nativeElement.querySelector('[data-testid="merchant-count"]')?.textContent ?? ''
      ).trim();

    it('should offer No links, No rules and Similar names, none pressed', () => {
      expect(chips().map((chip) => chip.textContent?.trim())).toEqual([
        'No links',
        'No rules',
        'Similar names',
      ]);
      expect(chips().map((chip) => chip.getAttribute('aria-pressed'))).toEqual([
        'false',
        'false',
        'false',
      ]);
    });

    it('should say "shown" for a filtered count when the full total is unknown', () => {
      component.merchantTotal.set(null);

      chips()[0].click();
      fixture.detectChanges();

      expect(count()).toMatch(/merchants? shown$/);
    });

    it('should load page 1 with the chosen filter, one at a time, and turn it off on a second click', () => {
      component.setPage(2);
      mockApi.getMerchants.mockClear();

      chips()[1].click();
      fixture.detectChanges();
      chips()[2].click();
      fixture.detectChanges();
      const pressed: (string | null)[] = chips().map((chip) => chip.getAttribute('aria-pressed'));
      chips()[2].click();
      fixture.detectChanges();

      expect(mockApi.getMerchants.mock.calls.map((call) => call[2])).toEqual([
        'NO_RULES',
        'SIMILAR_NAMES',
        null,
      ]);
      expect(mockApi.getMerchants).toHaveBeenCalledWith(null, { page: 0, size: 20 }, 'NO_RULES');
      expect(pressed).toEqual(['false', 'false', 'true']);
      expect(component.listFilter()).toBeNull();
    });

    it('should count the filtered merchants against the total, keeping the total intact', () => {
      mockApi.getMerchants.mockReturnValue(of(page([list[0]], 41)));

      component.toggleFilter('NO_RULES');
      fixture.detectChanges();

      expect(count()).toBe('41 of 312 merchants');
      expect(component.merchantTotal()).toBe(312);
    });

    it('should keep the count in view while a merchant is open', () => {
      component.openMerchant(amazon);
      fixture.detectChanges();

      expect(count()).toBe('312 merchants');
    });

    it('should say the filter found nothing, not switch to adding a first merchant', () => {
      mockApi.getMerchants.mockReturnValue(of(page([], 0)));

      component.toggleFilter('NO_LINKS');
      fixture.detectChanges();

      expect(component.mode()).toBe('overview');
      expect(fixture.nativeElement.querySelector('[data-testid="filter-empty"]')).not.toBeNull();
      expect(fixture.nativeElement.textContent).not.toContain('No merchants yet');
      expect(count()).toBe('0 of 312 merchants');
    });

    it('should show every merchant again from the empty filter', () => {
      mockApi.getMerchants.mockReturnValue(of(page([], 0)));
      component.toggleFilter('NO_LINKS');
      fixture.detectChanges();
      mockApi.getMerchants.mockReturnValue(of(page(list, 312)));

      (
        fixture.nativeElement.querySelector('[data-testid="clear-filter"]') as HTMLButtonElement
      ).click();
      fixture.detectChanges();

      expect(component.listFilter()).toBeNull();
      expect(mockApi.getMerchants).toHaveBeenLastCalledWith(null, { page: 0, size: 20 }, null);
      expect(count()).toBe('312 merchants');
    });
  });

  describe('after the review', () => {
    it('should not drop into add mode, or lose unsaved edits, when a search with no matches is cleared', () => {
      vi.useFakeTimers();
      component.openMerchant(amazon);
      dirtyForm();
      mockApi.getMerchants.mockReturnValue(of(page<Merchant>([], 0)));
      component.onSearchInput('zzz');
      vi.advanceTimersByTime(300);
      fixture.detectChanges();

      component.onSearchInput('');
      fixture.detectChanges();

      expect(component.mode()).toBe('merchant');
      expect(
        fixture.nativeElement.querySelector('input[aria-label="Search merchants"]'),
      ).not.toBeNull();
      expect(fixture.nativeElement.textContent).not.toContain('No merchants yet');
      vi.useRealTimers();
    });

    it('should leave the panel alone when a link batch finishes after the user has moved on', () => {
      const pending = new Subject<DescriptionLinkResult>();
      mockApi.addDescriptionLinks.mockReturnValue(pending);
      component.openMerchant(amazon);
      component.openPicker(amazon, false);
      component.onLink(['A']);
      component.back();
      component.back();
      component.openMerchant(costco);

      pending.next(LINK_RESULT);
      pending.complete();

      expect(component.linkFlow.lastLink()?.merchantId).toBe(1);
      expect(component.shownLastLink()).toBeNull();
      expect(component.mode()).toBe('merchant');
      expect(component.selected()?.id).toBe(2);
    });

    it('should not open the picker for a merchant created after the user pressed Back', () => {
      const pending = new Subject<number>();
      mockApi.createMerchant.mockReturnValue(pending);
      component.startAdd();
      component.saveMerchant({ name: 'Target' });
      component.back();

      pending.next(99);
      pending.complete();

      expect(mockToast.success).toHaveBeenCalledWith('Merchant added');
      expect(component.mode()).toBe('overview');
      expect(component.selected()).toBeNull();
    });
  });

  describe('panel modes', () => {
    it("should stack the merchant's Details, Rules and Linked descriptions in that order", () => {
      component.openMerchant(amazon);
      fixture.detectChanges();

      const headings: string[] = Array.from(
        aside().querySelectorAll('h3') as NodeListOf<HTMLElement>,
      ).map((h) => h.textContent!.trim());
      expect(headings).toEqual(['Details', 'Rules', 'Linked descriptions']);
      expect(mockRuleApi.getRulesForMerchant).toHaveBeenCalledWith(1);
    });

    it('should ask before moving away from a rule form with unsaved changes', async () => {
      component.openMerchant(amazon);
      fixture.detectChanges();
      const section: MerchantRulesSectionComponent = fixture.debugElement.query(
        By.directive(MerchantRulesSectionComponent),
      ).componentInstance;
      section.startAdd();
      fixture.detectChanges();
      const field: HTMLInputElement = aside().querySelector('#rule-keywords')!;
      field.value = 'amazon';
      field.dispatchEvent(new Event('input'));
      fixture.detectChanges();

      component.openMerchant(costco);
      const leaving: Promise<boolean> = component.canLeave();

      expect(component.selected()?.id).toBe(1);
      expect(mockConfirmation.confirm).toHaveBeenCalledTimes(1);
      expect(await leaving).toBe(false);
      confirmAccept(0);
      expect(component.selected()?.id).toBe(2);
    });

    it('should open a merchant, load its links, and return on Back, Close and Escape', () => {
      component.openMerchant(amazon);
      fixture.detectChanges();

      expect(component.mode()).toBe('merchant');
      expect(mockApi.getDescriptionLinks).toHaveBeenCalledWith(1);
      expect(component.links()).toEqual(links);

      component.back();
      expect(component.mode()).toBe('overview');
      component.openMerchant(amazon);
      component.onPanelClose();
      expect(component.mode()).toBe('overview');
      component.openMerchant(amazon);
      aside().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      fixture.detectChanges();
      expect(component.mode()).toBe('overview');
    });

    it('should ask to discard unsaved changes before every move away', () => {
      component.openMerchant(amazon);
      dirtyForm();

      component.openMerchant(costco);
      expect(mockConfirmation.confirm).toHaveBeenCalledTimes(1);
      expect(component.selected()?.id).toBe(1);

      component.back();
      component.onPanelClose();
      component.startAdd();
      expect(mockConfirmation.confirm).toHaveBeenCalledTimes(4);
      expect(component.mode()).toBe('merchant');
      expect(mockConfirmation.confirm.mock.calls[0][0].header).toBe('Discard changes?');

      confirmAccept(3);
      expect(component.mode()).toBe('add');
    });

    it('should add a merchant, open it, then open the picker for it', () => {
      component.startAdd();
      fixture.detectChanges();

      component.saveMerchant({ name: 'Target', city: 'Austin' });

      expect(mockApi.createMerchant).toHaveBeenCalledWith({
        userId: 1,
        name: 'Target',
        city: 'Austin',
      });
      expect(mockToast.success).toHaveBeenCalledWith('Merchant added');
      expect(component.selected()?.id).toBe(99);
      expect(component.mode()).toBe('picker');
      expect(component.pickerTarget()?.id).toBe(99);
      expect(mockTransactions.getDescriptionGroups).toHaveBeenCalledWith(
        expect.objectContaining({ unlinkedOnly: true, page: 0, size: 25 }),
      );
    });

    it('should save changes with the user id and mark the form pristine', () => {
      component.openMerchant(amazon);
      dirtyForm();
      mockApi.getMerchants.mockReturnValue(
        of(page([{ ...amazon, name: 'Amazon Prime' }, costco, shell], 312)),
      );

      component.saveMerchant({ id: 1, name: 'Amazon Prime', city: 'Seattle' });
      fixture.detectChanges();

      expect(mockApi.updateMerchant).toHaveBeenCalledWith({
        id: 1,
        userId: 1,
        name: 'Amazon Prime',
        city: 'Seattle',
      });
      expect(mockToast.success).toHaveBeenCalledWith('Merchant updated');
      expect(component.selected()?.name).toBe('Amazon Prime');
      const form = fixture.debugElement.query(By.directive(MerchantEditFormComponent))
        .componentInstance as MerchantEditFormComponent;
      expect(form.form.dirty).toBe(false);
    });

    it('should block a second save while one is in flight', () => {
      mockApi.updateMerchant.mockReturnValue(new Subject<number>());
      component.openMerchant(amazon);

      component.saveMerchant({ id: 1, name: 'A' });
      component.saveMerchant({ id: 1, name: 'B' });

      expect(mockApi.updateMerchant).toHaveBeenCalledTimes(1);
    });

    it('should block a delete while a save is in flight', () => {
      mockApi.updateMerchant.mockReturnValue(new Subject<number>());
      component.openMerchant(amazon);
      component.saveMerchant({ id: 1, name: 'A' });

      component.deleteMerchant();

      expect(mockConfirmation.confirm).not.toHaveBeenCalled();
      expect(mockApi.deleteMerchant).not.toHaveBeenCalled();
    });

    it('should not mark another merchant pristine or merge a finished save into it', () => {
      const saved = new Subject<number>();
      mockApi.updateMerchant.mockReturnValue(saved);
      component.openMerchant(amazon);
      dirtyForm();
      component.saveMerchant({ id: 1, name: 'Amazon Renamed' });
      component.openMerchant(costco);
      confirmAccept();
      dirtyForm();
      const costcoForm = fixture.debugElement.query(By.directive(MerchantEditFormComponent))
        .componentInstance as MerchantEditFormComponent;

      saved.next(1);
      saved.complete();
      fixture.detectChanges();

      expect(component.selected()?.id).toBe(2);
      expect(component.selected()?.name).toBe('Costco');
      expect(costcoForm.form.dirty).toBe(true);
    });

    it('should delete after confirmation and return to the overview', () => {
      component.openMerchant(amazon);

      component.deleteMerchant();
      expect(mockConfirmation.confirm.mock.calls[0][0].message).toContain('Amazon');
      confirmAccept();

      expect(mockApi.deleteMerchant).toHaveBeenCalledWith(1);
      expect(mockToast.success).toHaveBeenCalledWith('Merchant deleted');
      expect(component.mode()).toBe('overview');
    });

    it('should toast the server message and stay when a delete fails', () => {
      mockApi.deleteMerchant.mockReturnValue(
        throwError(() => ({ error: { detail: 'Merchant is in use.' } })),
      );
      component.openMerchant(amazon);

      component.deleteMerchant();
      confirmAccept();

      expect(mockToast.error).toHaveBeenCalledWith('Merchant is in use.');
      expect(component.mode()).toBe('merchant');
    });

    it('should return to the overview with a toast when the shown merchant no longer exists', () => {
      mockApi.getDescriptionLinks.mockReturnValue(throwError(() => ({ status: 404 })));

      component.openMerchant(amazon);

      expect(component.mode()).toBe('overview');
      expect(mockToast.error).toHaveBeenCalledWith('That merchant no longer exists.');
    });

    it('should remove a link, toast, and refresh the links, the list and the unlinked figure', () => {
      component.openMerchant(amazon);
      mockApi.getMerchants.mockClear();
      mockApi.getDescriptionLinks.mockClear();
      mockTransactions.getDescriptions.mockClear();

      component.removeLink(links[0]);

      expect(mockApi.deleteDescriptionLink).toHaveBeenCalledWith(1, 10);
      expect(mockToast.success).toHaveBeenCalledWith('Link removed');
      expect(mockApi.getDescriptionLinks).toHaveBeenCalledWith(1);
      expect(mockApi.getMerchants).toHaveBeenCalled();
      expect(mockTransactions.getDescriptions).toHaveBeenCalledWith(
        expect.objectContaining({ unlinkedOnly: true, size: 1 }),
      );
    });

    it('should include period=all in View transactions', () => {
      component.openMerchant(amazon);

      component.viewTransactions();

      expect(mockRouter.navigate).toHaveBeenCalledWith(['/transactions'], {
        queryParams: { merchant: 'Amazon', period: 'all' },
      });
    });

    it('should open add mode with no Back or Close when there are no merchants', () => {
      mockApi.getMerchants.mockReturnValue(of(page<Merchant>([], 0)));

      component.loadMerchants();
      fixture.detectChanges();

      expect(component.mode()).toBe('add');
      expect(component.onlyAddMode()).toBe(true);
      expect(fixture.nativeElement.textContent).toContain('No merchants yet');
    });
  });

  describe('stale responses and totals', () => {
    it("should not reload the first merchant's links when the user opened another before the remove returned", () => {
      const removed = new Subject<void>();
      mockApi.deleteDescriptionLink.mockReturnValue(removed);
      component.openMerchant(amazon);
      component.removeLink(links[0]);
      component.openMerchant(costco);
      mockApi.getDescriptionLinks.mockClear();

      removed.next();
      removed.complete();

      expect(mockApi.getDescriptionLinks).not.toHaveBeenCalled();
    });

    it('should still reload the links when the same merchant is still shown', () => {
      component.openMerchant(amazon);
      mockApi.getDescriptionLinks.mockClear();

      component.removeLink(links[0]);

      expect(mockApi.getDescriptionLinks).toHaveBeenCalledWith(1);
    });

    it('should flag a failed totals load so the overview can offer a retry', () => {
      mockTransactions.getDescriptions.mockReturnValue(throwError(() => new Error('down')));

      component.loadStats();

      expect(component.statsFailed()).toBe(true);
    });

    it('should clear the failure when a retry succeeds', () => {
      mockTransactions.getDescriptions.mockReturnValueOnce(throwError(() => new Error('down')));
      component.loadStats();
      expect(component.statsFailed()).toBe(true);
      mockTransactions.getDescriptions.mockImplementation((p: { unlinkedOnly?: boolean }) =>
        of(page([], p.unlinkedOnly ? 7 : 20)),
      );

      component.loadStats();

      expect(component.statsFailed()).toBe(false);
      expect(component.unlinkedCount()).toBe(7);
    });

    it('should ignore the answer of an older totals load that arrives after a newer one', () => {
      const older = { unlinked: new Subject<unknown>(), any: new Subject<unknown>() };
      const newer = { unlinked: new Subject<unknown>(), any: new Subject<unknown>() };
      const sets = [older, newer];
      let call = 0;
      mockTransactions.getDescriptions.mockImplementation(((p: { unlinkedOnly?: boolean }) => {
        const set = sets[Math.floor(call++ / 2)];
        return (p.unlinkedOnly ? set.unlinked : set.any) as never;
      }) as never);

      component.loadStats();
      component.loadStats();
      newer.unlinked.next(page([], 5));
      newer.unlinked.complete();
      newer.any.next(page([], 9));
      newer.any.complete();
      older.unlinked.next(page([], 99));
      older.unlinked.complete();
      older.any.next(page([], 99));
      older.any.complete();

      expect(component.unlinkedCount()).toBe(5);
    });

    it('should count the search against the total number of merchants, not show only the matches', () => {
      mockApi.getMerchants.mockImplementation((term: string | null) =>
        of(term ? page([], 0) : page(list, 312)),
      );
      component.loadMerchants();
      component.loadStats();

      component.onSearchInput('zzz');
      component.page.set(0);
      component.searchTerm.set('zzz');
      component.loadMerchants();
      fixture.detectChanges();

      const overview = fixture.nativeElement.querySelector('app-merchant-overview') as HTMLElement;
      const count = fixture.nativeElement.querySelector('[data-testid="merchant-count"]');
      expect(component.totalRecords()).toBe(0);
      expect(count.textContent.trim()).toBe('0 of 312 merchants');
      expect(overview.textContent).not.toContain('Create a merchant, then link');
    });
  });

  describe('description picker', () => {
    it('should open from the overview in unlinked-only state and ask which merchant to link to', () => {
      component.openPicker();
      fixture.detectChanges();

      expect(component.mode()).toBe('picker');
      expect(component.pickerTarget()).toBeNull();
      expect(component.pickerUnlinkedOnly()).toBe(true);
      expect(fixture.nativeElement.textContent).toContain('Link to');
    });

    it('should load descriptions once a target is chosen', () => {
      component.openPicker();
      mockTransactions.getDescriptionGroups.mockClear();

      component.chooseTarget(costco);

      expect(component.pickerTarget()?.id).toBe(2);
      expect(mockTransactions.getDescriptionGroups).toHaveBeenCalledWith({
        search: '',
        unlinkedOnly: true,
        page: 0,
        size: 25,
      });
      expect(component.pickerGroups().map((g) => g.displayName)).toEqual(['KROGER FUEL CTR']);
    });

    it('should pass search and the toggle to the api and load more pages', () => {
      vi.useFakeTimers();
      component.openMerchant(amazon);
      component.openPicker(amazon, false);
      mockTransactions.getDescriptionGroups.mockClear();
      mockTransactions.getDescriptionGroups.mockReturnValue(
        of({ ...page([group('MORE')], 41), unlinkedDescriptionCount: 41 }),
      );

      component.onPickerSearch('chick');
      vi.advanceTimersByTime(300);
      component.onPickerToggle(true);
      component.onPickerShowMore();

      const calls = mockTransactions.getDescriptionGroups.mock.calls.map((c) => c[0]);
      expect(calls[0]).toEqual({ search: 'chick', unlinkedOnly: false, page: 0, size: 25 });
      expect(calls[1]).toEqual({ search: 'chick', unlinkedOnly: true, page: 0, size: 25 });
      expect(calls[2]).toEqual({ search: 'chick', unlinkedOnly: true, page: 1, size: 25 });
      expect(component.pickerGroups().length).toBe(2);
      vi.useRealTimers();
    });

    it('should link ticked descriptions and refresh links, the list and the unlinked figure', () => {
      component.openMerchant(amazon);
      component.openPicker(amazon, false);
      mockApi.getMerchants.mockClear();
      mockApi.getDescriptionLinks.mockClear();
      mockTransactions.getDescriptions.mockClear();

      component.onLink(['AMZN MKTP', 'AMAZON.COM']);

      expect(mockApi.checkDescriptionLinks).toHaveBeenCalledWith(1, ['AMZN MKTP', 'AMAZON.COM']);
      expect(mockApi.addDescriptionLinks.mock.calls).toEqual([[1, ['AMZN MKTP', 'AMAZON.COM']]]);
      expect(mockToast.success).not.toHaveBeenCalled();
      expect(component.mode()).toBe('merchant');
      expect(mockApi.getDescriptionLinks).toHaveBeenCalledWith(1);
      expect(mockApi.getMerchants).toHaveBeenCalled();
      expect(mockTransactions.getDescriptions).toHaveBeenCalledWith(
        expect.objectContaining({ unlinkedOnly: true, size: 1 }),
      );
    });

    describe('the rule offer', () => {
      const offer = (): HTMLElement | null =>
        fixture.nativeElement.querySelector('[data-testid=rule-offer]');

      beforeEach(() => {
        component.openMerchant(amazon);
        component.openPicker(amazon, false);
      });

      it('should offer a rule in the merchant panel when the link covered one group', async () => {
        component.onLink(['KROGER FUEL CTR #1']);
        fixture.detectChanges();
        await fixture.whenStable();

        expect(component.mode()).toBe('merchant');
        expect(component.shownOffer()?.key).toBe('kroger fuel ctr');
        expect(mockRuleApi.coverage).toHaveBeenCalledWith(1, ['KROGER FUEL CTR #1']);
        expect(offer()?.textContent?.replace(/\s+/g, ' ')).toContain(
          'Also create rule: `kroger fuel ctr` → Amazon',
        );
        expect(document.activeElement).toBe(offer());
        expect(mockRuleApi.createRule).not.toHaveBeenCalled();

        (
          fixture.nativeElement.querySelector('[data-testid=rule-offer-skip]') as HTMLElement
        ).click();
        fixture.detectChanges();

        expect(offer()).toBeNull();
      });

      it('should still offer the rule when the picker list changed while the link was running', () => {
        const response = new Subject<DescriptionLinkResult>();
        mockApi.addDescriptionLinks.mockReturnValue(response);
        component.onLink(['KROGER FUEL CTR #1']);
        mockTransactions.getDescriptionGroups.mockReturnValue(
          of({ ...page<DescriptionGroup>([]), unlinkedDescriptionCount: 0 }),
        );
        component.onPickerToggle(true);
        expect(component.pickerGroups()).toEqual([]);

        response.next(LINK_RESULT);
        response.complete();

        expect(component.shownOffer()?.key).toBe('kroger fuel ctr');
      });

      it('PF-996: should ask before an inline rule form drops an offer with unsaved edits', async () => {
        component.onLink(['KROGER FUEL CTR #1']);
        fixture.detectChanges();
        await fixture.whenStable();
        const card: RuleOfferComponent = fixture.debugElement.query(
          By.directive(RuleOfferComponent),
        ).componentInstance;
        card.edit();
        card.form.markAsDirty();
        const section: MerchantRulesSectionComponent = fixture.debugElement.query(
          By.directive(MerchantRulesSectionComponent),
        ).componentInstance;

        section.startAdd();
        fixture.detectChanges();

        expect(mockConfirmation.confirm).toHaveBeenCalledTimes(1);
        expect(mockConfirmation.confirm.mock.calls[0][0].header).toBe('Discard the rule offer?');
        expect(offer()).not.toBeNull();
        expect(section.editing()).toBeNull();

        mockConfirmation.confirm.mock.calls[0][0].accept!();
        fixture.detectChanges();

        expect(offer()).toBeNull();
        expect(section.editing()).toBe('new');
      });

      it('should open an inline rule form without asking when the offer is untouched', async () => {
        component.onLink(['KROGER FUEL CTR #1']);
        fixture.detectChanges();
        await fixture.whenStable();
        const section: MerchantRulesSectionComponent = fixture.debugElement.query(
          By.directive(MerchantRulesSectionComponent),
        ).componentInstance;

        section.startAdd();
        fixture.detectChanges();

        expect(mockConfirmation.confirm).not.toHaveBeenCalled();
        expect(offer()).toBeNull();
        expect(section.editing()).toBe('new');
      });

      it('PF-988: should widen the panel on wide screens only while picking descriptions', () => {
        expect(component.panelColumns()).toContain('xl:grid-cols-[minmax(0,1fr)_32rem]');

        component.back();

        expect(component.panelColumns()).not.toContain('32rem');
      });

      it('should drop the offer for good once another merchant is opened', async () => {
        component.onLink(['KROGER FUEL CTR #1']);
        fixture.detectChanges();
        await fixture.whenStable();

        component.openMerchant(costco);
        fixture.detectChanges();
        component.openMerchant(amazon);
        fixture.detectChanges();

        expect(component.linkFlow.offer()).toBeNull();
        expect(offer()).toBeNull();
      });

      it('should offer no rule when the link spanned several groups', () => {
        component.pickerGroups.set([group('KROGER #1'), group('COSTCO #12')]);

        component.onLink(['KROGER #1', 'COSTCO #12']);
        fixture.detectChanges();

        expect(component.mode()).toBe('merchant');
        expect(component.linkFlow.offer()).toBeNull();
        expect(offer()).toBeNull();
      });
    });

    it('should keep failed links in the picker and toast the first message', () => {
      component.openMerchant(amazon);
      component.openPicker(amazon, false);
      mockApi.addDescriptionLinks.mockImplementation((_id: number, descriptions: string[]) =>
        descriptions.includes('BAD')
          ? throwError(() => ({ error: { detail: 'Too long.' } }))
          : of(LINK_RESULT),
      );

      const ticked: string[] = ['BAD', ...Array.from({ length: 500 }, (_, i) => `D${i}`)];
      component.onLink(ticked);

      expect(mockApi.addDescriptionLinks).toHaveBeenCalledTimes(2);
      expect(mockToast.error).toHaveBeenCalledWith('Linked 1, 500 failed: Too long.');
      expect(component.mode()).toBe('picker');
      expect(component.pickerFailed().length).toBe(500);
      expect(component.pickerFailed()).toContain('BAD');
    });

    describe('leaving while linking', () => {
      const ticked: string[] = Array.from({ length: 501 }, (_, i) => `D${i}`);
      const UNDO = expect.objectContaining({ label: 'Undo' });

      it.each([false, true])(
        'should send every batch and report it (second fails: %s)',
        (fails) => {
          const batches = [
            new Subject<DescriptionLinkResult>(),
            new Subject<DescriptionLinkResult>(),
          ];
          batches.forEach((batch) => mockApi.addDescriptionLinks.mockReturnValueOnce(batch));
          component.openPicker(amazon, false);
          component.onLink(ticked);
          mockApi.getMerchants.mockClear();

          fixture.destroy();
          batches[0].next({ ...LINK_RESULT, linkedCount: 500, transactionsFilled: 2 });
          batches[0].complete();
          expect(mockApi.addDescriptionLinks).toHaveBeenCalledTimes(2);
          if (fails) batches[1].error({ status: 404, error: { detail: 'Merchant not found.' } });
          else {
            batches[1].next({ ...LINK_RESULT, linkedCount: 1, transactionsFilled: 0 });
            batches[1].complete();
          }

          expect(mockToast.success.mock.calls).toEqual(
            fails ? [] : [['Linked 501 to Amazon · 2 transactions filled', undefined, UNDO]],
          );
          expect(mockToast.error.mock.calls).toEqual(
            fails ? [['Linked 500, 1 failed: Merchant not found.', undefined, UNDO]] : [],
          );
          expect(mockApi.getMerchants).not.toHaveBeenCalled();
        },
      );

      it('should finish an undo and say so', () => {
        component.openPicker(amazon, false);
        component.onLink(['D1']);
        const pending = new Subject<DescriptionLinkUndoResult>();
        mockApi.undoDescriptionLinks.mockReturnValue(pending);
        component.linkFlow.undo();
        mockApi.getMerchants.mockClear();

        fixture.destroy();
        pending.next({
          linksRestored: 1,
          linksSkipped: 0,
          transactionsRestored: 0,
          skippedTransactionIds: [],
        });
        pending.complete();

        expect(mockToast.success.mock.calls).toEqual([['Link undone']]);
        expect(mockApi.getMerchants).not.toHaveBeenCalled();
      });
    });

    it('should leave keyboard focus inside the panel after a merchant is chosen to link to', async () => {
      component.openPicker();
      fixture.detectChanges();
      const select = aside().querySelector<HTMLElement>('#link-target');
      select?.focus();
      expect(document.activeElement).toBe(select);

      component.chooseTarget(costco);
      fixture.detectChanges();
      await fixture.whenStable();

      expect(aside().contains(document.activeElement)).toBe(true);
    });

    it('should show a retry, not an empty message, when the descriptions fail to load, and retry it', () => {
      mockTransactions.getDescriptionGroups.mockReturnValue(throwError(() => new Error('boom')));
      component.openMerchant(amazon);
      component.openPicker(amazon, true);
      expect(component.pickerLoadFailed()).toBe(true);
      mockTransactions.getDescriptionGroups.mockReturnValue(
        of({ ...page([group('AMZN MKTP')], 1), unlinkedDescriptionCount: 1 }),
      );

      component.retryPicker();

      expect(component.pickerLoadFailed()).toBe(false);
      expect(component.pickerGroups().map((g) => g.displayName)).toEqual(['AMZN MKTP']);
    });

    it('should keep the rows usable and offer a retry when a search fails', () => {
      vi.useFakeTimers();
      component.openMerchant(amazon);
      component.openPicker(amazon, true);
      mockTransactions.getDescriptionGroups.mockReturnValue(throwError(() => new Error('boom')));

      fixture.detectChanges();
      const field: HTMLInputElement = aside().querySelector('input[type="search"]')!;
      field.value = 'shell';
      field.dispatchEvent(new Event('input'));
      vi.advanceTimersByTime(300);
      fixture.detectChanges();
      vi.useRealTimers();

      const results: HTMLElement = aside().querySelector('[data-testid="picker-results"]')!;
      expect(results.getAttribute('aria-busy')).toBeNull();
      expect(results.className).not.toContain('pointer-events-none');
      expect(aside().querySelector('[data-testid="picker-searching"]')).toBeNull();
      expect(aside().textContent).toContain("Couldn't load the descriptions.");
    });

    it('should not show the picker as searching when it opens without a merchant', () => {
      vi.useFakeTimers();
      component.openMerchant(amazon);
      component.openPicker(amazon, true);
      component.onPickerSearch('shell');
      vi.advanceTimersByTime(300);
      vi.useRealTimers();

      component.openPicker(null, true);

      expect(component.pickerLoadedSearch()).toBe('');
    });

    it('should ask before leaving the picker with descriptions ticked', () => {
      component.openMerchant(amazon);
      component.openPicker(amazon, true);
      fixture.detectChanges();
      aside().querySelector<HTMLInputElement>('input[type="checkbox"]')?.click();
      fixture.detectChanges();

      aside().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

      expect(component.mode()).toBe('picker');
      expect(mockConfirmation.confirm).toHaveBeenCalledTimes(1);
      expect(mockConfirmation.confirm.mock.calls[0][0].header).toBe('Discard selection?');
    });

    it('should leave the picker without asking when nothing is ticked', () => {
      component.openMerchant(amazon);
      component.openPicker(amazon, true);
      fixture.detectChanges();

      aside().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

      expect(mockConfirmation.confirm).not.toHaveBeenCalled();
      expect(component.mode()).toBe('overview');
    });

    describe('the "Link to" search', () => {
      afterEach(() => vi.useRealTimers());

      it('should wait for typing to pause and send one request', () => {
        vi.useFakeTimers();
        component.openPicker();
        mockApi.getMerchants.mockClear();

        component.onTargetFilter('co');
        component.onTargetFilter('cos');
        component.onTargetFilter('cost');
        expect(mockApi.getMerchants).not.toHaveBeenCalled();
        vi.advanceTimersByTime(400);

        expect(mockApi.getMerchants).toHaveBeenCalledTimes(1);
        expect(mockApi.getMerchants).toHaveBeenCalledWith('cost', expect.anything());
      });

      it('should not let a slow older answer overwrite a newer one', () => {
        vi.useFakeTimers();
        component.openPicker();
        const older = new Subject<ReturnType<typeof page<Merchant>>>();
        const newer = new Subject<ReturnType<typeof page<Merchant>>>();
        mockApi.getMerchants.mockReset();
        mockApi.getMerchants
          .mockReturnValueOnce(older as never)
          .mockReturnValueOnce(newer as never);

        component.onTargetFilter('co');
        vi.advanceTimersByTime(400);
        component.onTargetFilter('cost');
        vi.advanceTimersByTime(400);
        newer.next(page([costco]));
        older.next(page([amazon, costco, shell]));

        expect(component.targetOptions().map((m) => m.name)).toEqual(['Costco']);
      });
    });

    it('should block a second link while one is in flight', () => {
      mockApi.addDescriptionLinks.mockReturnValue(new Subject<DescriptionLinkResult>());
      component.openMerchant(amazon);
      component.openPicker(amazon, false);

      component.onLink(['A']);
      component.onLink(['B']);

      expect(mockApi.addDescriptionLinks).toHaveBeenCalledTimes(1);
    });

    describe('the look-alike guard and the status line', () => {
      const kroger = merchant(4, 'Kroger');
      const fuelCenter = merchant(5, 'Kroger Fuel Center');
      const fuelWarning: LookAlikeWarning = {
        groupName: 'KROGER FUEL CTR',
        words: ['FUEL', 'CTR'],
        missingWords: [],
        descriptions: ['KROGER FUEL CTR #1', 'KROGER FUEL CTR #2'],
        merchants: [fuelCenter],
        nextToGroup: 'KROGER',
      };
      const ticked = ['KROGER #431', 'KROGER #12', 'KROGER FUEL CTR #1', 'KROGER FUEL CTR #2'];

      beforeEach(() => {
        mockApi.getMerchants.mockReturnValue(of(page([...list, kroger, fuelCenter])));
        component.openMerchant(kroger);
        component.openPicker(kroger, true);
      });

      it('should say the merchant is gone and return to the overview when it was deleted mid-link', () => {
        mockApi.addDescriptionLinks.mockReturnValue(throwError(() => ({ status: 404, error: {} })));

        component.onLink(['KROGER #431']);
        fixture.detectChanges();

        expect(mockToast.error).toHaveBeenCalledWith(
          'Kroger no longer exists, so nothing more was linked to it.',
        );
        expect(component.mode()).toBe('overview');
        expect(component.selected()).toBeNull();
      });

      it('should stop and show the warnings instead of linking when the check flags look-alikes', () => {
        mockApi.checkDescriptionLinks.mockReturnValue(
          of({ merchantId: 4, warnings: [fuelWarning] }),
        );

        component.onLink(ticked);
        fixture.detectChanges();

        expect(mockApi.addDescriptionLinks).not.toHaveBeenCalled();
        expect(component.pickerWarnings()).toEqual([fuelWarning]);
        expect(component.linking()).toBe(false);
        expect(aside().querySelector('[data-testid="link-guard"]')?.textContent).toContain(
          "2 of these contain FUEL and CTR, which Kroger doesn't. Kroger Fuel Center exists.",
        );
      });

      it('should link what the guard hands back without checking again', () => {
        mockApi.checkDescriptionLinks.mockReturnValue(
          of({ merchantId: 4, warnings: [fuelWarning] }),
        );
        component.onLink(ticked);
        mockApi.checkDescriptionLinks.mockClear();

        component.onLinkChecked(['KROGER #431', 'KROGER #12']);

        expect(mockApi.checkDescriptionLinks).not.toHaveBeenCalled();
        expect(mockApi.addDescriptionLinks).toHaveBeenCalledWith(4, ['KROGER #431', 'KROGER #12']);
        expect(component.pickerWarnings()).toEqual([]);
      });

      it('should cancel the link when the picker is left while the check runs', () => {
        const check = new Subject<{ merchantId: number; warnings: LookAlikeWarning[] }>();
        mockApi.checkDescriptionLinks.mockReturnValue(check);
        component.onLink(['KROGER #431']);

        component.back();
        check.next({ merchantId: 4, warnings: [] });
        check.complete();

        expect(mockApi.addDescriptionLinks).not.toHaveBeenCalled();
        expect(component.linking()).toBe(false);
        expect(component.mode()).toBe('merchant');
      });

      it('should not start a link while an undo runs, and clear an old status line on another merchant', () => {
        component.onLink(['KROGER #431']);
        const undo = new Subject<never>();
        mockApi.undoDescriptionLinks.mockReturnValue(undo);
        component.linkFlow.undo();
        component.openPicker(kroger, true);
        mockApi.checkDescriptionLinks.mockClear();

        component.onLink(['KROGER #12']);

        expect(mockApi.checkDescriptionLinks).not.toHaveBeenCalled();

        undo.complete();
        component.back();
        component.openMerchant(costco);

        expect(component.linkFlow.lastLink()).toBeNull();
      });

      describe('when the check itself fails', () => {
        const guard = (): HTMLElement | null => aside().querySelector('[data-testid="link-guard"]');
        const click = (testId: string): void => {
          aside().querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`)?.click();
          fixture.detectChanges();
        };

        beforeEach(() => {
          mockApi.checkDescriptionLinks.mockReturnValue(throwError(() => new Error('down')));
          fixture.detectChanges();
          aside()
            .querySelector<HTMLInputElement>('input[aria-label="Select KROGER FUEL CTR #1"]')
            ?.click();
          fixture.detectChanges();
          click('picker-link');
        });

        it('should link nothing, say so in the picker and free the buttons', () => {
          expect(mockApi.checkDescriptionLinks).toHaveBeenCalledWith(4, ['KROGER FUEL CTR #1']);
          expect(mockApi.addDescriptionLinks).not.toHaveBeenCalled();
          expect(guard()?.textContent).toContain("Couldn't check for look-alikes");
          expect(component.linking()).toBe(false);
        });

        it('should check again on Try again and link when that succeeds', () => {
          mockApi.checkDescriptionLinks.mockClear();
          mockApi.checkDescriptionLinks.mockReturnValue(of({ merchantId: 4, warnings: [] }));

          click('link-guard-try-again');

          expect(mockApi.checkDescriptionLinks.mock.calls).toEqual([[4, ['KROGER FUEL CTR #1']]]);
          expect(mockApi.addDescriptionLinks).toHaveBeenCalledWith(4, ['KROGER FUEL CTR #1']);
          expect(guard()).toBeNull();
        });

        it('should link the same descriptions on Link anyway without checking again', () => {
          mockApi.checkDescriptionLinks.mockClear();
          expect(mockApi.addDescriptionLinks).not.toHaveBeenCalled();

          click('link-guard-anyway');

          expect(mockApi.checkDescriptionLinks).not.toHaveBeenCalled();
          expect(mockApi.addDescriptionLinks).toHaveBeenCalledWith(4, ['KROGER FUEL CTR #1']);
        });

        it('should clear the message when the ticks change', () => {
          expect(guard()).not.toBeNull();

          aside()
            .querySelector<HTMLInputElement>('input[aria-label="Select KROGER FUEL CTR #1"]')
            ?.click();
          fixture.detectChanges();

          expect(guard()).toBeNull();
        });
      });

      it('should show the status line on the merchant after a link, then undo it and reload', () => {
        const result: DescriptionLinkResult = {
          ...LINK_RESULT,
          merchantId: 4,
          linkedCount: 11,
          transactionsFilled: 205,
        };
        mockApi.addDescriptionLinks.mockReturnValue(of(result));
        component.onLink(['KROGER #431']);
        fixture.detectChanges();
        const status = (): string =>
          aside().querySelector('[data-testid="link-result-announcement"]')?.textContent ?? '';
        expect(component.mode()).toBe('merchant');
        expect(status()).toContain('Linked 11 to Kroger · 205 transactions filled');
        mockApi.getMerchants.mockClear();
        mockApi.getDescriptionLinks.mockClear();
        mockTransactions.getDescriptions.mockClear();

        aside().querySelector<HTMLButtonElement>('[data-testid="link-result-undo"]')?.click();
        fixture.detectChanges();

        expect(mockApi.undoDescriptionLinks).toHaveBeenCalledWith(result);
        expect(status()).toContain('Link undone');
        expect(aside().querySelector('[data-testid="link-result-undo"]')).toBeNull();
        expect(mockApi.getMerchants).toHaveBeenCalled();
        expect(mockApi.getDescriptionLinks).toHaveBeenCalledWith(4);
        expect(mockTransactions.getDescriptions).toHaveBeenCalledWith(
          expect.objectContaining({ unlinkedOnly: true, size: 1 }),
        );
      });
    });

    it('should go back to the merchant, or to the overview when there is none', () => {
      component.openMerchant(amazon);
      component.openPicker(amazon, false);

      component.back();

      expect(component.mode()).toBe('merchant');

      component.back();
      component.openPicker();
      component.back();

      expect(component.mode()).toBe('overview');
    });
  });

  describe('focus', () => {
    it('should not take focus on page load', async () => {
      await fixture.whenStable();

      expect(document.activeElement).not.toBe(aside());
    });

    it('should move focus into the panel when a row is opened and back to that row on return', async () => {
      const row = fixture.nativeElement.querySelector(
        '[data-testid="open-merchant"]',
      ) as HTMLElement;
      row.focus();

      component.openMerchant(amazon);
      fixture.detectChanges();
      await fixture.whenStable();

      expect(document.activeElement).toBe(aside());

      component.closePanel();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(document.activeElement).toBe(row);
    });

    it('should focus the overview, not the row that is going away, after a delete', async () => {
      const row = fixture.nativeElement.querySelector(
        '[data-testid="open-merchant"]',
      ) as HTMLElement;
      row.focus();
      component.openMerchant(amazon);
      fixture.detectChanges();
      await fixture.whenStable();

      component.deleteMerchant();
      confirmAccept();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(component.mode()).toBe('overview');
      expect(document.activeElement).toBe(aside());
    });

    it('should move focus to the search box after the list Retry and Clear search', () => {
      const search = (): HTMLInputElement =>
        fixture.nativeElement.querySelector('input[type="search"]');

      component.retryList();

      expect(document.activeElement).toBe(search());

      (document.activeElement as HTMLElement).blur();

      component.clearSearch();

      expect(document.activeElement).toBe(search());
    });

    it('should focus the search box once the full-page Retry has loaded the list', async () => {
      mockApi.getMerchants.mockReturnValue(throwError(() => new Error('down')));
      component.loadedOnce.set(false);
      component.loadMerchants();
      fixture.detectChanges();
      mockApi.getMerchants.mockReturnValue(of(page(list)));

      component.retryFirstLoad();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(document.activeElement).toBe(
        fixture.nativeElement.querySelector('input[type="search"]'),
      );
    });
  });

  it('should focus the tab panel when Clear search leaves an account with no merchants', async () => {
    mockApi.getMerchants.mockReturnValue(of(page([])));
    component.onSearchInput('zz');
    component.clearSearch();
    fixture.detectChanges();
    (document.activeElement as HTMLElement | null)?.blur();

    component.clearSearch();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('input[type="search"]')).toBeNull();
    expect(document.activeElement?.getAttribute('role')).toBe('tabpanel');
  });

  describe('status region', () => {
    const status = (): string =>
      (
        fixture.nativeElement.querySelector('[data-testid="page-status"]') as HTMLElement
      ).textContent!.trim();

    it('should be on the page and empty once the list has loaded', () => {
      expect(status()).toBe('');
    });

    it('should say when another page of the list fails, without a role on the visible copy', () => {
      mockApi.getMerchants.mockReturnValue(throwError(() => new Error('down')));

      component.page.set(1);
      component.loadMerchants();
      fixture.detectChanges();

      expect(status()).toBe("Couldn't load merchants.");
      const visible = fixture.nativeElement.querySelector(
        '[data-testid="list-error"]',
      ) as HTMLElement;
      expect(visible.getAttribute('role')).toBeNull();
      expect(timesRead(fixture.nativeElement, "Couldn't load merchants.")).toBe(1);
    });

    it('should leave a failed first load to the full-page error', () => {
      mockApi.getMerchants.mockReturnValue(throwError(() => new Error('down')));

      fixture = TestBed.createComponent(MerchantsComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
      fixture.detectChanges();

      expect(status()).toBe('');
      expect(fixture.nativeElement.querySelector('app-page-error-state')).not.toBeNull();
    });
  });

  describe('tabs', () => {
    const tab = (label: string): HTMLButtonElement =>
      (
        Array.from(fixture.nativeElement.querySelectorAll('[role=tab]')) as HTMLButtonElement[]
      ).find((t) => t.textContent?.trim().startsWith(label))!;
    const reopen = (params: Params): void => {
      fixture.destroy();
      startParams = params;
      queryParams.next(params);
      fixture = TestBed.createComponent(MerchantsComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    };

    afterEach(() => {
      startParams = {};
    });

    it('should open on the Merchants tab with the unlinked count on the Unlinked tab', () => {
      expect(component.view()).toBe('merchants');
      expect(tab('Merchants').getAttribute('aria-selected')).toBe('true');
      expect(tab('Unlinked').textContent).toContain('47');
      expect(
        fixture.nativeElement.querySelector('[role=tabpanel]').getAttribute('aria-labelledby'),
      ).toBe('merchant-tab-merchants');
    });

    it('should deep-link to the Unlinked tab and take its count from the groups', () => {
      reopen({ view: 'unlinked' });

      expect(fixture.nativeElement.querySelector('app-unlinked-groups')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('app-merchant-list')).toBeNull();
      expect(component.unlinkedCount()).toBe(45);
      expect(fixture.nativeElement.textContent).toContain('KROGER FUEL CTR');
    });

    it('should write the chosen tab to the URL, leaving it out for Merchants', () => {
      tab('Unlinked').click();
      fixture.detectChanges();
      tab('Merchants').click();

      expect(mockRouter.navigate).toHaveBeenNthCalledWith(1, [], {
        queryParams: { view: 'unlinked' },
        queryParamsHandling: 'merge',
      });
      expect(mockRouter.navigate).toHaveBeenNthCalledWith(2, [], {
        queryParams: { view: null },
        queryParamsHandling: 'merge',
      });
    });

    it("should open the Unlinked tab from the overview's Link descriptions", () => {
      const button: HTMLButtonElement = Array.from(
        aside().querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
      ).find((b) => b.textContent?.trim() === 'Link descriptions')!;
      button.click();
      fixture.detectChanges();

      expect(component.view()).toBe('unlinked');
      expect(fixture.nativeElement.querySelector('app-unlinked-groups')).not.toBeNull();
    });

    it('should show the merchant rules on the Rules tab, without the panel or Add merchant', () => {
      reopen({ view: 'rules' });

      expect(fixture.nativeElement.textContent).toContain('merchant rules section');
      expect(fixture.nativeElement.querySelector('app-side-panel')).toBeNull();
      expect(fixture.nativeElement.textContent).not.toContain('Add merchant');
    });

    it('should follow Back and Forward between tabs', () => {
      queryParams.next({ view: 'rules' });
      fixture.detectChanges();
      const onRules: string = component.view();
      queryParams.next({});
      fixture.detectChanges();

      expect(onRules).toBe('rules');
      expect(component.view()).toBe('merchants');
    });

    it('should ask before leaving the Rules tab with unsaved rule changes', () => {
      reopen({ view: 'rules' });
      fixture.debugElement.injector.get(SettingsGuard).register(() => true);

      tab('Merchants').click();
      const stayed: string = component.view();
      confirmAccept();

      expect(stayed).toBe('rules');
      expect(component.view()).toBe('merchants');
    });

    it('should put the URL back when the user keeps editing after Back', () => {
      reopen({ view: 'rules' });
      fixture.debugElement.injector.get(SettingsGuard).register(() => true);

      queryParams.next({});
      mockConfirmation.confirm.mock.calls[0][0].reject!();

      expect(component.view()).toBe('rules');
      expect(mockRouter.navigate).toHaveBeenLastCalledWith([], {
        queryParams: { view: 'rules' },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    });

    it("should open a Rules tab row's merchant in its panel on the Merchants tab", () => {
      reopen({ view: 'rules' });
      const rules: MerchantRulesStubComponent = fixture.debugElement.query(
        By.directive(MerchantRulesStubComponent),
      ).componentInstance;

      rules.openMerchant.emit(costco);
      fixture.detectChanges();

      expect(component.view()).toBe('merchants');
      expect(component.mode()).toBe('merchant');
      expect(component.selected()?.id).toBe(2);
      expect(mockRouter.navigate).toHaveBeenCalledWith([], {
        queryParams: { view: null },
        queryParamsHandling: 'merge',
      });
    });

    it('should ask before the Rules tab hides an edit with unsaved changes', () => {
      component.openMerchant(amazon);
      dirtyForm();

      tab('Rules').click();
      const stayed: string = component.view();
      confirmAccept();

      expect(stayed).toBe('merchants');
      expect(component.view()).toBe('rules');
    });

    it('should guard leaving the page for an unsaved merchant edit', async () => {
      component.openMerchant(amazon);
      fixture.detectChanges();
      (
        fixture.debugElement.query(By.directive(MerchantEditFormComponent))
          .componentInstance as MerchantEditFormComponent
      ).form.markAsDirty();

      const leaving: Promise<boolean> = component.canLeave();
      confirmAccept();

      expect(mockConfirmation.confirm).toHaveBeenCalledTimes(1);
      expect(await leaving).toBe(true);
    });

    it('should share one confirm between repeated leave checks', async () => {
      component.openMerchant(amazon);
      fixture.detectChanges();
      (
        fixture.debugElement.query(By.directive(MerchantEditFormComponent))
          .componentInstance as MerchantEditFormComponent
      ).form.markAsDirty();

      const first: Promise<boolean> = component.canLeave();
      const second: Promise<boolean> = component.canLeave();
      mockConfirmation.confirm.mock.calls[0][0].reject!();

      expect(second).toBe(first);
      expect(mockConfirmation.confirm).toHaveBeenCalledTimes(1);
      expect(await first).toBe(false);
      component.canLeave();
      expect(mockConfirmation.confirm).toHaveBeenCalledTimes(2);
    });

    it('should let the page be left again after another dialog replaces its own', async () => {
      component.openMerchant(amazon);
      fixture.detectChanges();
      (
        fixture.debugElement.query(By.directive(MerchantEditFormComponent))
          .componentInstance as MerchantEditFormComponent
      ).form.markAsDirty();

      const replaced: Promise<boolean> = component.canLeave();
      mockConfirmation.requireConfirmation$.next({ message: 'Delete this rule?' });
      const again: Promise<boolean> = component.canLeave();

      expect(await replaced).toBe(false);
      expect(again).not.toBe(replaced);
      expect(mockConfirmation.confirm).toHaveBeenCalledTimes(2);
    });

    it('should save a new merchant while the merchant list is reloading after a link', () => {
      mockApi.getMerchants.mockReturnValue(new Subject());
      component.onGroupsLinked();
      component.startAdd();

      component.saveMerchant({ name: 'Target' });

      expect(component.loading()).toBe(true);
      expect(mockApi.createMerchant).toHaveBeenCalled();
    });

    it('should keep Save changes off until the merchant is edited', () => {
      component.openMerchant(amazon);
      fixture.detectChanges();
      const save = (): HTMLButtonElement =>
        Array.from(aside().querySelectorAll('button') as NodeListOf<HTMLButtonElement>).find(
          (b) => b.textContent!.trim() === 'Save changes',
        )!;

      const pristine: boolean = save().disabled;
      const name: HTMLInputElement = aside().querySelector('input[formControlName="name"]')!;
      name.value = 'Amazon Prime';
      name.dispatchEvent(new Event('input'));
      fixture.detectChanges();

      expect(pristine).toBe(true);
      expect(save().disabled).toBe(false);
    });

    it('should leave without asking while a rule is being saved', async () => {
      fixture.debugElement.injector.get(SettingsGuard).register(
        () => true,
        () => true,
      );

      expect(await component.canLeave()).toBe(true);
      expect(mockConfirmation.confirm).not.toHaveBeenCalled();
    });

    it('should guard leaving the page for unsaved rule changes', async () => {
      const clean: boolean = await component.canLeave();
      fixture.debugElement.injector.get(SettingsGuard).register(() => true);

      const pending: Promise<boolean> = component.canLeave();
      mockConfirmation.confirm.mock.calls[0][0].reject!();

      expect(clean).toBe(true);
      expect(await pending).toBe(false);
    });

    it("should create a merchant for an Unlinked group and hand it back to that group's field", () => {
      reopen({ view: 'unlinked' });
      const groups: UnlinkedGroupsComponent = fixture.debugElement.query(
        By.directive(UnlinkedGroupsComponent),
      ).componentInstance;
      const handBack = vi.spyOn(groups, 'merchantCreated');

      component.onCreateForGroup({ key: 'kroger fuel ctr', name: 'KROGER FUEL CTR' });
      fixture.detectChanges();
      const prefilled: string = component.addPrefill();
      component.saveMerchant({ name: 'Kroger Fuel Center' });
      fixture.detectChanges();

      expect(prefilled).toBe('KROGER FUEL CTR');
      expect(handBack).toHaveBeenCalledWith(
        'kroger fuel ctr',
        expect.objectContaining({ id: 99, name: 'Kroger Fuel Center' }),
      );
      expect(component.mode()).toBe('overview');
    });

    it('should refresh the merchants and totals after a link on the Unlinked tab', () => {
      mockApi.getMerchants.mockClear();
      mockTransactions.getDescriptions.mockClear();

      component.onGroupsLinked();

      expect(mockApi.getMerchants).toHaveBeenCalled();
      expect(mockTransactions.getDescriptions).toHaveBeenCalledWith(
        expect.objectContaining({ unlinkedOnly: true, size: 1 }),
      );
    });
  });

  it('should keep the data and offer a retry when a refresh of the same view fails (PF-1068)', () => {
    const before = component.merchants();
    mockApi.getMerchants.mockClear();
    mockApi.getMerchants.mockReturnValueOnce(throwError(() => new Error('down')));
    component.loadMerchants();
    fixture.detectChanges();

    expect(before.length).toBeGreaterThan(0);
    expect(component.merchants()).toEqual(before);
    expect(fixture.nativeElement.querySelector('[data-testid="list-error"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('app-page-error-state')).toBeNull();
    expect(mockToast.error).toHaveBeenCalledExactlyOnceWith(
      "Couldn't refresh",
      'Showing what was loaded before.',
      expect.objectContaining({ label: 'Retry' }),
    );

    mockToast.error.mock.calls[0][2]!.run();
    fixture.detectChanges();

    expect(mockApi.getMerchants).toHaveBeenCalledTimes(2);
  });
});
