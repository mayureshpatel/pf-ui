import { vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { YtdSummaryComponent } from './ytd-summary.component';

describe('YtdSummaryComponent', () => {
  let component: YtdSummaryComponent;
  let fixture: ComponentFixture<YtdSummaryComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [YtdSummaryComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(YtdSummaryComponent);
    component = fixture.componentInstance;
  });

  function setInputs(
    year: number,
    totalIncome: number,
    totalExpense: number,
    avgSavingsRate: number,
  ): void {
    fixture.componentRef.setInput('year', year);
    fixture.componentRef.setInput('totalIncome', totalIncome);
    fixture.componentRef.setInput('totalExpense', totalExpense);
    fixture.componentRef.setInput('avgSavingsRate', avgSavingsRate);
    fixture.detectChanges();
  }

  it('should render the year, income, and expenses as received', () => {
    setInputs(2026, 12000, 8000, 33.3);

    const text: string = fixture.nativeElement.textContent;
    expect(text).toContain('2026 so far');
    expect(text).toContain('$12,000.00');
    expect(text).toContain('$8,000.00');
  });

  describe('title', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('should say "so far" for the current year', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(2026, 5, 15));

      setInputs(2026, 12000, 8000, 33.3);

      expect(fixture.nativeElement.textContent).toContain('2026 so far');
    });

    it('should say "total" instead of "so far" for a finished year', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(2026, 5, 15));

      setInputs(2025, 12000, 8000, 33.3);

      const text: string = fixture.nativeElement.textContent;
      expect(text).toContain('2025 total');
      expect(text).not.toContain('so far');
    });
  });

  describe('scope caption', () => {
    it('should say the card covers the whole year, not just the selected period', () => {
      setInputs(2026, 12000, 8000, 33.3);

      const caption: string = fixture.nativeElement.querySelector(
        '[data-testid="ytd-scope"]',
      ).textContent;
      expect(caption).toContain('whole year');
      expect(caption).toContain('not just the period');
    });
  });

  describe('netSavings', () => {
    it('should compute income minus expense, not just display a passed-in value', () => {
      setInputs(2026, 12000, 8000, 33.3);

      expect(component.netSavings()).toBe(4000);
      expect(fixture.nativeElement.textContent).toContain('$4,000.00');
    });

    it('should go negative when expenses exceed income', () => {
      setInputs(2026, 5000, 9000, -80);

      expect(component.netSavings()).toBe(-4000);
    });
  });

  describe('net savings colour', () => {
    function netSavingsElements(): HTMLElement[] {
      const label: HTMLElement | undefined = Array.from<HTMLElement>(
        fixture.nativeElement.querySelectorAll('span'),
      ).find((el) => el.textContent?.trim() === 'Net savings');
      return [label as HTMLElement, label?.nextElementSibling as HTMLElement];
    }

    it('should colour the label and amount with the AA shade pair', () => {
      setInputs(2026, 12000, 8000, 33.3);

      for (const el of netSavingsElements()) {
        expect(el.classList.contains('text-primary-700')).toBe(true);
        expect(el.classList.contains('dark:text-primary-400')).toBe(true);
        expect(el.classList.contains('text-primary')).toBe(false);
      }
    });
  });

  describe('savingsRateStyles', () => {
    it('should use the emerald (strong) tier at 20% or above', () => {
      setInputs(2026, 10000, 8000, 20);

      expect(component.savingsRateStyles()).toContain('text-emerald-700 dark:text-emerald-400');
    });

    it('should use the amber (moderate) tier between 0 and 20%', () => {
      setInputs(2026, 10000, 9000, 10);

      expect(component.savingsRateStyles()).toContain('text-amber-700 dark:text-amber-400');
    });

    it('should use the rose (poor) tier at 0% or below', () => {
      setInputs(2026, 8000, 10000, -25);

      expect(component.savingsRateStyles()).toContain('text-rose-700');
    });

    it('should treat exactly 0% as the rose tier, not amber', () => {
      setInputs(2026, 10000, 10000, 0);

      expect(component.savingsRateStyles()).toContain('text-rose-700');
    });
  });

  it('should clamp the progress bar width to 100% even when the rate exceeds it', () => {
    setInputs(2026, 20000, 1000, 150);

    const bar = fixture.nativeElement.querySelector('.bg-primary-700.h-full');
    expect(bar.style.width).toBe('100%');
  });

  it('should clamp the progress bar width to 0% for a negative rate, not a negative width', () => {
    setInputs(2026, 5000, 9000, -80);

    const bar = fixture.nativeElement.querySelector('.bg-primary-700.h-full');
    expect(bar.style.width).toBe('0%');
  });
  it('should title the card with a heading so it can be jumped to', () => {
    setInputs(2026, 12000, 8000, 33.3);

    expect(fixture.nativeElement.querySelector('h2')?.textContent).toContain('2026 so far');
  });

  it('should draw the income figure in the emerald shade that reads on white', () => {
    setInputs(2026, 12000, 8000, 33.3);

    const figure: HTMLElement = Array.from<HTMLElement>(
      fixture.nativeElement.querySelectorAll('span'),
    ).find((el: HTMLElement): boolean => el.textContent?.includes('$12,000.00') ?? false)!;
    expect(figure.classList).toContain('text-emerald-700');
    expect(figure.classList).not.toContain('text-emerald-600');
  });
});
