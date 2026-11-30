import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NetWorthMoved } from '../../models/reports.model';
import { NetWorthMovedComponent } from './net-worth-moved.component';

describe('NetWorthMovedComponent (PF-887)', () => {
  let fixture: ComponentFixture<NetWorthMovedComponent>;

  function render(moved: NetWorthMoved, compareLabel: string | null = 'a year ago'): void {
    fixture.componentRef.setInput('moved', moved);
    fixture.componentRef.setInput('compareLabel', compareLabel);
    fixture.detectChanges();
  }
  const rows = (): string[] =>
    Array.from<HTMLElement>(
      fixture.nativeElement.querySelectorAll('[data-testid="moved-row"]'),
    ).map((r) => (r.textContent ?? '').replace(/\s+/g, ' ').trim());

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [NetWorthMovedComponent] });
    fixture = TestBed.createComponent(NetWorthMovedComponent);
  });

  it('should show saved, the remainder and the total in the verbatim wording', () => {
    render({ change: 14120, saved: 9860, other: 4260 });

    expect(rows()).toEqual([
      'Saved: income minus spending +$9,860',
      'Everything else (market moves, interest, corrections) +$4,260',
      'Total change +$14,120',
    ]);
    expect(fixture.nativeElement.textContent).toContain('What moved it (vs a year ago)');
  });

  it('should show a negative remainder with a minus sign and the word down', () => {
    render({ change: 100, saved: 420, other: -320 });

    const remainder = rows()[1];
    expect(remainder).toContain('-$320');
    expect(remainder).toContain('down');
  });

  it('should name the range when not comparing', () => {
    render({ change: 0, saved: 0, other: 0 }, null);

    expect(fixture.nativeElement.textContent).toContain('What moved it (over the range)');
  });

  it('should say the two parts add up to the total', () => {
    render({ change: 14120, saved: 9860, other: 4260 });

    expect(fixture.nativeElement.textContent).toContain(
      'Everything else is the total change minus what you saved.',
    );
  });
});
