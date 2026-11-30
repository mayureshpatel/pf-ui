import { vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MerchantOverviewComponent } from './merchant-overview.component';
import { timesRead } from '../../../../testing/read-aloud';

describe('MerchantOverviewComponent', () => {
  let fixture: ComponentFixture<MerchantOverviewComponent>;
  let component: MerchantOverviewComponent;

  function render(
    merchantCount: number,
    unlinkedCount: number | null,
    hasTransactions = true,
  ): void {
    fixture.componentRef.setInput('merchantCount', merchantCount);
    fixture.componentRef.setInput('unlinkedCount', unlinkedCount);
    fixture.componentRef.setInput('hasTransactions', hasTransactions);
    fixture.detectChanges();
  }
  const text = (): string => (fixture.nativeElement.textContent ?? '').replace(/\s+/g, ' ').trim();
  const button = (name: string): HTMLButtonElement | undefined =>
    (Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[]).find(
      (b) => (b.textContent ?? '').trim() === name,
    );

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [MerchantOverviewComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(MerchantOverviewComponent);
    component = fixture.componentInstance;
  });

  it('should lead with the unlinked figure and leave the merchant count to the list', () => {
    render(312, 47);

    expect(text()).not.toContain('312 merchants');
    expect(text()).toContain("47 transaction descriptions aren't linked to a merchant.");
    expect(button('Link descriptions')).toBeDefined();
  });

  it('should say every description is linked at zero and hide Link descriptions', () => {
    render(5, 0);

    expect(text()).toContain('Every transaction description is linked.');
    expect(button('Link descriptions')).toBeUndefined();
  });

  it('should show the create-then-link sentence only with no merchants and some transactions', () => {
    render(0, 12, true);

    expect(text()).toContain(
      'Create a merchant, then link the transaction descriptions that belong to it.',
    );

    render(0, 0, false);

    expect(text()).not.toContain('Create a merchant, then link');
  });

  it('should hide Link descriptions with no merchants', () => {
    render(0, 12, true);

    expect(button('Link descriptions')).toBeUndefined();
  });

  it('should show a skeleton while the unlinked figure loads', () => {
    render(5, null);

    expect(fixture.nativeElement.querySelector('[data-testid="unlinked-skeleton"]')).not.toBeNull();
    expect(text()).not.toContain('transaction description');
    expect(button('Link descriptions')).toBeDefined();
  });

  it('should emit linkDescriptions and leave Add merchant to the toolbar', () => {
    const events: string[] = [];
    component.linkDescriptions.subscribe(() => events.push('link'));
    render(5, 3);

    button('Link descriptions')?.click();

    expect(events).toEqual(['link']);
    expect(button('Add merchant')).toBeUndefined();
  });

  it('should show a retry, not a skeleton, when the description totals failed to load', () => {
    fixture.componentRef.setInput('statsFailed', true);

    render(5, null);

    expect(fixture.nativeElement.querySelector('[data-testid="unlinked-skeleton"]')).toBeNull();
    expect(text()).toContain("Couldn't load the description totals.");
    expect(timesRead(fixture.nativeElement, "Couldn't load the description totals.")).toBe(1);
    expect(
      fixture.nativeElement.querySelector('[data-testid="overview-status"]').textContent.trim(),
    ).toBe("Couldn't load the description totals.");
    expect(button('Link descriptions')).toBeDefined();
    const retried = vi.fn();
    component.retryStats.subscribe(retried);
    button('Try again')?.click();
    expect(retried).toHaveBeenCalledTimes(1);
    expect(document.activeElement?.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement?.contains(button('Link descriptions')!)).toBe(true);
  });

  it('should hide "Link descriptions" once every description is linked', () => {
    render(5, 0);

    expect(button('Link descriptions')).toBeUndefined();
    expect(
      fixture.nativeElement.querySelector('[data-testid="overview-status"]').textContent.trim(),
    ).toBe('');
  });

  it('should keep the skeleton while the totals are still loading', () => {
    render(5, null);

    expect(fixture.nativeElement.querySelector('[data-testid="unlinked-skeleton"]')).toBeTruthy();
    expect(button('Try again')).toBeUndefined();
  });
});
