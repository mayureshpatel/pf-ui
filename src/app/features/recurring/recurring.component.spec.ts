import { vi, Mock, Mocked } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { NEVER, of, Subject, throwError } from 'rxjs';
import { Confirmation, ConfirmationService } from 'primeng/api';

import { RecurringComponent } from './recurring.component';
import { RecurringApiService } from './services/recurring-api.service';
import { RecurringEditFormComponent } from './components/recurring-edit-form/recurring-edit-form.component';
import { PatternAcceptance } from './components/pattern-review/pattern-review.component';
import { AccountApiService } from '@features/accounts/services/account-api.service';
import { MerchantApiService } from '@features/merchants/services/merchant-api.service';
import { AuthService } from '@core/auth/auth.service';
import { ToastService } from '@core/services/toast.service';
import { Account } from '@models/account.model';
import { Merchant } from '@models/merchant.model';
import {
  DismissedPattern,
  RecurringFrequency,
  RecurringSuggestion,
  RecurringTransaction,
} from '@models/recurring.model';
import { SKIP_TOAST_OPTIONS } from '@core/auth/error-toast';
import { RecurringFormValue } from './components/recurring-edit-form/recurring-edit-form.component';

const checking = { id: 1, name: 'Checking' } as Account;
const card = { id: 2, name: 'Credit Card' } as Account;
const merchantList = [
  { id: 10, name: 'Netflix' },
  { id: 12, name: 'Hulu' },
] as Merchant[];

const item = (
  id: number,
  name: string,
  amount: number,
  frequency: RecurringFrequency,
  nextDate: string,
  over: Partial<RecurringTransaction> = {},
): RecurringTransaction =>
  ({
    id,
    userId: 1,
    account: checking,
    merchant: { id: 100 + id, name },
    amount,
    frequency,
    nextDate,
    active: true,
    ...over,
  }) as RecurringTransaction;

const netflix = item(1, 'Netflix', 10, 'MONTHLY', '2026-11-03', {
  priceChange: { previousAmount: 10, newAmount: 12, since: '2026-09-03' },
});
const rent = item(2, 'Rent', 1500, 'MONTHLY', '2026-11-01');
const prime = item(3, 'Prime', 139, 'YEARLY', '2027-03-14');
const gym = item(4, 'Gym', 40, 'MONTHLY', '2026-11-05', { active: false });
const items = [netflix, rent, prime, gym];

const pattern = (name: string, over: Partial<RecurringSuggestion> = {}): RecurringSuggestion => ({
  merchant: { name } as Merchant,
  amount: 17.99,
  frequency: 'MONTHLY',
  lastDate: '2026-10-14',
  nextDate: '2026-11-14',
  occurrenceCount: 8,
  confidenceScore: 80,
  accountId: 2,
  accountName: 'Credit Card',
  patternKey: name.toLowerCase(),
  ...over,
});
const hulu = pattern('Hulu');
const planetFit = pattern('PLANET FIT #4471', { amount: 10, patternKey: 'planet fit #4471' });
const dismissedRow: DismissedPattern = {
  id: 5,
  patternKey: 'old',
  name: 'Old',
  dismissedAt: '2026-10-01T00:00:00Z',
};

describe('RecurringComponent', () => {
  let component: RecurringComponent;
  let fixture: ComponentFixture<RecurringComponent>;
  let mockApi: Mocked<
    Pick<
      RecurringApiService,
      | 'getAll'
      | 'getSuggestions'
      | 'getDismissed'
      | 'create'
      | 'update'
      | 'delete'
      | 'dismiss'
      | 'restore'
    >
  >;
  let mockAccounts: Mocked<Pick<AccountApiService, 'getAccounts'>>;
  let mockMerchants: Mocked<
    Pick<
      MerchantApiService,
      'getMerchants' | 'createMerchant' | 'addDescriptionLink' | 'deleteMerchant'
    >
  >;
  let mockToast: Mocked<Pick<ToastService, 'success' | 'error'>>;
  let mockConfirmation: { confirm: Mock<(confirmation: Confirmation) => void> };

  const confirmAccept = (index = 0): void =>
    mockConfirmation.confirm.mock.calls[index][0].accept!();
  const page = <T>(content: T[]) => ({
    content,
    page: { totalElements: content.length, totalPages: 1, number: 0, size: 20 },
  });
  const aside = (): HTMLElement => fixture.nativeElement.querySelector('app-side-panel aside');
  const dirtyForm = (): void => {
    fixture.detectChanges();
    const form = fixture.debugElement.query(By.directive(RecurringEditFormComponent))
      .componentInstance as RecurringEditFormComponent;
    form.form.markAsDirty();
  };
  const accept = (over: Partial<PatternAcceptance> = {}): PatternAcceptance => ({
    pattern: hulu,
    merchantId: 12,
    merchantName: 'Streaming Co',
    newMerchantName: null,
    accountId: 2,
    amount: 17.99,
    frequency: 'MONTHLY',
    nextDate: '2026-11-14',
    ...over,
  });

  beforeEach(async () => {
    mockApi = {
      getAll: vi.fn().mockReturnValue(of(items)),
      getSuggestions: vi.fn().mockReturnValue(of([hulu, planetFit])),
      getDismissed: vi.fn().mockReturnValue(of([dismissedRow])),
      create: vi.fn().mockReturnValue(of(55)),
      update: vi.fn().mockReturnValue(of(1)),
      delete: vi.fn().mockReturnValue(of(undefined)),
      dismiss: vi.fn().mockReturnValue(of(6)),
      restore: vi.fn().mockReturnValue(of(undefined)),
    };
    mockAccounts = { getAccounts: vi.fn().mockReturnValue(of([checking, card])) };
    mockMerchants = {
      getMerchants: vi.fn().mockReturnValue(of(page(merchantList))),
      createMerchant: vi.fn().mockReturnValue(of(99)),
      addDescriptionLink: vi.fn().mockReturnValue(of(undefined)),
      deleteMerchant: vi.fn().mockReturnValue(of(undefined)),
    };
    mockToast = { success: vi.fn(), error: vi.fn() };
    mockConfirmation = { confirm: vi.fn() };

    await TestBed.configureTestingModule({
      imports: [RecurringComponent, NoopAnimationsModule],
      providers: [
        { provide: RecurringApiService, useValue: mockApi },
        { provide: AccountApiService, useValue: mockAccounts },
        { provide: MerchantApiService, useValue: mockMerchants },
        { provide: AuthService, useValue: { user: () => ({ id: 1 }) } },
        { provide: ToastService, useValue: mockToast },
        {
          provide: ConfirmationService,
          useValue: { ...mockConfirmation, requireConfirmation$: NEVER },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(RecurringComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  describe('leaving during a save', () => {
    const value = {
      merchantId: 102,
      accountId: 1,
      amount: 1,
      frequency: 'MONTHLY' as RecurringFrequency,
      nextDate: '2026-11-01',
      active: true,
    };
    const fresh = accept({ merchantId: null, merchantName: null, newMerchantName: 'Hulu' });

    it('should finish every save after the page closes and say how it went', () => {
      const saves: [string, { mockReturnValue(value: never): unknown }, () => void, string][] = [
        ['add', mockApi.create, () => component.saveItem(value), 'Recurring item added'],
        [
          'edit',
          mockApi.update,
          () => component.saveItem({ ...value, id: 2 }),
          'Recurring item updated',
        ],
        [
          'pause',
          mockApi.update,
          () => {
            component.openItem(rent);
            component.togglePaused();
          },
          'Paused',
        ],
        [
          'price',
          mockApi.update,
          () => {
            component.openItem(netflix);
            component.updatePrice();
          },
          'Price updated',
        ],
        [
          'delete',
          mockApi.delete,
          () => {
            component.openItem(rent);
            component.deleteItem();
            mockConfirmation.confirm.mock.calls.at(-1)![0].accept!();
          },
          'Recurring item deleted',
        ],
        ['accept', mockApi.create, () => component.acceptPattern(accept()), 'Added to recurring'],
        ['dismiss', mockApi.dismiss, () => component.dismissPattern(hulu), 'Dismissed'],
        ['restore', mockApi.restore, () => component.restorePattern(dismissedRow), 'Restored Old'],
      ];
      for (const [name, request, start, done] of saves) {
        for (const fails of [false, true]) {
          fixture = TestBed.createComponent(RecurringComponent);
          component = fixture.componentInstance;
          fixture.detectChanges();
          const pending = new Subject<unknown>();
          request.mockReturnValue(pending as never);
          start();
          mockToast.success.mockClear();
          mockToast.error.mockClear();
          mockApi.getAll.mockClear();
          mockApi.getSuggestions.mockClear();

          fixture.destroy();
          if (fails) pending.error({ status: 400, error: { detail: 'Refused' } });
          else pending.next(1);
          pending.complete();

          expect(
            mockToast.success.mock.calls.map((c) => c[0]),
            name,
          ).toEqual(fails ? [] : [done]);
          expect(mockToast.error.mock.calls, name).toEqual(fails ? [['Refused']] : []);
          expect(mockApi.getAll, name).not.toHaveBeenCalled();
          expect(mockApi.getSuggestions, name).not.toHaveBeenCalled();
        }
      }
    });

    it('should still create the item when the page closes while its merchant is being created', () => {
      const merchant = new Subject<number>();
      mockMerchants.createMerchant.mockReturnValue(merchant);
      component.acceptPattern(fresh);

      fixture.destroy();
      merchant.next(99);
      merchant.complete();

      expect(mockApi.create).toHaveBeenCalledWith(expect.objectContaining({ merchantId: 99 }));
      expect(mockMerchants.deleteMerchant).not.toHaveBeenCalled();
      expect(mockToast.success).toHaveBeenCalledExactlyOnceWith('Added to recurring');
    });

    it('should remove the merchant it created when adding fails after the page closes', () => {
      const pending = new Subject<number>();
      mockApi.create.mockReturnValue(pending);
      component.acceptPattern(fresh);

      fixture.destroy();
      pending.error({ error: { detail: 'Refused' } });

      expect(mockMerchants.deleteMerchant).toHaveBeenCalledExactlyOnceWith(99);
    });

    it('should keep the merchant it created for a retry when adding fails on the open page', () => {
      mockApi.create.mockReturnValue(throwError(() => ({ error: { detail: 'Refused' } })));

      component.acceptPattern(fresh);

      expect(mockMerchants.deleteMerchant).not.toHaveBeenCalled();
    });

    it('should still undo a dismissal from its message after the page closes', () => {
      component.dismissPattern(hulu);
      const undo = mockToast.success.mock.calls.at(-1)![2]!;

      fixture.destroy();
      undo.run();

      expect(mockApi.restore).toHaveBeenCalledWith(6);
      expect(mockToast.success).toHaveBeenLastCalledWith('Restored Hulu');
    });
  });

  describe('loading and the list', () => {
    it('should open on the overview with the grouped list and totals', () => {
      expect(component.mode()).toBe('overview');
      expect(component.groups().map((g) => g.key)).toEqual(['MONTHLY', 'YEARLY', 'PAUSED']);
      expect(component.totals().services).toBe(3);
      expect(fixture.nativeElement.textContent).toContain('You pay about');
    });

    it('should hold the account warning during an outage and reload accounts on Retry', () => {
      mockApi.getAll.mockReturnValue(throwError(() => new Error('down')));
      mockAccounts.getAccounts.mockReturnValue(throwError(() => new Error('down')));
      const outage = TestBed.createComponent(RecurringComponent);
      outage.detectChanges();

      expect(mockToast.error).not.toHaveBeenCalled();
      expect(mockAccounts.getAccounts).toHaveBeenLastCalledWith(SKIP_TOAST_OPTIONS);

      mockApi.getAll.mockReturnValue(of(items));
      mockAccounts.getAccounts.mockReturnValue(of([checking, card]));
      mockAccounts.getAccounts.mockClear();
      outage.componentInstance.retryLoad();

      expect(mockAccounts.getAccounts).toHaveBeenCalledTimes(1);
      expect(mockToast.error).not.toHaveBeenCalled();
    });

    it('should warn when only the accounts fail', () => {
      mockAccounts.getAccounts.mockReturnValue(throwError(() => new Error('down')));
      TestBed.createComponent(RecurringComponent).detectChanges();

      expect(mockToast.error).toHaveBeenCalledExactlyOnceWith(
        'Failed to load accounts',
        undefined,
        expect.objectContaining({ label: 'Retry' }),
      );
    });

    it('should warn when the merchants fail and load them again on Retry (PF-1187)', () => {
      mockMerchants.getMerchants.mockReturnValueOnce(throwError(() => new Error('down')));
      const failed = TestBed.createComponent(RecurringComponent);
      failed.detectChanges();

      expect(mockToast.error).toHaveBeenCalledExactlyOnceWith(
        'Failed to load merchants',
        undefined,
        expect.objectContaining({ label: 'Retry' }),
      );

      mockToast.error.mock.calls[0][2]!.run();

      expect(failed.componentInstance.merchants()).toEqual(merchantList);
      expect(mockToast.error).toHaveBeenCalledTimes(1);
    });

    it('should hold the strip space while patterns load so the page does not shift', () => {
      component.patternsLoaded.set(false);
      fixture.detectChanges();

      const root: HTMLElement = fixture.nativeElement;
      expect(root.querySelector('[data-testid="patterns-strip"]')).toBeNull();
      expect(root.querySelector('[data-testid="patterns-strip-placeholder"]')).not.toBeNull();

      component.patternsLoaded.set(true);
      fixture.detectChanges();

      expect(root.querySelector('[data-testid="patterns-strip-placeholder"]')).toBeNull();
    });

    it('should show the strip only when patterns exist', () => {
      expect(fixture.nativeElement.querySelector('[data-testid="patterns-strip"]')).not.toBeNull();
      expect(fixture.nativeElement.textContent).toContain('2 patterns found');

      mockApi.getSuggestions.mockReturnValue(of([]));

      component.loadPatterns();
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('[data-testid="patterns-strip"]')).toBeNull();
    });

    it('should show the error page when the first load fails with nothing to show', () => {
      component.items.set([]);
      mockApi.getAll.mockReturnValue(throwError(() => new Error('down')));

      component.loadItems();
      fixture.detectChanges();

      expect(mockToast.error).not.toHaveBeenCalled();
      expect(fixture.nativeElement.querySelectorAll('[role="alert"]').length).toBe(1);
      expect(fixture.nativeElement.querySelector('app-page-error-state')).toBeTruthy();
    });

    it('should keep the rows and show a banner when a reload fails', () => {
      const before: number = component.items().length;
      expect(before).toBeGreaterThan(0);
      mockApi.getAll.mockReturnValue(throwError(() => new Error('down')));

      component.loadItems();
      fixture.detectChanges();

      expect(component.items().length).toBe(before);
      expect(fixture.nativeElement.querySelector('[data-testid="stale-banner"]')).toBeTruthy();
      expect(fixture.nativeElement.querySelector('app-page-error-state')).toBeNull();
      expect(mockToast.error).not.toHaveBeenCalled();
    });

    it('should drop a slower response from an earlier load', () => {
      const pending: Subject<RecurringTransaction[]>[] = [];
      mockApi.getAll.mockImplementation(() => {
        const request = new Subject<RecurringTransaction[]>();
        pending.push(request);
        return request;
      });

      component.loadItems();
      component.loadItems();
      pending[1].next([rent]);
      pending[0].next([netflix]);

      expect(component.items().map((i) => i.id)).toEqual([2]);
    });

    it('should keep the same panel element mounted across a reload', () => {
      const panel = fixture.nativeElement.querySelector('app-side-panel');

      component.loadItems();
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('app-side-panel')).toBe(panel);
    });

    it('should show an error in the review only when patterns fail to load', () => {
      mockApi.getSuggestions.mockReturnValue(throwError(() => new Error('down')));

      component.loadPatterns();
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('[data-testid="patterns-strip"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('app-recurring-list')).not.toBeNull();

      component.openReview();
      fixture.detectChanges();

      expect(fixture.nativeElement.textContent).toContain("Couldn't load patterns");
    });

    it('should announce a patterns failure politely so it never adds a second alert', () => {
      mockApi.getAll.mockReturnValue(throwError(() => new Error('down')));
      mockApi.getSuggestions.mockReturnValue(throwError(() => new Error('down')));

      component.loadItems();
      component.loadPatterns();
      fixture.detectChanges();

      const strip: HTMLElement = fixture.nativeElement.querySelector(
        '[data-testid="patterns-error"]',
      );
      expect(strip.getAttribute('role')).toBe('status');
      expect(fixture.nativeElement.querySelectorAll('[role="alert"]').length).toBe(1);
    });

    it('should open add mode with no Back or Close when nothing is tracked and no patterns exist', () => {
      mockApi.getAll.mockReturnValue(of([]));
      mockApi.getSuggestions.mockReturnValue(of([]));

      component.loadItems();
      component.loadPatterns();
      fixture.detectChanges();

      expect(component.mode()).toBe('add');
      expect(component.onlyAddMode()).toBe(true);
      expect(fixture.nativeElement.textContent).toContain('Nothing tracked yet');
    });

    it('should stay on the overview with a Review patterns button when nothing is tracked but patterns exist', () => {
      mockApi.getAll.mockReturnValue(of([]));

      component.loadItems();
      fixture.detectChanges();

      expect(component.mode()).toBe('overview');
      expect(fixture.nativeElement.textContent).toContain('Review patterns');
    });
  });

  describe('items', () => {
    it('should open an item and return on Back, Close and Escape', () => {
      component.openItem(rent);
      fixture.detectChanges();

      expect(component.mode()).toBe('item');
      expect(component.selected()?.id).toBe(2);

      component.back();
      expect(component.mode()).toBe('overview');
      component.openItem(rent);
      component.onPanelClose();
      expect(component.mode()).toBe('overview');
      component.openItem(rent);
      aside().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      fixture.detectChanges();
      expect(component.mode()).toBe('overview');
    });

    it('should ask before leaving the page only while there are unsaved edits', async () => {
      component.openItem(rent);
      const clean = await component.canLeave();
      dirtyForm();
      const kept = component.canLeave();
      mockConfirmation.confirm.mock.calls[0][0].reject!();

      expect(clean).toBe(true);
      expect(await kept).toBe(false);
      expect(mockConfirmation.confirm).toHaveBeenCalledTimes(1);
    });

    it('should ask to discard unsaved changes before every move away', () => {
      component.openItem(rent);
      dirtyForm();

      component.openItem(netflix);
      component.back();
      component.onPanelClose();
      component.startAdd();
      component.openReview();

      expect(mockConfirmation.confirm).toHaveBeenCalledTimes(5);
      expect(mockConfirmation.confirm.mock.calls[0][0].header).toBe('Discard changes?');
      expect(component.mode()).toBe('item');

      confirmAccept(3);

      expect(component.mode()).toBe('add');
    });

    it('should not open a just-added item over a later add form when the reload failed', () => {
      mockApi.getAll.mockReturnValueOnce(throwError(() => new Error('down')));
      component.startAdd();
      component.saveItem({
        merchantId: 10,
        accountId: 1,
        amount: 80,
        frequency: 'MONTHLY',
        nextDate: '2026-11-20',
        active: true,
      });
      mockApi.getAll.mockReturnValue(of([...items, item(55, 'Gas', 80, 'MONTHLY', '2026-11-20')]));
      component.startAdd();

      component.loadItems();

      expect(component.mode()).toBe('add');
      expect(component.selected()).toBeNull();
    });

    it('should add an item and open it', () => {
      mockApi.getAll.mockReturnValue(of([...items, item(55, 'Gas', 80, 'MONTHLY', '2026-11-20')]));
      component.startAdd();

      component.saveItem({
        merchantId: 10,
        accountId: 1,
        amount: 80,
        frequency: 'MONTHLY',
        nextDate: '2026-11-20',
        active: true,
      });

      expect(mockApi.create).toHaveBeenCalledWith({
        userId: 1,
        merchantId: 10,
        accountId: 1,
        amount: 80,
        frequency: 'MONTHLY',
        nextDate: '2026-11-20',
        active: true,
      });
      expect(mockToast.success).toHaveBeenCalledWith('Recurring item added');
      expect(component.mode()).toBe('item');
      expect(component.selected()?.id).toBe(55);
    });

    it('should save changes to an item', () => {
      component.openItem(rent);

      component.saveItem({
        id: 2,
        merchantId: 102,
        accountId: 1,
        amount: 1550,
        frequency: 'MONTHLY',
        nextDate: '2026-11-01',
        active: true,
      });

      expect(mockApi.update).toHaveBeenCalledWith({
        id: 2,
        merchantId: 102,
        accountId: 1,
        amount: 1550,
        frequency: 'MONTHLY',
        nextDate: '2026-11-01',
        active: true,
      });
      expect(mockToast.success).toHaveBeenCalledWith('Recurring item updated');
    });

    it('should update the price to the new amount', () => {
      component.openItem(netflix);

      component.updatePrice();

      expect(mockApi.update).toHaveBeenCalledWith(
        expect.objectContaining({ id: 1, amount: 12, active: true, nextDate: '2026-11-03' }),
      );
      expect(mockToast.success).toHaveBeenCalledWith('Price updated');
    });

    it('should pause and resume through update', () => {
      component.openItem(rent);

      component.togglePaused();

      expect(mockApi.update).toHaveBeenLastCalledWith(
        expect.objectContaining({ id: 2, active: false }),
      );
      expect(mockToast.success).toHaveBeenCalledWith('Paused');

      component.openItem(gym);
      component.togglePaused();

      expect(mockApi.update).toHaveBeenLastCalledWith(
        expect.objectContaining({ id: 4, active: true }),
      );
      expect(mockToast.success).toHaveBeenCalledWith('Resumed');
    });

    it('should not send an update for an item that has no account, and say why', () => {
      component.openItem({ ...rent, account: null });

      component.togglePaused();

      expect(mockApi.update).not.toHaveBeenCalled();
      expect(mockToast.error).toHaveBeenCalledWith(
        'This item has no account yet. Edit it and choose one first.',
      );
    });

    it('should delete after confirmation and return to the overview', () => {
      component.openItem(rent);

      component.deleteItem();
      expect(mockConfirmation.confirm.mock.calls[0][0].message).toContain('Rent');
      confirmAccept();

      expect(mockApi.delete).toHaveBeenCalledWith(2);
      expect(mockToast.success).toHaveBeenCalledWith('Recurring item deleted');
      expect(component.mode()).toBe('overview');
    });

    it('should return to the overview with a toast when the shown item no longer exists', () => {
      component.openItem(rent);
      mockApi.getAll.mockReturnValue(of([netflix]));

      component.loadItems();

      expect(component.mode()).toBe('overview');
      expect(mockToast.error).toHaveBeenCalledWith('That item no longer exists.');
    });

    it('should show the saved amount in the form and clear the note after Update price', () => {
      component.openItem(netflix);
      fixture.detectChanges();
      mockApi.getAll.mockReturnValue(
        of([{ ...netflix, amount: 12, priceChange: null }, rent, prime, gym]),
      );

      component.updatePrice();
      fixture.detectChanges();

      const form = fixture.debugElement.query(By.directive(RecurringEditFormComponent))
        .componentInstance as RecurringEditFormComponent;
      expect(form.form.controls.amount.value).toBe(12);
      expect(fixture.nativeElement.querySelector('[data-testid="price-change"]')).toBeNull();
    });

    it('should save while the list is still reloading instead of dropping the click', () => {
      component.openItem(rent);
      mockApi.getAll.mockReturnValue(new Subject<RecurringTransaction[]>());
      component.loadItems();

      component.saveItem({
        id: 2,
        merchantId: 102,
        accountId: 1,
        amount: 1,
        frequency: 'MONTHLY',
        nextDate: '2026-11-01',
        active: true,
      });

      expect(mockApi.update).toHaveBeenCalledTimes(1);
    });

    it('should accept a pattern while the list is still reloading', () => {
      component.openReview();
      component.choosePattern(hulu);
      mockApi.getAll.mockReturnValue(new Subject<RecurringTransaction[]>());
      component.loadItems();

      component.acceptPattern(accept());

      expect(mockApi.create).toHaveBeenCalledTimes(1);
    });

    it('should block a second save, delete or accept while one is in flight', () => {
      mockApi.update.mockReturnValue(new Subject<number>());
      component.openItem(rent);
      const value = {
        id: 2,
        merchantId: 102,
        accountId: 1,
        amount: 1,
        frequency: 'MONTHLY' as RecurringFrequency,
        nextDate: '2026-11-01',
        active: true,
      };

      component.saveItem(value);
      component.saveItem(value);
      component.togglePaused();
      component.deleteItem();
      component.acceptPattern(accept());

      expect(mockApi.update).toHaveBeenCalledTimes(1);
      expect(mockApi.create).not.toHaveBeenCalled();
      expect(mockMerchants.addDescriptionLink).not.toHaveBeenCalled();
      expect(mockConfirmation.confirm).not.toHaveBeenCalled();
    });
  });

  describe('review', () => {
    it('should open the review from the strip and the overview', () => {
      component.openReview();

      expect(component.mode()).toBe('review');
    });

    it('should search merchants by the detected name before opening the form', () => {
      component.openReview();
      mockMerchants.getMerchants.mockClear();

      component.choosePattern(hulu);

      expect(mockMerchants.getMerchants).toHaveBeenCalledWith('Hulu', { page: 0, size: 20 });
      expect(component.mode()).toBe('review-form');
      expect(component.selectedPattern()?.patternKey).toBe('hulu');
    });

    it('should still open the form, and say so, when that search fails (PF-1187)', () => {
      component.openReview();
      mockMerchants.getMerchants.mockReturnValueOnce(throwError(() => new Error('down')));

      component.choosePattern(hulu);

      expect(component.mode()).toBe('review-form');
      expect(mockToast.error).toHaveBeenCalledExactlyOnceWith(
        'Failed to load merchants for this suggestion',
        undefined,
        expect.objectContaining({ label: 'Retry' }),
      );
    });

    it('should accept a pattern with an existing merchant: link, create, and remove it from the list', () => {
      component.openReview();
      component.choosePattern(hulu);

      component.acceptPattern(accept());

      expect(mockMerchants.createMerchant).not.toHaveBeenCalled();
      expect(mockMerchants.addDescriptionLink).toHaveBeenCalledWith(12, 'Hulu');
      expect(mockApi.create).toHaveBeenCalledWith({
        userId: 1,
        merchantId: 12,
        accountId: 2,
        amount: 17.99,
        frequency: 'MONTHLY',
        nextDate: '2026-11-14',
        active: true,
      });
      expect(component.patterns().map((p) => p.patternKey)).toEqual(['planet fit #4471']);
      expect(mockToast.success).toHaveBeenCalledWith('Added to recurring');
      expect(component.mode()).toBe('review');
    });

    it('should create a merchant first when the review asks to', () => {
      component.openReview();
      component.choosePattern(planetFit);

      component.acceptPattern(
        accept({ pattern: planetFit, merchantId: null, newMerchantName: 'Planet Fit', amount: 10 }),
      );

      expect(mockMerchants.createMerchant).toHaveBeenCalledWith({ userId: 1, name: 'Planet Fit' });
      expect(mockMerchants.addDescriptionLink).toHaveBeenCalledWith(99, 'PLANET FIT #4471');
      expect(mockApi.create).toHaveBeenCalledWith(expect.objectContaining({ merchantId: 99 }));
    });

    it('should not create the item when linking fails, and reuse the created merchant on retry', () => {
      mockMerchants.addDescriptionLink.mockReturnValueOnce(
        throwError(() => ({ error: { detail: 'Too long.' } })),
      );
      component.openReview();
      component.choosePattern(planetFit);
      const acceptance = accept({
        pattern: planetFit,
        merchantId: null,
        newMerchantName: 'Planet Fit',
      });

      component.acceptPattern(acceptance);

      expect(mockApi.create).not.toHaveBeenCalled();
      expect(mockToast.error).toHaveBeenCalledWith('Too long.');
      expect(component.mode()).toBe('review-form');

      component.acceptPattern(acceptance);

      expect(mockMerchants.createMerchant).toHaveBeenCalledTimes(1);
      expect(mockApi.create).toHaveBeenCalledWith(expect.objectContaining({ merchantId: 99 }));
    });

    describe('retries and leftovers (PF-885)', () => {
      const failLinkOnce = (): void => {
        mockMerchants.addDescriptionLink.mockReturnValueOnce(
          throwError(() => ({ error: { detail: 'Too long.' } })),
        );
      };
      const createAcceptance = (name: string): PatternAcceptance =>
        accept({ pattern: planetFit, merchantId: null, merchantName: null, newMerchantName: name });

      it('should create a new merchant and remove the old one when the retry changes the name', () => {
        failLinkOnce();
        component.openReview();
        component.choosePattern(planetFit);
        component.acceptPattern(createAcceptance('Planet Fit'));
        mockMerchants.createMerchant.mockReturnValueOnce(of(100));

        component.acceptPattern(createAcceptance('Planet Fitness'));

        expect(mockMerchants.createMerchant).toHaveBeenCalledTimes(2);
        expect(mockMerchants.deleteMerchant).toHaveBeenCalledWith(99);
        expect(mockApi.create).toHaveBeenCalledWith(expect.objectContaining({ merchantId: 100 }));
      });

      it('should drop the created merchant when the retry picks another merchant', () => {
        failLinkOnce();
        component.openReview();
        component.choosePattern(planetFit);
        component.acceptPattern(createAcceptance('Planet Fit'));

        component.acceptPattern(accept({ pattern: planetFit, merchantId: 12 }));

        expect(mockMerchants.deleteMerchant).toHaveBeenCalledWith(99);
        expect(mockApi.create).toHaveBeenCalledWith(expect.objectContaining({ merchantId: 12 }));
      });

      it('should remove an unused created merchant when the user leaves the form', () => {
        failLinkOnce();
        component.openReview();
        component.choosePattern(planetFit);
        component.acceptPattern(createAcceptance('Planet Fit'));

        component.back();

        expect(mockMerchants.deleteMerchant).toHaveBeenCalledWith(99);
      });

      it('should not store a description link that only repeats the merchant name', () => {
        component.openReview();
        component.choosePattern(hulu);
        component.acceptPattern(accept({ merchantName: ' hulu ' }));

        expect(mockMerchants.addDescriptionLink).not.toHaveBeenCalled();
        expect(mockApi.create).toHaveBeenCalledWith(expect.objectContaining({ merchantId: 12 }));
      });

      it('should not store a link for a new merchant named exactly like the detected text', () => {
        component.openReview();
        component.choosePattern(planetFit);
        component.acceptPattern(createAcceptance('planet fit #4471'));

        expect(mockMerchants.addDescriptionLink).not.toHaveBeenCalled();
        expect(mockApi.create).toHaveBeenCalledWith(expect.objectContaining({ merchantId: 99 }));
      });

      it('should keep the pattern review merchants apart from the edit form search', () => {
        component.openReview();
        component.choosePattern(hulu);
        const forPatterns = component.patternMerchants();
        mockMerchants.getMerchants.mockReturnValue(of(page([{ id: 77, name: 'Zed' } as Merchant])));

        component.onMerchantFilter('zed');

        expect(component.merchants().map((m) => m.id)).toEqual([77]);
        expect(component.patternMerchants()).toBe(forPatterns);
      });
    });

    it('should ignore a finished accept after the user went back', () => {
      const pending = new Subject<number>();
      mockApi.create.mockReturnValue(pending);
      component.openReview();
      component.choosePattern(hulu);
      component.acceptPattern(accept());

      component.back();
      component.back();
      pending.next(55);
      pending.complete();

      expect(mockToast.success).toHaveBeenCalledWith('Added to recurring');
      expect(component.mode()).toBe('overview');
    });

    it('should dismiss a pattern and move it to the dismissed list', () => {
      component.openReview();
      component.choosePattern(hulu);

      component.dismissPattern(hulu);

      expect(mockApi.dismiss).toHaveBeenCalledWith('hulu', 'Hulu');
      expect(component.patterns().map((p) => p.patternKey)).toEqual(['planet fit #4471']);
      expect(component.dismissed().map((d) => d.patternKey)).toContain('hulu');
      expect(mockToast.success).toHaveBeenCalledWith(
        'Dismissed',
        undefined,
        expect.objectContaining({ label: 'Undo' }),
      );
      expect(component.mode()).toBe('review');
    });

    it('should restore a dismissed pattern and detect it again', () => {
      mockApi.getSuggestions.mockClear();

      component.restorePattern(dismissedRow);

      expect(mockApi.restore).toHaveBeenCalledWith(5);
      expect(component.dismissed()).toEqual([]);
      expect(mockApi.getSuggestions).toHaveBeenCalled();
    });

    it('should say a pattern was restored', () => {
      component.restorePattern(dismissedRow);

      expect(mockToast.success).toHaveBeenCalledWith(`Restored ${dismissedRow.name}`);
    });

    it('should step back to the pattern list on Escape in the pattern form', () => {
      component.openReview();
      component.choosePattern(hulu);

      component.onPanelClose();

      expect(component.mode()).toBe('review');
    });

    it('should go back from the form to the list and from the list to the overview', () => {
      component.openReview();
      component.choosePattern(hulu);

      component.back();
      expect(component.mode()).toBe('review');
      expect(component.selectedPattern()).toBeNull();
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
      const row = fixture.nativeElement.querySelector('[data-testid="open-item"]') as HTMLElement;
      row.focus();

      component.openItem(rent);
      fixture.detectChanges();
      await fixture.whenStable();

      expect(document.activeElement).toBe(aside());

      component.closePanel();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(document.activeElement).toBe(row);
    });
  });

  describe('leftovers (PF-966)', () => {
    it('should offer Undo on the Dismissed toast and restore through it', () => {
      component.openReview();
      component.choosePattern(hulu);
      component.dismissPattern(hulu);

      const call = mockToast.success.mock.calls.find((c) => c[0] === 'Dismissed')!;
      const action = call[2]!;
      expect(action.label).toBe('Undo');
      mockApi.dismiss.mockClear();
      action.run();

      expect(mockApi.restore).toHaveBeenCalledWith(6);
      expect(component.dismissed().map((d) => d.patternKey)).not.toContain('hulu');
    });

    it('should name Pause in the confirm', () => {
      component.openItem(rent);
      dirtyForm();

      component.togglePaused();

      expect(mockConfirmation.confirm.mock.calls.at(-1)![0].header).toBe('Pause anyway?');
      expect(mockConfirmation.confirm.mock.calls.at(-1)![0].acceptLabel).toBe('Pause');
    });

    it('should name Resume in the confirm', () => {
      component.openItem(gym);
      dirtyForm();

      component.togglePaused();

      expect(mockConfirmation.confirm.mock.calls.at(-1)![0].header).toBe('Resume anyway?');
      expect(mockConfirmation.confirm.mock.calls.at(-1)![0].acceptLabel).toBe('Resume');
    });

    it('should name Update price in the confirm', () => {
      component.openItem(netflix);
      dirtyForm();

      component.updatePrice();

      expect(mockConfirmation.confirm.mock.calls.at(-1)![0].header).toBe('Update price anyway?');
      expect(mockConfirmation.confirm.mock.calls.at(-1)![0].acceptLabel).toBe('Update price');
    });

    it('should keep Discard changes? for leaving the form', () => {
      component.openItem(rent);
      dirtyForm();

      component.startAdd();

      expect(mockConfirmation.confirm.mock.calls.at(-1)![0].header).toBe('Discard changes?');
    });

    it('should call every entry point to the pattern review Review patterns', () => {
      const labels = Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button'))
        .map((b) => (b.textContent ?? '').trim())
        .filter((t) => t.startsWith('Review'));

      expect(labels.length).toBeGreaterThan(0);
      expect(new Set(labels)).toEqual(new Set(['Review patterns']));
    });
  });

  describe('a slow save that finishes after another panel was opened (PF-1185)', () => {
    it.each(['edit', 'add', 'delete'] as const)(
      'should leave the other panel and its edits alone after %s',
      (action) => {
        const response = new Subject<never>();
        mockApi.update.mockReturnValue(response);
        mockApi.create.mockReturnValue(response);
        mockApi.delete.mockReturnValue(response);
        const [first, second] = component.items();
        const value = { merchantId: 1, amount: 5 } as RecurringFormValue;
        if (action === 'add') {
          component.startAdd();
          component.saveItem(value);
        } else {
          component.openItem(first);
          if (action === 'edit') component.saveItem({ ...value, id: first.id });
          else {
            component.deleteItem();
            confirmAccept();
          }
        }
        component.openItem(second);
        dirtyForm();
        mockApi.getAll.mockClear();

        response.next(first.id as never);
        response.complete();

        expect(component.mode()).toBe('item');
        expect(component.selected()?.id).toBe(second.id);
        expect(
          fixture.debugElement.query(By.directive(RecurringEditFormComponent)).componentInstance
            .form.dirty,
        ).toBe(true);
        expect(mockToast.success).toHaveBeenCalledTimes(1);
        expect(mockApi.getAll).toHaveBeenCalledTimes(1);
      },
    );
  });
});
