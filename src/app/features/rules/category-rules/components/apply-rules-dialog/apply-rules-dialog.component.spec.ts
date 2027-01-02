import { vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ApplyRulesDialogComponent } from './apply-rules-dialog.component';
import { RuleChangePreview } from '@models/category-rule.model';

describe('ApplyRulesDialogComponent', () => {
  let component: ApplyRulesDialogComponent;
  let fixture: ComponentFixture<ApplyRulesDialogComponent>;

  const preview = (description: string, oldValue: string, newValue: string): RuleChangePreview => ({
    description,
    oldValue,
    newValue,
  });

  const setPreviewItems = (items: RuleChangePreview[]): void => {
    fixture.componentRef.setInput('previewItems', items);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ApplyRulesDialogComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(ApplyRulesDialogComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('visible', true);
  });

  it('should create', () => {
    setPreviewItems([]);

    expect(component).toBeTruthy();
  });

  describe('totalCount', () => {
    it('should equal the number of preview items', () => {
      setPreviewItems([
        preview('AMZN', 'Uncategorized', 'Shopping'),
        preview('WALMART', '', 'Groceries'),
      ]);

      expect(component.totalCount()).toBe(2);
    });

    it('should be zero when nothing matches the ruleset', () => {
      setPreviewItems([]);

      expect(component.totalCount()).toBe(0);
    });
  });

  describe('applyLabel', () => {
    it('PF-945: should say how many changes the button will apply', () => {
      setPreviewItems([preview('AMZN', '', 'Shopping')]);
      expect(component.applyLabel()).toBe('Apply 1 change');

      setPreviewItems([preview('AMZN', '', 'Shopping'), preview('WALMART', '', 'Groceries')]);
      expect(component.applyLabel()).toBe('Apply 2 changes');
    });
  });

  describe('isLargeUpdate', () => {
    it('should be false at exactly the 50-item threshold', () => {
      setPreviewItems(Array.from({ length: 50 }, (_, i) => preview(`txn ${i}`, '', 'Shopping')));

      expect(component.isLargeUpdate()).toBe(false);
    });

    it('should be true just above the 50-item threshold', () => {
      setPreviewItems(Array.from({ length: 51 }, (_, i) => preview(`txn ${i}`, '', 'Shopping')));

      expect(component.isLargeUpdate()).toBe(true);
    });
  });

  describe('onCancel', () => {
    it('should close the dialog without emitting confirm', () => {
      setPreviewItems([]);
      const confirmSpy = vi.fn();
      component.confirm.subscribe(confirmSpy);

      component.onCancel();

      expect(component.visible()).toBe(false);
      expect(confirmSpy).not.toHaveBeenCalled();
    });
  });

  describe('onConfirm', () => {
    it('should emit confirm without closing the dialog itself', () => {
      setPreviewItems([]);
      const confirmSpy = vi.fn();
      component.confirm.subscribe(confirmSpy);

      component.onConfirm();

      expect(confirmSpy).toHaveBeenCalled();
      expect(component.visible()).toBe(true);
    });
  });

  describe('rendering', () => {
    it('should show the zero-match state with no large-update warning', () => {
      setPreviewItems([]);

      const text: string = fixture.nativeElement.textContent;
      expect(text).toContain('0 transactions to update');
      expect(text).not.toContain('This is a large batch');
      expect(fixture.nativeElement.querySelectorAll('tbody tr')).toHaveLength(0);
    });

    it('should singularize the summary label for exactly one match', () => {
      setPreviewItems([preview('AMZN', '', 'Shopping')]);

      expect(fixture.nativeElement.textContent).toContain('1 transaction to update');
    });

    it('should pluralize the summary label for more than one match', () => {
      setPreviewItems([preview('AMZN', '', 'Shopping'), preview('WALMART', '', 'Groceries')]);

      expect(fixture.nativeElement.textContent).toContain('2 transactions to update');
    });

    it('should show the large-batch warning once over 50 matches', () => {
      setPreviewItems(Array.from({ length: 51 }, (_, i) => preview(`txn ${i}`, '', 'Shopping')));

      expect(fixture.nativeElement.textContent).toContain('This is a large batch');
    });

    it('should render the field label in the header and summary copy', () => {
      fixture.componentRef.setInput('fieldLabel', 'Merchant');
      setPreviewItems([]);

      const text: string = fixture.nativeElement.textContent;
      expect(text).toContain('Apply merchant rules');
      expect(text).toContain('Each one gets the merchant your rules choose');
    });

    it("should default the field label to 'Value' when not provided", () => {
      setPreviewItems([]);

      expect(fixture.nativeElement.textContent).toContain('Apply value rules');
    });

    it("should render 'Unset' in place of a blank old value", () => {
      setPreviewItems([preview('AMZN', '', 'Shopping')]);

      const text: string = fixture.nativeElement.textContent;
      expect(text).toContain('Unset');
      expect(text).not.toContain('undefined');
    });

    it('should render the actual old value when present, not the Unset placeholder', () => {
      setPreviewItems([preview('AMZN', 'Uncategorized', 'Shopping')]);

      const text: string = fixture.nativeElement.textContent;
      expect(text).toContain('Uncategorized');
      expect(text).not.toContain('Unset');
    });

    it('should render one ledger row per preview item with description and new value', () => {
      setPreviewItems([
        preview('AMZN MKTP US', 'Uncategorized', 'Shopping'),
        preview('WALMART', '', 'Groceries'),
      ]);

      const rows = fixture.nativeElement.querySelectorAll('tbody tr');
      expect(rows).toHaveLength(2);
      const text: string = fixture.nativeElement.textContent;
      expect(text).toContain('AMZN MKTP US');
      expect(text).toContain('Shopping');
      expect(text).toContain('WALMART');
      expect(text).toContain('Groceries');
    });

    it('PF-915: should draw the new value in the emerald pair that reads on white', () => {
      setPreviewItems([preview('AMZN MKTP US', 'Uncategorized', 'Shopping')]);

      const newValue = Array.from<HTMLElement>(
        fixture.nativeElement.querySelectorAll('tbody span'),
      ).find((el) => el.textContent?.trim() === 'Shopping');

      expect(newValue).toBeTruthy();
      expect(newValue!.classList).toContain('text-emerald-700');
      expect(newValue!.classList).toContain('dark:text-emerald-400');
      expect(newValue!.classList).not.toContain('text-emerald-600');
    });
  });

  describe('decided by', () => {
    const column = (): HTMLElement | null =>
      Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('th')).find((th) =>
        th.textContent?.includes('Decided by'),
      ) ?? null;

    it('should show no rule column for changes that do not name a rule', () => {
      setPreviewItems([preview('AMZN', 'Uncategorized', 'Shopping')]);

      expect(component.showsRule()).toBe(false);
      expect(column()).toBeNull();
    });

    it('should show the rule that decides each change when the changes name one', () => {
      fixture.componentRef.setInput('fieldLabel', 'Merchant');
      setPreviewItems([
        {
          ...preview('KROGER #431', '', 'Kroger'),
          decidedBy: 'a rule with keyword "kroger" (priority 5)',
        },
      ]);

      expect(component.showsRule()).toBe(true);
      expect(column()!.textContent).toContain('Decided by');
      expect(fixture.nativeElement.textContent).toContain('a rule with keyword "kroger"');
      expect(fixture.nativeElement.textContent).toContain('Apply merchant rules');
    });
  });
});
