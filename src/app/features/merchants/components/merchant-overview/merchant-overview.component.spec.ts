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
    // act
    render(312, 47);

    // assert & verify
    expect(text()).not.toContain('312 merchants');
    expect(text()).toContain("47 transaction descriptions aren't linked to a merchant.");
    expect(button('Link descriptions')).toBeDefined();
  });

  it('should say every description is linked at zero and hide Link descriptions', () => {
    // act
    render(5, 0);

    // assert & verify
    expect(text()).toContain('Every transaction description is linked.');
    expect(button('Link descriptions')).toBeUndefined();
  });

  it('should show the create-then-link sentence only with no merchants and some transactions', () => {
    // act
    render(0, 12, true);

    // assert & verify
    expect(text()).toContain(
      'Create a merchant, then link the transaction descriptions that belong to it.',
    );

    // act
    render(0, 0, false);

    // assert & verify
    expect(text()).not.toContain('Create a merchant, then link');
  });

  it('should hide Link descriptions with no merchants', () => {
    // act
    render(0, 12, true);

    // assert & verify
    expect(button('Link descriptions')).toBeUndefined();
  });

  it('should show a skeleton while the unlinked figure loads', () => {
    // act
    render(5, null);

    // assert & verify
    expect(fixture.nativeElement.querySelector('[data-testid="unlinked-skeleton"]')).not.toBeNull();
    expect(text()).not.toContain('transaction description');
    // the way in doesn't wait on the totals (PF-964)
    expect(button('Link descriptions')).toBeDefined();
  });

  it('should emit linkDescriptions and leave Add merchant to the toolbar', () => {
    // arrange
    const events: string[] = [];
    component.linkDescriptions.subscribe(() => events.push('link'));
    render(5, 3);

    // act
    button('Link descriptions')?.click();

    // assert & verify
    expect(events).toEqual(['link']);
    expect(button('Add merchant')).toBeUndefined();
  });

  // PF-883: a failed totals load must not leave the skeleton pulsing for ever
  it('should show a retry, not a skeleton, when the description totals failed to load', () => {
    // arrange
    fixture.componentRef.setInput('statsFailed', true);

    // act
    render(5, null);

    // assert & verify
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
    // "Try again" is about to go: focus moves to the card, which stays whatever loads (PF-987)
    expect(document.activeElement?.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement?.contains(button('Link descriptions')!)).toBe(true);
  });

  it('should hide "Link descriptions" once every description is linked', () => {
    // act
    render(5, 0);

    // assert & verify
    expect(button('Link descriptions')).toBeUndefined();
    expect(
      fixture.nativeElement.querySelector('[data-testid="overview-status"]').textContent.trim(),
    ).toBe('');
  });

  it('should keep the skeleton while the totals are still loading', () => {
    // act
    render(5, null);

    // assert & verify
    expect(fixture.nativeElement.querySelector('[data-testid="unlinked-skeleton"]')).toBeTruthy();
    expect(button('Try again')).toBeUndefined();
  });
});
