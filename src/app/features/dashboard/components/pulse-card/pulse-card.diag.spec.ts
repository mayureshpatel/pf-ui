// TEMPORARY PF-1004 diagnostic -- delete before commit
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { PulseCardComponent } from './pulse-card.component';

describe('PF-1004 diag', () => {
  it('logs figure metrics', async () => {
    await TestBed.configureTestingModule({
      imports: [PulseCardComponent],
      providers: [provideRouter([])],
    }).compileComponents();
    const rows: string[] = [`UA ${navigator.userAgent}`];
    for (const family of ['(inherited)', 'DejaVu Sans', 'Liberation Sans', 'Noto Sans', 'Ubuntu', 'FreeSans', 'Arial', 'monospace']) {
      for (const [width, value] of [
        [143, 61575.69],
        [174, 61575.69],
        [174, 1234567.89],
        [174, 53873.14],
        [230, 1234567.89],
      ]) {
        const fixture = TestBed.createComponent(PulseCardComponent);
        fixture.componentRef.setInput('title', 'Total Income');
        fixture.componentRef.setInput('value', value);
        fixture.componentRef.setInput('previousValue', value);
        fixture.detectChanges();
        fixture.nativeElement.style.display = 'block';
        fixture.nativeElement.style.width = `${width}px`;
        const amount: HTMLElement = fixture.nativeElement.querySelector(
          '[data-testid="pulse-amount"]',
        );
        if (family !== '(inherited)') amount.style.fontFamily = `"${family}", monospace`;
        const range = document.createRange();
        range.selectNodeContents(amount);
        const text = range.getBoundingClientRect().width;
        const box = amount.getBoundingClientRect().width;
        const cs = getComputedStyle(amount);
        rows.push(
          `${family} | ${width} ${value} | text=${text.toFixed(1)} box=${box.toFixed(1)} past=${Math.round(range.getBoundingClientRect().right - amount.getBoundingClientRect().right)} | ${cs.fontSize} ${cs.fontWeight} ls=${cs.letterSpacing} ff=${family === '(inherited)' ? cs.fontFamily : ''}`,
        );
        fixture.destroy();
      }
    }
    expect('PF1004DIAG\n' + rows.join('\n')).toBe('');
  });
});
