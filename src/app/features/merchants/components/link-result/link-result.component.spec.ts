import { ComponentFixture, TestBed } from '@angular/core/testing';
import { LastLink, UndoOutcome } from '../../utils/link-helpers';
import { LinkResultComponent } from './link-result.component';

const link: LastLink = { merchantName: 'Kroger', linked: 11, filled: 205, results: [] };

describe('LinkResultComponent', () => {
  let fixture: ComponentFixture<LinkResultComponent>;
  let events: string[];

  const el = (selector: string): HTMLElement | null =>
    fixture.nativeElement.querySelector(selector);
  const render = (
    undoing = false,
    undone: UndoOutcome | null = null,
    shown: LastLink | null = link,
  ): void => {
    fixture.componentRef.setInput('link', shown);
    fixture.componentRef.setInput('undoing', undoing);
    fixture.componentRef.setInput('undone', undone);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [LinkResultComponent] }).compileComponents();
    fixture = TestBed.createComponent(LinkResultComponent);
    events = [];
    fixture.componentInstance.undo.subscribe(() => events.push('undo'));
    fixture.componentInstance.dismiss.subscribe(() => events.push('dismiss'));
  });

  it('should announce what was linked and offer Undo', () => {
    render();
    (el('[data-testid="link-result-undo"]') as HTMLButtonElement).click();
    (el('[data-testid="link-result-dismiss"]') as HTMLButtonElement).click();

    expect(el('[role="status"]')?.textContent?.trim()).toBe(
      'Linked 11 to Kroger · 205 transactions filled',
    );
    expect(el('[data-testid="link-result-dismiss"]')?.getAttribute('aria-label')).toBe('Dismiss');
    expect(events).toEqual(['undo', 'dismiss']);
  });

  it('should move focus to Dismiss once Undo has run, since the Undo button goes away', () => {
    render();
    const undo = el('[data-testid="link-result-undo"]') as HTMLButtonElement;
    undo.focus();
    undo.click();

    render(false, { restored: 11, skipped: 0, linksRestored: 0, failed: false, remaining: [] });

    expect(el('[data-testid="link-result-undo"]')).toBeNull();
    expect(document.activeElement).toBe(el('[data-testid="link-result-dismiss"]'));
  });

  it('should say a failed undo through the same region', () => {
    render(false, { restored: 0, skipped: 0, linksRestored: 0, failed: true, remaining: [] });

    expect(el('[role="status"]')?.textContent?.trim()).toBe(
      "Couldn't undo the whole link. Some of it may still be in place.",
    );
  });

  it('should keep a Retry undo button with focus after a partly failed undo', () => {
    render();
    const undo = el('[data-testid="link-result-undo"]') as HTMLButtonElement;
    undo.focus();
    undo.click();

    render(false, { restored: 8, skipped: 0, linksRestored: 0, failed: true, remaining: [] });

    const retry = el('[data-testid="link-result-undo"]') as HTMLButtonElement;
    expect(retry.textContent?.trim()).toBe('Retry undo');
    expect(document.activeElement).toBe(retry);
  });

  it('should keep an empty live region and no line when there is no link', () => {
    render(false, null, null);

    expect(el('[role="status"]')?.textContent?.trim()).toBe('');
    expect(el('[data-testid="link-result"]')).toBeNull();
  });

  it('should disable Undo while it runs', () => {
    render(true);

    const undo = el('[data-testid="link-result-undo"]') as HTMLButtonElement;
    expect(undo.disabled).toBe(true);
    expect(undo.textContent?.trim()).toBe('Undoing…');
  });

  it('should report the undo and stop offering it', () => {
    render(false, { restored: 216, skipped: 2, linksRestored: 0, failed: false, remaining: [] });

    expect(el('[role="status"]')?.textContent?.trim()).toBe(
      'Link undone · 2 changed since and were kept',
    );
    expect(el('[data-testid="link-result-undo"]')).toBeNull();
  });
});
