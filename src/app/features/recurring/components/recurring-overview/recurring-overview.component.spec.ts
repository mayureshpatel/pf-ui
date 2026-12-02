import { ComponentFixture, TestBed } from '@angular/core/testing';
import { RecurringFrequency, RecurringTransaction } from '@models/recurring.model';
import { RecurringOverviewComponent } from './recurring-overview.component';

const YEAR = new Date().getFullYear();

const item = (
  id: number,
  name: string,
  nextDate: string,
  over: Partial<RecurringTransaction> = {},
): RecurringTransaction =>
  ({
    id,
    merchant: { id, name },
    amount: 10,
    frequency: 'MONTHLY' as RecurringFrequency,
    nextDate,
    active: true,
    ...over,
  }) as RecurringTransaction;

describe('RecurringOverviewComponent', () => {
  let fixture: ComponentFixture<RecurringOverviewComponent>;
  let component: RecurringOverviewComponent;

  function render(
    over: Partial<{
      monthly: number;
      yearly: number;
      services: number;
      comingUp: RecurringTransaction[];
      priceChanges: RecurringTransaction[];
      patternCount: number;
    }> = {},
  ): void {
    fixture.componentRef.setInput('totals', {
      monthly: over.monthly ?? 489.55,
      yearly: over.yearly ?? 5874.6,
      services: over.services ?? 6,
    });
    fixture.componentRef.setInput('comingUp', over.comingUp ?? []);
    fixture.componentRef.setInput('priceChanges', over.priceChanges ?? []);
    fixture.componentRef.setInput('patternCount', over.patternCount ?? 0);
    fixture.detectChanges();
  }
  const text = (): string => (fixture.nativeElement.textContent ?? '').replace(/\s+/g, ' ').trim();
  const button = (name: string): HTMLButtonElement | undefined =>
    (Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[]).find(
      (b) => (b.textContent ?? '').trim() === name,
    );

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RecurringOverviewComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(RecurringOverviewComponent);
    component = fixture.componentInstance;
  });

  it('should show the monthly, yearly and service figures', () => {
    render();

    expect(text()).toContain('You pay about $489.55 / month');
    expect(text()).toContain('$5,874.60 a year, across 6 services');
  });

  it('should say 1 service in the singular', () => {
    render({ services: 1 });

    expect(text()).toContain('across 1 service');
    expect(text()).not.toContain('across 1 services');
  });

  it('should list what is coming up with its date', () => {
    render({ comingUp: [item(1, 'Rent', `${YEAR}-11-01`), item(2, 'Netflix', `${YEAR}-11-03`)] });

    expect(text()).toContain('Coming up');
    expect(text()).toContain('Nov 1 · Rent');
    expect(text()).toContain('Nov 3 · Netflix');
  });

  it('should list each price change', () => {
    render({
      priceChanges: [
        item(1, 'Netflix', `${YEAR}-11-03`, {
          priceChange: { previousAmount: 10, newAmount: 12, since: `${YEAR}-09-03` },
        }),
      ],
    });

    expect(text()).toContain('Netflix: $10.00 to $12.00 since Sep 3');
  });

  it('should show Review patterns only when patterns were found', () => {
    render({ patternCount: 0 });

    expect(button('Review patterns')).toBeUndefined();

    render({ patternCount: 3 });

    expect(button('Review patterns')).toBeDefined();
  });

  it('should say nothing is tracked yet at zero services', () => {
    render({ services: 0, monthly: 0, yearly: 0 });

    expect(text()).toContain('Nothing tracked yet.');
    expect(text()).not.toContain('You pay about');
  });

  it('should emit reviewPatterns from the Review patterns button', () => {
    const events: string[] = [];
    component.reviewPatterns.subscribe(() => events.push('review'));
    render({ patternCount: 2 });

    button('Review patterns')?.click();

    expect(events).toEqual(['review']);
  });

  it('should open the item when a coming-up or price-change line is clicked', () => {
    const opened: number[] = [];
    component.openItem.subscribe((i: RecurringTransaction) => opened.push(i.id));
    const netflix = item(7, 'Netflix', `${YEAR}-09-03`, {
      priceChange: { previousAmount: 10, newAmount: 12, since: `${YEAR}-09-03` },
    } as Partial<RecurringTransaction>);
    render({ comingUp: [netflix], priceChanges: [netflix] });

    fixture.nativeElement.querySelector('[data-testid="open-upcoming"]').click();
    fixture.nativeElement.querySelector('[data-testid="open-price-change"]').click();

    expect(opened).toEqual([7, 7]);
  });

  it('should not say nothing is tracked while paused items exist (PF-966)', () => {
    fixture.componentRef.setInput('pausedCount', 2);
    render({ services: 0, monthly: 0, yearly: 0 });

    expect(text()).not.toContain('Nothing tracked yet.');
    expect(text()).toContain('Nothing active. 2 paused.');
  });

  it('should still say nothing is tracked when there are no items at all (PF-966)', () => {
    render({ services: 0, monthly: 0, yearly: 0 });

    expect(text()).toContain('Nothing tracked yet.');
  });

  it('should keep the per-month figure from wrapping onto a dangling slash (PF-966)', () => {
    render();

    const unit = fixture.nativeElement.querySelector('[data-testid="monthly-figure"]');
    expect(unit.className).toContain('whitespace-nowrap');
    expect(text()).toContain('/ month');
  });

  it('should name the pattern review the same way everywhere (PF-966)', () => {
    render({ patternCount: 2 });

    expect(button('Review patterns')).toBeTruthy();
  });
});
