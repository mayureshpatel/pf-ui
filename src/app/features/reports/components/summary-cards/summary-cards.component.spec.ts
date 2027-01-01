import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Compare, ExploreResult, ExploreRow, Measure } from '../../models/reports.model';
import { SummaryCardsComponent } from './summary-cards.component';

const result = (over: Partial<ExploreResult> = {}): ExploreResult => ({
  rows: [],
  total: 1187,
  comparisonTotal: 1000,
  totalCount: 4,
  excludedCount: 0,
  comparisonStart: '2025-01-01',
  comparisonEnd: '2025-10-25',
  comparisonLabel: 'same days last year (Jan 1 to Oct 25, 2025)',
  inProgress: true,
  ...over,
});
const food: ExploreRow = { key: '5', label: 'Food', value: 400, comparisonValue: 300, count: 12 };

describe('SummaryCardsComponent', () => {
  let fixture: ComponentFixture<SummaryCardsComponent>;

  function render(
    res: ExploreResult,
    measure: Measure = 'SPENDING',
    compare: Compare = 'SAME_DAYS_LAST_YEAR',
    biggest: ExploreRow | null = food,
  ): string {
    fixture.componentRef.setInput('result', res);
    fixture.componentRef.setInput('measure', measure);
    fixture.componentRef.setInput('compare', compare);
    fixture.componentRef.setInput('biggest', biggest);
    fixture.detectChanges();
    return fixture.nativeElement.textContent.replace(/\s+/g, ' ');
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [SummaryCardsComponent] });
    fixture = TestBed.createComponent(SummaryCardsComponent);
  });

  it('should break net spending into spent and refunded', () => {
    const text = render(result({ total: 150, refunded: 50 }));

    expect(text).toContain('$200.00 spent, $50.00 refunded');
  });

  it('should keep the average at the average purchase when there are refunds', () => {
    const text = render(result({ total: 150, refunded: 50, totalCount: 3, refundCount: 1 }));

    expect(text).toContain('Average $100.00');
  });

  it('should show no breakdown without refunds', () => {
    expect(render(result({ total: 150, refunded: 0 }))).not.toContain('refunded');
  });

  it('should share the biggest group out of positive spending only', () => {
    const rent: ExploreRow = { ...food, value: 130, comparisonValue: null };
    const back: ExploreRow = { ...food, key: '6', value: -30, comparisonValue: null };

    const text = render(result({ total: 100, rows: [rent, back] }), 'SPENDING', 'NONE', rent);

    expect(text).toContain('100% of spending');
  });

  it('should show the comparison text with an arrow and words', () => {
    const text = render(result());

    expect(text).toContain('$1,187.00');
    expect(text).toContain('▲ up 18.7% vs same days last year (Jan 1 to Oct 25, 2025)');
  });

  it('should show Biggest increase with its amount when comparing', () => {
    const text = render(result());

    expect(text).toContain('Biggest increase');
    expect(text).toContain('Food');
    expect(text).toContain('+$100.00');
    expect(text).toContain('▲ up 33.3%');
  });

  it('should show Biggest group with its share when compare is off', () => {
    const text = render(
      result({ comparisonTotal: null, comparisonLabel: null }),
      'SPENDING',
      'NONE',
    );

    expect(text).toContain('Biggest group');
    expect(text).toContain('Food');
    expect(text).toContain('34% of spending');
    expect(text).not.toContain(' vs ');
  });

  it('should show the transaction count and the average', () => {
    const text = render(result({ total: 1000, comparisonTotal: null }), 'SPENDING', 'NONE');

    expect(text).toContain('Transactions4Average $250.00');
  });

  it.each([
    [1, '1'],
    [50, '50'],
    [99999, '99,999'],
  ])('should show %i transactions as %s on one line on a phone (PF-1106)', (count, shown) => {
    const host: HTMLElement = fixture.nativeElement;
    host.style.cssText = 'display: block; width: 343px';
    document.body.appendChild(host);
    try {
      render(result({ totalCount: count }));

      const card = Array.from(host.querySelectorAll('section')).at(-1) as HTMLElement;
      const figure = card.querySelector('.stat-figure') as HTMLElement;
      const text = document.createRange();
      text.selectNodeContents(figure);

      expect(card.querySelector('h3')?.textContent).toBe('Transactions');
      expect(figure.textContent).toBe(shown);
      expect(text.getClientRects()).toHaveLength(1);
      expect(card.getBoundingClientRect().width).toBeLessThan(172);
      expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth);
    } finally {
      host.remove();
    }
  });

  it('should show no average for a rate and say there is no savings rate without income', () => {
    const text = render(
      result({ total: null, comparisonTotal: null }),
      'SAVINGS_RATE',
      'NONE',
      null,
    );

    expect(text).not.toContain('Average');
    expect(text).toContain('No income in this period, so there is no savings rate.');
  });

  it('should show a dash when there is no biggest row', () => {
    const text = render(result(), 'SPENDING', 'NONE', null);

    expect(text).toContain('Biggest group');
    expect(text).toContain('—');
  });

  it('should leave out Biggest group at the transactions level', () => {
    fixture.componentRef.setInput('leaf', true);

    const text = render(result());

    expect(text).not.toContain('Biggest');
  });

  it('should leave out Biggest group for a savings rate', () => {
    const text = render(result(), 'SAVINGS_RATE');

    expect(text).not.toContain('Biggest');
  });

  it('should mark the cards busy while a new view loads', () => {
    fixture.componentRef.setInput('loading', true);

    render(result());

    const grid: HTMLElement = fixture.nativeElement.querySelector('[aria-busy="true"]');
    expect(grid).not.toBeNull();
    expect(grid.classList).not.toContain('opacity-60');
  });

  it('should not leave an empty column when Biggest is hidden', () => {
    render(result(), 'SAVINGS_RATE');
    document.body.appendChild(fixture.nativeElement);

    const grid: HTMLElement = fixture.nativeElement.firstElementChild;
    const columns: number = getComputedStyle(grid).gridTemplateColumns.split(' ').length;

    expect(fixture.nativeElement.querySelectorAll('section')).toHaveLength(2);
    expect(columns).toBeLessThanOrEqual(2);
    fixture.nativeElement.remove();
  });

  it('should say it is updating instead of fading the cards while loading', () => {
    fixture.componentRef.setInput('loading', true);
    render(result());
    document.body.appendChild(fixture.nativeElement);

    const grid: HTMLElement = fixture.nativeElement.firstElementChild;
    expect(getComputedStyle(grid).opacity).toBe('1');
    expect(fixture.nativeElement.querySelector('[role="status"]').textContent).toContain(
      'Updating',
    );
    fixture.nativeElement.remove();
  });
});
