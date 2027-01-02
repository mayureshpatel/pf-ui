import { ComponentFixture, TestBed } from '@angular/core/testing';
import { matchCountText, RuleRowComponent, RuleRowData } from './rule-row.component';

describe('RuleRowComponent', () => {
  let fixture: ComponentFixture<RuleRowComponent>;

  const rule = (over: Partial<RuleRowData> = {}): RuleRowData => ({
    keywords: ['netflix', 'hulu'],
    matchType: 'OR',
    minAmount: null,
    maxAmount: null,
    priority: 0,
    ...over,
  });

  function render(data: RuleRowData, selected = false): HTMLElement {
    fixture.componentRef.setInput('rule', data);
    fixture.componentRef.setInput('selected', selected);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [RuleRowComponent] });
    fixture = TestBed.createComponent(RuleRowComponent);
    fixture.componentRef.setInput('targetLabel', 'Category');
  });

  it('should join the keywords with or, or and for an all-keywords rule', () => {
    expect(render(rule()).textContent).toContain('or');
    expect(render(rule({ matchType: 'AND' })).textContent).toContain('and');
  });

  it('should name the keywords and the target for a screen reader', () => {
    const text: string = render(rule()).textContent ?? '';
    expect(text).toContain('Keywords:');
    expect(text).toContain('Category:');
  });

  it('should hide the priority while it is the default', () => {
    expect(render(rule()).textContent).not.toContain('Priority');
  });

  it('should show a priority other than zero', () => {
    expect(render(rule({ priority: 5 })).textContent).toContain('Priority 5');
  });

  it('should show the amount limits', () => {
    expect(render(rule({ minAmount: 10 })).textContent).toContain('or more');
  });

  it('should mark the selected row as current', () => {
    const el: HTMLElement = render(rule(), true);
    expect(el.querySelector('button')!.getAttribute('aria-current')).toBe('true');
    expect(render(rule(), false).querySelector('button')!.hasAttribute('aria-current')).toBe(false);
  });

  it('should show how many descriptions and transactions the rule matches', () => {
    const el: HTMLElement = render(
      rule({ matchedDescriptionCount: 3, matchedTransactionCount: 41 }),
    );

    expect(el.querySelector('[data-testid=rule-match-count]')?.textContent?.trim()).toBe(
      'Matches 3 descriptions · 41 transactions',
    );
  });

  it('should say a rule matches nothing yet, and say nothing without counts', () => {
    expect(matchCountText(rule({ matchedDescriptionCount: 0, matchedTransactionCount: 0 }))).toBe(
      'Matches nothing yet',
    );
    expect(matchCountText(rule({ matchedDescriptionCount: 1, matchedTransactionCount: 1 }))).toBe(
      'Matches 1 description · 1 transaction',
    );
    expect(render(rule()).querySelector('[data-testid=rule-match-count]')).toBeNull();
  });

  it('should leave the target out when the row sits under its own merchant', () => {
    fixture.componentRef.setInput('showTarget', false);

    const text: string = render(rule({ minAmount: 10 })).textContent ?? '';

    expect(text).not.toContain('Category:');
    expect(text).toContain('Amount:');
  });

  it('should say Selected in text for the open rule, not only through aria-current', () => {
    expect(render(rule(), true).textContent).toContain('Selected');
    expect(render(rule(), false).textContent).not.toContain('Selected');
  });

  it('should emit activate when the row is pressed', () => {
    let activated = 0;
    fixture.componentInstance.activate.subscribe(() => activated++);
    render(rule());

    fixture.nativeElement.querySelector('[data-rule-row]').click();

    expect(activated).toBe(1);
  });
});
