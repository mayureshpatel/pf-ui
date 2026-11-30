import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { By } from '@angular/platform-browser';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ExploreState } from '../../models/reports.model';
import { defaultState } from '../../utils/explore-state';
import { ExplorerControlsComponent } from './explorer-controls.component';

describe('ExplorerControlsComponent', () => {
  let fixture: ComponentFixture<ExplorerControlsComponent>;
  let emitted: Partial<ExploreState>[];

  function render(over: Partial<ExploreState> = {}): void {
    fixture.componentRef.setInput('state', { ...defaultState(new Date(2026, 9, 25)), ...over });
    fixture.detectChanges();
  }

  const button = (label: string): HTMLButtonElement =>
    (Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[]).find(
      (b) => b.textContent?.trim() === label,
    ) as HTMLButtonElement;

  const select = (id: string, value: unknown): void => {
    fixture.debugElement.query(By.css(`#${id}`)).triggerEventHandler('onChange', { value });
    fixture.detectChanges();
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 9, 25));
    TestBed.configureTestingModule({ imports: [ExplorerControlsComponent, NoopAnimationsModule] });
    fixture = TestBed.createComponent(ExplorerControlsComponent);
    emitted = [];
    fixture.componentInstance.stateChange.subscribe((c: Partial<ExploreState>) => emitted.push(c));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should pressed-mark the active measure', () => {
    render({ measure: 'INCOME' });

    expect(button('Income').getAttribute('aria-pressed')).toBe('true');
    expect(button('Spending').getAttribute('aria-pressed')).toBe('false');
    expect(button('Net').getAttribute('aria-pressed')).toBe('false');
  });

  it('should emit the measure that was pressed', () => {
    render();

    button('Income').click();

    expect(emitted).toEqual([{ measure: 'INCOME' }]);
  });

  it('should disable groupings a measure does not allow, with the reason', () => {
    render({ measure: 'NET', groupBy: 'MONTH' });

    const options = fixture.componentInstance['groupByOptions']();
    const category = options.find((o) => o.value === 'CATEGORY');
    const month = options.find((o) => o.value === 'MONTH');
    expect(category?.disabled).toBe(true);
    expect(category?.reason).toBe(
      'Net is income minus spending, so it only makes sense over time.',
    );
    expect(month?.disabled).toBe(false);
    expect(fixture.nativeElement.querySelector('#explore-group-by-hint').textContent).toContain(
      'only makes sense over time',
    );
  });

  it('should only offer Subcategory once a category is chosen', () => {
    render();
    const before = fixture.componentInstance['groupByOptions']().map((o) => o.value);
    render({ filters: { accountIds: [], categoryId: 5, categoryName: 'Food' } });
    const after = fixture.componentInstance['groupByOptions']().map((o) => o.value);

    expect(before).not.toContain('SUBCATEGORY');
    expect(after).toContain('SUBCATEGORY');
  });

  it('should switch to Month and note it when the measure rules out the grouping', () => {
    render({ groupBy: 'CATEGORY' });

    button('Net').click();
    fixture.detectChanges();

    expect(emitted).toEqual([{ measure: 'NET', groupBy: 'MONTH' }]);
    expect(fixture.nativeElement.querySelector('[role="status"]').textContent).toContain(
      'Net only makes sense over time, so the grouping switched to Month.',
    );
  });

  it('should keep the grouping when the measure allows it and clear an old note', () => {
    render({ groupBy: 'CATEGORY' });
    button('Net').click();
    fixture.detectChanges();

    render({ measure: 'NET', groupBy: 'MONTH' });
    button('Income').click();
    fixture.detectChanges();

    expect(emitted[1]).toEqual({ measure: 'INCOME' });
    expect(fixture.nativeElement.querySelector('[role="status"]')).toBeNull();
  });

  it('should show the side toggle only for Count and Average', () => {
    render({ measure: 'SPENDING' });
    const hidden = fixture.nativeElement.querySelector('[aria-label="Count and average look at"]');
    render({ measure: 'COUNT' });
    const shown = fixture.nativeElement.querySelector('[aria-label="Count and average look at"]');
    (shown.querySelector('button:last-child') as HTMLButtonElement).click();

    expect(hidden).toBeNull();
    expect(shown).not.toBeNull();
    expect(emitted).toContainEqual({ side: 'INCOME' });
  });

  it('should emit range, compare and group changes', () => {
    render();

    select('explore-range', 'this-month');
    select('explore-compare', 'PREVIOUS_PERIOD');
    select('explore-group-by', 'MERCHANT');

    expect(emitted[0]).toEqual({
      startDate: '2026-10-01',
      endDate: '2026-10-31',
      rangeLabel: 'This month',
    });
    expect(emitted[1]).toEqual({ compare: 'PREVIOUS_PERIOD' });
    expect(emitted[2]).toEqual({ groupBy: 'MERCHANT', leaf: false });
  });

  it('should apply a start view', () => {
    render();

    button('Biggest movers').click();

    expect(emitted).toHaveLength(1);
    expect(emitted[0].compare).toBe('SAME_DAYS_LAST_YEAR');
    expect(emitted[0].sort).toBe('change');
    expect(emitted[0].groupBy).toBe('CATEGORY');
    expect(emitted[0].drill).toEqual([]);
  });

  it('should show custom date inputs for a custom range and emit valid dates', () => {
    render();
    expect(fixture.nativeElement.querySelector('#explore-start')).toBeNull();

    select('explore-range', 'custom');
    const start: HTMLInputElement = fixture.nativeElement.querySelector('#explore-start');
    const end: HTMLInputElement = fixture.nativeElement.querySelector('#explore-end');
    start.value = '2026-03-05';
    start.dispatchEvent(new Event('change'));
    end.value = '2026-03-02';
    end.dispatchEvent(new Event('change'));
    end.value = '2026-03-20';
    end.dispatchEvent(new Event('change'));

    expect(start).not.toBeNull();
    expect(emitted).toEqual([
      { startDate: '2026-03-05', endDate: '2026-12-31', rangeLabel: 'Custom' },
      { startDate: '2026-03-05', endDate: '2026-03-20', rangeLabel: 'Custom' },
    ]);
  });

  it('should say why the dates are refused when the end is before the start', () => {
    render();
    select('explore-range', 'custom');
    const start: HTMLInputElement = fixture.nativeElement.querySelector('#explore-start');
    const end: HTMLInputElement = fixture.nativeElement.querySelector('#explore-end');

    start.value = '2026-03-05';
    start.dispatchEvent(new Event('change'));
    end.value = '2026-03-02';
    end.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    const error: HTMLElement = fixture.nativeElement.querySelector('[data-testid="date-error"]');
    expect(error.textContent).toContain('The end date must be on or after the start date.');
    expect(error.getAttribute('role')).toBe('alert');
    expect(end.getAttribute('aria-invalid')).toBe('true');
    expect(end.getAttribute('aria-describedby')).toBe('explore-date-error');
  });

  it('should label the custom date inputs', () => {
    render();

    select('explore-range', 'custom');

    expect(fixture.nativeElement.querySelector('#explore-start').getAttribute('aria-label')).toBe(
      'Start date',
    );
    expect(fixture.nativeElement.querySelector('#explore-end').getAttribute('aria-label')).toBe(
      'End date',
    );
  });
});
