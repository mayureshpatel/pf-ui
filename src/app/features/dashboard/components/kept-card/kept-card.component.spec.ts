import { ComponentFixture, TestBed } from '@angular/core/testing';
import { KeptCardComponent } from './kept-card.component';

describe('KeptCardComponent', () => {
  let fixture: ComponentFixture<KeptCardComponent>;
  let component: KeptCardComponent;

  function setInputs(values: {
    income: number;
    expense: number;
    previousIncome: number;
    previousExpense: number;
    savingsRate: number;
  }): void {
    for (const [name, value] of Object.entries(values)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
  }

  function query<T extends HTMLElement>(selector: string): T {
    return fixture.nativeElement.querySelector(selector) as T;
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [KeptCardComponent] }).compileComponents();
    fixture = TestBed.createComponent(KeptCardComponent);
    component = fixture.componentInstance;
  });

  describe('kept amount', () => {
    it('should be income minus expense', () => {
      setInputs({
        income: 6400,
        expense: 4558,
        previousIncome: 6000,
        previousExpense: 4400,
        savingsRate: 28.8,
      });

      expect(component.kept()).toBe(1842);
      expect(component.isNegative()).toBe(false);
    });

    it('should round away floating point noise to whole cents', () => {
      setInputs({
        income: 0.3,
        expense: 0.1,
        previousIncome: 0,
        previousExpense: 0,
        savingsRate: 66.7,
      });

      expect(component.kept()).toBe(0.2);
    });

    it('should flag a negative amount when expenses exceed income', () => {
      setInputs({
        income: 1000,
        expense: 1500,
        previousIncome: 1000,
        previousExpense: 900,
        savingsRate: -50,
      });

      expect(component.kept()).toBe(-500);
      expect(component.isNegative()).toBe(true);
      expect(query('[data-testid="kept-amount"]').className).toContain('text-rose-700');
    });
  });

  describe('AA contrast shades for positive text', () => {
    beforeEach(() => {
      setInputs({
        income: 6400,
        expense: 4558,
        previousIncome: 6000,
        previousExpense: 4400,
        savingsRate: 28.8,
      });
    });

    it('should colour the positive kept amount with the AA shade pair', () => {
      const classes: DOMTokenList = query('[data-testid="kept-amount"]').classList;
      expect(classes.contains('text-primary-700')).toBe(true);
      expect(classes.contains('dark:text-primary-400')).toBe(true);
      expect(classes.contains('text-primary')).toBe(false);
    });

    it('should colour the positive savings-rate pill with the AA shade pair', () => {
      const classes: DOMTokenList = query('[data-testid="kept-rate"]').classList;
      expect(classes.contains('text-primary-700')).toBe(true);
      expect(classes.contains('dark:text-primary-400')).toBe(true);
      expect(classes.contains('text-primary')).toBe(false);
    });
  });

  describe('savings rate pill and bar', () => {
    it('should not show a negative savings rate in the healthy colour', () => {
      setInputs({
        income: 1000,
        expense: 1500,
        previousIncome: 1000,
        previousExpense: 900,
        savingsRate: -50,
      });

      const pill = query('[data-testid="kept-rate"]');
      expect(pill.textContent?.trim()).toBe('-50.0% of income');
      expect(pill.className).toContain('text-rose-700');
      expect(pill.className).not.toContain('text-primary');
    });

    it('should show the rate as a share of income and size the bar to it', () => {
      setInputs({
        income: 6400,
        expense: 4558,
        previousIncome: 0,
        previousExpense: 0,
        savingsRate: 28.8,
      });

      expect(query('[data-testid="kept-rate"]').textContent?.trim()).toBe('28.8% of income');
      expect(component.barWidth()).toBe(28.8);
    });

    it('should show "No income" and an empty bar when there is no income', () => {
      setInputs({
        income: 0,
        expense: 200,
        previousIncome: 0,
        previousExpense: 0,
        savingsRate: 0,
      });

      expect(query('[data-testid="kept-rate"]').textContent?.trim()).toBe('No income');
      expect(component.barWidth()).toBe(0);
    });

    it('should clamp a rate above 100 and below 0', () => {
      setInputs({
        income: 100,
        expense: 0,
        previousIncome: 0,
        previousExpense: 0,
        savingsRate: 140,
      });
      expect(component.barWidth()).toBe(100);

      setInputs({
        income: 100,
        expense: 300,
        previousIncome: 0,
        previousExpense: 0,
        savingsRate: -200,
      });
      expect(component.barWidth()).toBe(0);
    });

    it('should expose the bar as a labelled progressbar', () => {
      setInputs({
        income: 6400,
        expense: 4558,
        previousIncome: 0,
        previousExpense: 0,
        savingsRate: 28.8,
      });

      const bar = query('[role="progressbar"]');
      expect(bar.getAttribute('aria-label')).toBe('Savings rate');
      expect(bar.getAttribute('aria-valuenow')).toBe('28.8');
      expect(bar.getAttribute('aria-valuemin')).toBe('0');
      expect(bar.getAttribute('aria-valuemax')).toBe('100');
    });
  });

  describe('change against the previous period', () => {
    it('should say more when the kept amount rose', () => {
      setInputs({
        income: 6400,
        expense: 4558,
        previousIncome: 6000,
        previousExpense: 4400,
        savingsRate: 28.8,
      });

      expect(component.change()).toBe(242);
      expect(query('[data-testid="kept-change"]').textContent).toContain('more than last period');
    });

    it('should say less when the kept amount fell', () => {
      setInputs({
        income: 6400,
        expense: 4558,
        previousIncome: 7000,
        previousExpense: 4500,
        savingsRate: 28.8,
      });

      expect(component.change()).toBe(-658);
      expect(query('[data-testid="kept-change"]').textContent).toContain('less than last period');
    });

    it('should say the same when nothing changed', () => {
      setInputs({
        income: 100,
        expense: 40,
        previousIncome: 100,
        previousExpense: 40,
        savingsRate: 60,
      });

      expect(query('[data-testid="kept-change"]').textContent).toContain('Same as last period');
    });

    it('should compare against zero when the previous period had no activity', () => {
      setInputs({
        income: 500,
        expense: 100,
        previousIncome: 0,
        previousExpense: 0,
        savingsRate: 80,
      });

      expect(component.change()).toBe(400);
      expect(query('[data-testid="kept-change"]').textContent).toContain('more than last period');
      expect(fixture.nativeElement.textContent).not.toContain('NaN');
    });
  });
});
