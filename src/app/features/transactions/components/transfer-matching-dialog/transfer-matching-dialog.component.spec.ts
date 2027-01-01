import { vi, Mocked } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { of, Subject, throwError } from 'rxjs';

import { TransferMatchingDialogComponent } from './transfer-matching-dialog.component';
import { TransactionApiService } from '../../services/transaction-api.service';
import { ToastService } from '@core/services/toast.service';
import { Transaction, TransferSuggestion } from '@models/transaction.model';

describe('TransferMatchingDialogComponent', () => {
  let component: TransferMatchingDialogComponent;
  let fixture: ComponentFixture<TransferMatchingDialogComponent>;
  let mockTransactionApi: Mocked<
    Pick<TransactionApiService, 'getTransferSuggestions' | 'markAsTransfer' | 'unmarkAsTransfer'>
  >;
  let mockToast: Mocked<Pick<ToastService, 'success' | 'error'>>;

  const txn = (id: number, description: string): Transaction =>
    ({
      id,
      account: { name: 'Checking' },
      category: null,
      amount: -100,
      date: new Date('2026-01-15'),
      description,
      type: 'TRANSFER',
      merchant: { name: description },
    }) as unknown as Transaction;

  const mockSuggestions: TransferSuggestion[] = [
    { sourceTransaction: txn(1, 'Out'), targetTransaction: txn(2, 'In'), confidenceScore: 0.9 },
  ];

  beforeEach(async () => {
    mockTransactionApi = {
      getTransferSuggestions: vi.fn().mockReturnValue(of(mockSuggestions)),
      markAsTransfer: vi.fn().mockReturnValue(of(undefined)),
      unmarkAsTransfer: vi.fn().mockReturnValue(of(undefined)),
    };
    mockToast = { success: vi.fn(), error: vi.fn() };

    await TestBed.configureTestingModule({
      imports: [TransferMatchingDialogComponent, NoopAnimationsModule],
      providers: [
        { provide: TransactionApiService, useValue: mockTransactionApi },
        { provide: ToastService, useValue: mockToast },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TransferMatchingDialogComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('visible', true);
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should give the Confirm Pair button an accessible name (PF-186)', () => {
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('button:has(.pi-check)');
    expect(button.getAttribute('aria-label')).toBe('Confirm Pair');
  });

  it('should give the Ignore button an accessible name (PF-186)', () => {
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('button:has(.pi-times)');
    expect(button.getAttribute('aria-label')).toBe('Ignore');
  });

  it('PF-891: should colour the match-confidence pill with the accessible emerald pair', () => {
    const pill = Array.from(document.querySelectorAll('span')).find((el) =>
      el.textContent?.includes('% match'),
    );

    expect(pill).toBeTruthy();
    expect(pill!.classList).toContain('text-primary-700');
    expect(pill!.classList).toContain('dark:text-primary-400');
    expect(pill!.classList).not.toContain('text-primary');
  });

  it('PF-915: should draw the incoming amount in the emerald pair that reads on white', () => {
    const incoming = Array.from<HTMLElement>(document.querySelectorAll('span.row-amount')).find(
      (el) => el.textContent?.trim().startsWith('+'),
    );

    expect(incoming).toBeTruthy();
    expect(incoming!.classList).toContain('text-emerald-700');
    expect(incoming!.classList).toContain('dark:text-emerald-400');
    expect(incoming!.classList).not.toContain('text-emerald-600');
  });

  describe('PF-945: approving matches', () => {
    const pair = (a: number, b: number, score: number): TransferSuggestion => ({
      sourceTransaction: txn(a, 'Out'),
      targetTransaction: txn(b, 'In'),
      confidenceScore: score,
    });

    const load = (data: TransferSuggestion[]): void => {
      mockTransactionApi.getTransferSuggestions.mockReturnValue(of(data));
      fixture.componentRef.setInput('visible', false);
      fixture.detectChanges();
      fixture.componentRef.setInput('visible', true);
      fixture.detectChanges();
    };

    it('lists a transfer once when the matcher reports it in both directions', () => {
      load([pair(1, 2, 0.9), pair(2, 1, 0.95), pair(3, 4, 0.8)]);

      expect(component.suggestions().length).toBe(2);
      expect(
        component
          .suggestions()
          .find((s) => s.sourceTransaction.id === 2 || s.sourceTransaction.id === 1)!
          .confidenceScore,
      ).toBe(0.95);
    });

    it('names the number of pairs in the Approve button and counts only high-confidence ones', () => {
      load([pair(1, 2, 0.95), pair(3, 4, 0.9), pair(5, 6, 0.7)]);

      expect(component.approveAllLabel()).toBe('Approve 2 pairs');
    });

    it('approves only the high-confidence pairs and leaves the rest for review', () => {
      load([pair(1, 2, 0.95), pair(5, 6, 0.7)]);

      component.confirmAll();

      expect(mockTransactionApi.markAsTransfer).toHaveBeenCalledWith([1, 2]);
      expect(component.suggestions().map((s) => s.sourceTransaction.id)).toEqual([5]);
    });

    it('groups rows into Ready to approve and Needs review, ready first', () => {
      load([pair(5, 6, 0.7), pair(1, 2, 0.95)]);

      expect(component.groups().map((g) => g.name)).toEqual(['Ready to approve', 'Needs review']);
    });

    it('keeps the dialog open after approving and offers Undo', () => {
      load([pair(1, 2, 0.95)]);

      component.confirmAll();
      fixture.detectChanges();

      expect(component.visible()).toBe(true);
      expect(document.querySelector('[data-testid="approval-status"]')?.textContent).toContain(
        'Approved 1 pair',
      );
    });

    it('undoes the last approval: unmarks the same ids and puts the pairs back', () => {
      load([pair(1, 2, 0.95)]);
      component.confirmAll();
      expect(component.suggestions().length).toBe(0);

      component.undoLastApproval();

      expect(mockTransactionApi.unmarkAsTransfer).toHaveBeenCalledWith([1, 2]);
      expect(component.suggestions().length).toBe(1);
      expect(component.lastApproved()).toBeNull();
    });
  });

  describe('PF-1050: working through pairs', () => {
    const pair = (a: number, b: number, score: number): TransferSuggestion => ({
      sourceTransaction: txn(a, `Out ${a}`),
      targetTransaction: txn(b, `In ${b}`),
      confidenceScore: score,
    });
    const byId = (id: string): HTMLElement | null =>
      document.querySelector(`[data-testid="${id}"]`);
    const pairs = (): HTMLElement[] =>
      Array.from(document.querySelectorAll<HTMLElement>('[data-testid="transfer-pair"]'));
    const approve = (index: number): HTMLButtonElement =>
      pairs()[index].querySelector<HTMLButtonElement>('button[aria-label="Confirm Pair"]')!;
    const press = async (button: HTMLButtonElement): Promise<void> => {
      button.focus();
      button.click();
      fixture.detectChanges();
      await fixture.whenStable();
    };
    const reopen = (): void => {
      fixture.componentRef.setInput('visible', false);
      fixture.detectChanges();
      fixture.componentRef.setInput('visible', true);
      fixture.detectChanges();
    };
    const load = (data: TransferSuggestion[]): void => {
      mockTransactionApi.getTransferSuggestions.mockReturnValue(of(data));
      reopen();
    };

    it('shows an error with Retry, not the empty message, when the load fails', () => {
      mockTransactionApi.getTransferSuggestions.mockReturnValue(
        throwError(() => new Error('down')),
      );
      reopen();

      expect(byId('transfers-failed')?.textContent).toContain(
        "Couldn't load the possible transfers",
      );
      expect(byId('transfers-failed')?.getAttribute('role')).toBe('alert');
      expect(document.body.textContent).not.toContain('No pending transfers to review');
      expect(pairs()).toHaveLength(0);

      mockTransactionApi.getTransferSuggestions.mockReturnValue(of([pair(1, 2, 0.95)]));
      byId('transfers-retry')?.querySelector('button')?.click();
      fixture.detectChanges();

      expect(byId('transfers-failed')).toBeNull();
      expect(pairs()).toHaveLength(1);
    });

    it('puts focus back after a retry, on Retry if it fails again and on a pair if it works', async () => {
      mockTransactionApi.getTransferSuggestions.mockReturnValue(
        throwError(() => new Error('down')),
      );
      reopen();
      const retry = (): HTMLButtonElement => byId('transfers-retry')!.querySelector('button')!;
      const answers = [new Subject<TransferSuggestion[]>(), new Subject<TransferSuggestion[]>()];
      answers.forEach((a) => mockTransactionApi.getTransferSuggestions.mockReturnValueOnce(a));

      await press(retry());
      answers[0].error(new Error('down'));
      fixture.detectChanges();
      await fixture.whenStable();
      expect(document.activeElement).toBe(retry());

      await press(retry());
      answers[1].next([pair(1, 2, 0.95)]);
      fixture.detectChanges();
      await fixture.whenStable();
      expect(document.activeElement).toBe(approve(0));
    });

    it('says it is loading until the server answers, then that there is nothing to review', () => {
      const answer = new Subject<TransferSuggestion[]>();
      mockTransactionApi.getTransferSuggestions.mockReturnValue(answer);
      reopen();

      expect(byId('transfers-loading')).not.toBeNull();
      expect(byId('transfers-empty')).toBeNull();

      answer.next([]);
      fixture.detectChanges();

      expect(byId('transfers-loading')).toBeNull();
      expect(byId('transfers-empty')).not.toBeNull();
    });

    it('moves focus to the next pair after an approval, then to Undo, then back to a pair', async () => {
      load([pair(1, 2, 0.95), pair(3, 4, 0.92)]);

      await press(approve(0));
      expect(pairs()).toHaveLength(1);
      expect(document.activeElement).toBe(approve(0));

      await press(approve(0));
      const undo = byId('undo-approval')!.querySelector('button')!;
      expect(pairs()).toHaveLength(0);
      expect(document.activeElement).toBe(undo);

      await press(undo);
      expect(pairs()).toHaveLength(1);
      expect(document.activeElement).toBe(approve(0));
    });

    it('puts back every pair an approval removed, including others with the same transaction', () => {
      load([pair(1, 2, 0.95), pair(1, 3, 0.7), pair(5, 6, 0.7)]);

      component.confirmAll();
      expect(component.suggestions()).toHaveLength(1);

      component.undoLastApproval();

      expect(component.suggestions()).toHaveLength(3);
    });

    it('labels the side that left an account as money out, whichever order the server sends', () => {
      const moved = (type: string, id: number, name: string): Transaction => ({
        ...txn(id, name),
        type: type as Transaction['type'],
      });
      load([
        {
          sourceTransaction: moved('INCOME', 1, 'Card received'),
          targetTransaction: moved('EXPENSE', 2, 'Bank paid'),
          confidenceScore: 0.9,
        },
        {
          sourceTransaction: moved('TRANSFER_OUT', 3, 'Savings sent'),
          targetTransaction: moved('TRANSFER_IN', 4, 'Checking received'),
          confidenceScore: 0.9,
        },
      ]);

      const sides = (id: string): string[] =>
        Array.from(document.querySelectorAll(`[data-testid="${id}"]`)).map(
          (e) => e.querySelector('[title]')?.textContent?.trim() ?? '',
        );
      expect(sides('money-out')).toEqual(['Bank paid', 'Savings sent']);
      expect(sides('money-in')).toEqual(['Card received', 'Checking received']);
    });

    it('is titled with the words of the control that opens it', () => {
      load([]);

      expect(document.querySelector('[role="dialog"] .p-dialog-title')?.textContent?.trim()).toBe(
        'Review transfers',
      );
    });

    it('ignores a second approval while the first is being saved', () => {
      load([pair(1, 2, 0.95), pair(3, 4, 0.92)]);
      mockTransactionApi.markAsTransfer.mockReturnValue(new Subject<void>());

      approve(0).click();
      approve(1).click();

      expect(mockTransactionApi.markAsTransfer.mock.calls).toEqual([[[1, 2]]]);
    });
  });
});
