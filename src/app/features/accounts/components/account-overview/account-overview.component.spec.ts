import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AccountOverviewComponent } from './account-overview.component';

describe('AccountOverviewComponent', () => {
  let fixture: ComponentFixture<AccountOverviewComponent>;
  let component: AccountOverviewComponent;

  function render(assets: number, liabilities: number): void {
    fixture.componentRef.setInput('totals', {
      assets,
      liabilities,
      netWorth: assets - liabilities,
    });
    fixture.detectChanges();
  }
  const q = <T extends HTMLElement>(s: string): T => fixture.nativeElement.querySelector(s) as T;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AccountOverviewComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(AccountOverviewComponent);
    component = fixture.componentInstance;
  });

  it('should show net worth, assets and liabilities in plain words', () => {
    render(23020.15, 1853.03);

    expect(q('[data-testid="net-worth"]').textContent).toContain('$21,167.12');
    expect(q('[data-testid="assets-total"]').textContent).toContain('Assets');
    expect(q('[data-testid="assets-total"]').textContent).toContain('$23,020.15');
    expect(q('[data-testid="liabilities-total"]').textContent).toContain('$1,853.03');
  });

  it("should size the bar by each side's share", () => {
    render(75, 25);

    expect(component.assetsShare()).toBe(75);
    expect(component.liabilitiesShare()).toBe(25);
  });

  it('should show a full emerald bar with no liabilities and an empty bar with nothing', () => {
    render(100, 0);
    expect(component.assetsShare()).toBe(100);
    expect(component.liabilitiesShare()).toBe(0);

    render(0, 0);
    expect(component.assetsShare()).toBe(0);
    expect(component.liabilitiesShare()).toBe(0);
  });

  it('should show a minus sign when net worth is negative', () => {
    render(100, 500);

    expect(q('[data-testid="net-worth"]').textContent?.trim()).toContain('-$400.00');
  });

  it('should describe the bar for assistive technology in words', () => {
    render(23020.15, 1853.03);

    const bar = q('[role="img"]');
    expect(bar.getAttribute('aria-label')).toContain('Assets');
    expect(bar.getAttribute('aria-label')).toContain('$23,020.15');
    expect(bar.getAttribute('aria-label')).toContain('$1,853.03');
  });

  it('should clamp the bar when assets are negative so it never overflows', () => {
    render(-100, 200);

    expect(component.assetsShare()).toBe(0);
    expect(component.liabilitiesShare()).toBe(100);
  });

  it('should show an empty bar when assets are negative and there are no liabilities', () => {
    render(-50, 0);

    expect(component.assetsShare()).toBe(0);
    expect(component.liabilitiesShare()).toBe(0);
  });

  it('should format the bar description with the same currency formatting as the figures', () => {
    render(1234.5, 99);

    expect(q('[role="img"]').getAttribute('aria-label')).toBe(
      'Assets $1,234.50, liabilities $99.00',
    );
  });

  it('should not render its own landmark or card border (the panel is the container)', () => {
    render(100, 50);

    expect(fixture.nativeElement.querySelector('section')).toBeNull();
  });
});
