import { describe, it, expect, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { PageErrorStateComponent } from './page-error-state.component';

describe('PageErrorStateComponent', () => {
  let fixture: ComponentFixture<PageErrorStateComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PageErrorStateComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(PageErrorStateComponent);
  });

  it('should show a default message when none is provided', () => {
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain(
      'Something went wrong while loading this page.',
    );
  });

  it('should show a custom message when provided', () => {
    fixture.componentRef.setInput('message', 'Failed to load accounts.');

    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Failed to load accounts.');
  });

  it('should use its own heading unless one is given', () => {
    fixture.detectChanges();
    const heading = (): string => fixture.nativeElement.querySelector('h2').textContent.trim();
    expect(heading()).toBe("Couldn't load this page");

    fixture.componentRef.setInput('heading', "Can't reach the server");
    fixture.detectChanges();

    expect(heading()).toBe("Can't reach the server");
  });

  it('should keep the Retrying state while the parent is still busy', () => {
    fixture.componentRef.setInput('busy', true);
    fixture.detectChanges();

    const button: HTMLButtonElement = fixture.nativeElement.querySelector('p-button button');
    expect(button.textContent).toContain('Retrying');
    expect(button.disabled).toBe(true);
  });

  it('should emit retry when the Retry button is clicked', () => {
    fixture.detectChanges();
    const retrySpy = vi.fn();
    fixture.componentInstance.retry.subscribe(retrySpy);

    fixture.debugElement.query(By.css('p-button button')).nativeElement.click();

    expect(retrySpy).toHaveBeenCalledOnce();
  });

  it('should announce itself as an alert, reassure that data is unchanged, and stay static', () => {
    fixture.detectChanges();

    const root: HTMLElement = fixture.nativeElement.querySelector('[role="alert"]');
    expect(root).not.toBeNull();
    expect(root.textContent).toContain('Your data is unchanged');
    expect(root.textContent).not.toMatch(/data service|running/i);
    expect(fixture.nativeElement.innerHTML).not.toContain('animate-pulse');
    expect(
      fixture.nativeElement.querySelector('.pi-exclamation-triangle').getAttribute('aria-hidden'),
    ).toBe('true');
  });

  it('should show a Retrying state after Retry is pressed, then settle', async () => {
    vi.useFakeTimers();
    fixture.detectChanges();

    fixture.debugElement.query(By.css('p-button button')).nativeElement.click();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Retrying');

    vi.advanceTimersByTime(900);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).not.toContain('Retrying');
    vi.useRealTimers();
  });
});
