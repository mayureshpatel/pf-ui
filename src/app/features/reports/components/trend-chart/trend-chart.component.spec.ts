import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ExploreTrend, Measure, TrendBucket } from '../../models/reports.model';
import { TrendChartComponent } from './trend-chart.component';

const bucket = (start: string, value: number | null, partial = false): TrendBucket => ({
  start,
  value,
  partial,
});
const MONTHS: ExploreTrend = {
  current: [bucket('2026-01-01', 100), bucket('2026-02-01', 50), bucket('2026-03-01', 75, true)],
  comparison: [bucket('2025-01-01', 80), bucket('2025-02-01', 60), bucket('2025-03-01', 90)],
};

describe('TrendChartComponent', () => {
  let fixture: ComponentFixture<TrendChartComponent>;

  function render(
    trend: ExploreTrend | null,
    measure: Measure = 'SPENDING',
    loading = false,
    trimEmpty = false,
  ): void {
    fixture.componentRef.setInput('trend', trend);
    fixture.componentRef.setInput('trimEmpty', trimEmpty);
    fixture.componentRef.setInput('measure', measure);
    fixture.componentRef.setInput('loading', loading);
    fixture.detectChanges();
  }

  const bars = (): HTMLButtonElement[] =>
    Array.from(fixture.nativeElement.querySelectorAll('button[data-bar]'));

  const fills = (): HTMLElement[] =>
    Array.from(fixture.nativeElement.querySelectorAll('[data-fill]'));

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [TrendChartComponent] });
    fixture = TestBed.createComponent(TrendChartComponent);
  });

  it('should render a button per bucket, labelled with its period and value', () => {
    render(MONTHS);

    expect(bars()).toHaveLength(3);
    expect(bars()[0].getAttribute('aria-label')).toBe('Jan 2026: $100.00');
    expect(fills()[0].style.height).toBe('100%');
    expect(fills()[1].style.height).toBe('50%');
  });

  it('should label buckets by the granularity the server sent, even for a single bucket', () => {
    const one = (start: string, granularity: 'day' | 'week' | 'month'): ExploreTrend => ({
      current: [bucket(start, 10)],
      comparison: [],
      granularity,
    });

    render(one('2026-11-01', 'day'));
    expect(bars()[0].getAttribute('aria-label')).toBe('Nov 1: $10.00');
    render(one('2026-11-02', 'week'));
    expect(bars()[0].getAttribute('aria-label')).toBe('Week of Nov 2: $10.00');
    render(one('2026-11-01', 'month'));
    expect(bars()[0].getAttribute('aria-label')).toBe('Nov 2026: $10.00');
  });

  it('should trust the server over the spacing of the buckets', () => {
    render({
      current: [bucket('2026-03-02', 1), bucket('2026-03-09', 2)],
      comparison: [],
      granularity: 'day',
    });

    expect(bars()[1].getAttribute('aria-label')).toBe('Mar 9: $2.00');
  });

  it('should stripe the partial bucket and say it is in progress', () => {
    render(MONTHS);

    expect(bars()[2].hasAttribute('data-partial')).toBe(true);
    expect(bars()[2].getAttribute('aria-label')).toBe('Mar 2026: $75.00, in progress');
    expect(bars()[0].hasAttribute('data-partial')).toBe(false);
  });

  it('should draw the comparison outline for each bucket that has one', () => {
    render(MONTHS);
    const outlines: HTMLElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('[data-comparison]'),
    );
    render({ current: MONTHS.current, comparison: [] });

    expect(outlines).toHaveLength(3);
    expect(outlines[2].style.height).toBe('90%');
    expect(fixture.nativeElement.querySelectorAll('[data-comparison]')).toHaveLength(0);
  });

  it('should emit the clicked bucket', () => {
    const emitted: TrendBucket[] = [];
    fixture.componentInstance.selectBucket.subscribe((b: TrendBucket) => emitted.push(b));
    render(MONTHS);

    bars()[1].click();

    expect(emitted).toEqual([MONTHS.current[1]]);
  });

  it('should expose a table equivalent', () => {
    render(MONTHS);

    const rows = fixture.nativeElement.querySelectorAll('table.sr-only tbody tr');
    expect(rows).toHaveLength(3);
    expect(
      Array.from(rows[0].querySelectorAll('th,td')).map((c) =>
        (c as HTMLElement).textContent!.trim(),
      ),
    ).toEqual(['Jan 2026', '$100.00', '$80.00']);
  });

  it('should drop empty buckets from the start only when asked, such as for all time', () => {
    const empty: ExploreTrend = {
      current: [
        bucket('2025-11-01', 0),
        bucket('2025-12-01', 0),
        bucket('2026-01-01', 40),
        bucket('2026-02-01', 0),
      ],
      comparison: [],
    };

    render(empty);
    const untrimmed = bars().length;
    render(empty, 'SPENDING', false, true);

    expect(untrimmed).toBe(4);
    expect(bars().map((b) => b.getAttribute('aria-label')?.split(':')[0])).toEqual([
      'Jan 2026',
      'Feb 2026',
    ]);
  });

  it('should mark busy and dim while loading, and show nothing without data', () => {
    render(MONTHS, 'SPENDING', true);
    const busy = fixture.nativeElement.querySelector('[aria-busy="true"]');
    render(null);

    expect(busy).not.toBeNull();
    expect(bars()).toHaveLength(0);
  });

  it('should show a savings rate bucket without income as no value', () => {
    render(
      { current: [bucket('2026-01-01', null), bucket('2026-02-01', 20)], comparison: [] },
      'SAVINGS_RATE',
    );

    expect(bars()[0].getAttribute('aria-label')).toBe('Jan 2026: no data');
  });

  describe('keyboard', () => {
    const press = (key: string, from: HTMLElement): void => {
      from.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      fixture.detectChanges();
    };

    it('should make the bars one tab stop', () => {
      render(MONTHS);

      expect(bars().map((b) => b.getAttribute('tabindex'))).toEqual(['0', '-1', '-1']);
    });

    it('should move focus and the tab stop with the arrow keys, Home and End', () => {
      render(MONTHS);
      bars()[0].focus();

      press('ArrowRight', bars()[0]);
      expect(document.activeElement).toBe(bars()[1]);
      expect(bars().map((b) => b.getAttribute('tabindex'))).toEqual(['-1', '0', '-1']);

      press('End', bars()[1]);
      expect(document.activeElement).toBe(bars()[2]);

      press('ArrowRight', bars()[2]);
      expect(document.activeElement).toBe(bars()[2]);

      press('ArrowLeft', bars()[2]);
      expect(document.activeElement).toBe(bars()[1]);

      press('Home', bars()[1]);
      expect(document.activeElement).toBe(bars()[0]);
    });

    it('should keep a valid tab stop when the buckets change', () => {
      render(MONTHS);
      bars()[0].focus();
      press('End', bars()[0]);

      render({ current: [bucket('2026-01-01', 100)], comparison: [] });

      expect(bars().map((b) => b.getAttribute('tabindex'))).toEqual(['0']);
    });

    it('should still select a bucket on click', () => {
      render(MONTHS);
      const picked: TrendBucket[] = [];
      fixture.componentInstance.selectBucket.subscribe((b: TrendBucket) => picked.push(b));

      bars()[1].click();

      expect(picked.map((b) => b.start)).toEqual(['2026-02-01']);
    });
  });

  it('should draw no bar for a month where refunds beat spending', () => {
    render({ current: [bucket('2026-01-01', 50), bucket('2026-02-01', -30)], comparison: [] });

    const [up, back] = fills();
    expect(up.style.height).toBe('100%');
    expect(back.style.height).toBe('0%');
  });

  it('should draw negative values below a zero line, not upward', () => {
    const trend: ExploreTrend = {
      current: [bucket('2026-01-01', 50), bucket('2026-02-01', -50)],
      comparison: [],
    };

    render(trend, 'SAVINGS_RATE');

    const [up, down] = fills();
    expect(up.style.bottom).toBe('50%');
    expect(down.style.bottom).toBe('0%');
    expect(down.style.height).toBe('50%');
    expect(fixture.nativeElement.querySelector('[data-testid="zero-line"]')).toBeTruthy();
    expect(
      fixture.nativeElement.querySelector('[data-testid="chart-legend"]').textContent,
    ).toContain('below the dashed line are negative');
  });

  it('should mark a bucket with no figure as no data, not as zero', () => {
    render({ current: [bucket('2026-01-01', 40), bucket('2026-02-01', null)], comparison: [] });

    expect(fixture.nativeElement.querySelectorAll('[data-no-data]')).toHaveLength(1);
    expect(fills()).toHaveLength(1);
  });

  it('should label the bars with month ticks and a year under the first', () => {
    render(MONTHS);

    const text: string = (fixture.nativeElement.textContent ?? '').replace(/\s+/g, ' ');
    expect(text).toContain('Jan 2026 Feb Mar');
  });

  it('should show the focused bar value and what the comparison bar stands for', () => {
    render(MONTHS);

    bars()[1].dispatchEvent(new Event('focus'));
    fixture.detectChanges();

    const readout: string = fixture.nativeElement.querySelector(
      '[data-testid="chart-readout"]',
    ).textContent;
    expect(readout).toContain('Feb 2026: $50.00');
    expect(readout).toContain('Feb 2025: $60.00');
  });

  it('should make the hit area the whole column, even for a zero bar', () => {
    render({ current: [bucket('2026-01-01', 0), bucket('2026-02-01', 10)], comparison: [] });

    expect(bars()[0].className).toContain('inset-0');
  });

  it('should keep every daily bar at least 24px wide on a phone and scroll sideways instead', () => {
    const days: TrendBucket[] = Array.from({ length: 31 }, (_, i: number) =>
      bucket(`2026-01-${String(i + 1).padStart(2, '0')}`, i + 1),
    );
    const host: HTMLElement = fixture.nativeElement;
    document.body.appendChild(host);
    host.style.display = 'block';
    host.style.width = '343px';
    render({ current: days, comparison: [], granularity: 'day' });

    const widths: number[] = bars().map((b: HTMLButtonElement) => b.getBoundingClientRect().width);

    expect(Math.min(...widths)).toBeGreaterThanOrEqual(24);
    host.remove();
  });

  it('should not clip the year under the first daily tick', () => {
    const days: TrendBucket[] = Array.from({ length: 31 }, (_, i: number) =>
      bucket(`2026-01-${String(i + 1).padStart(2, '0')}`, i + 1),
    );
    const host: HTMLElement = fixture.nativeElement;
    document.body.appendChild(host);
    host.style.display = 'block';
    host.style.width = '343px';
    render({ current: days, comparison: [], granularity: 'day' });

    const tick: HTMLElement = host.querySelector('span.truncate') as HTMLElement;

    expect(tick.textContent).toContain('2026');
    expect(tick.scrollWidth).toBeLessThanOrEqual(tick.clientWidth);
    host.remove();
  });

  it('should keep the tick text at least 11px', () => {
    render(MONTHS);
    document.body.appendChild(fixture.nativeElement);

    const tick: HTMLElement = fixture.nativeElement.querySelector('span.truncate');

    expect(parseFloat(getComputedStyle(tick).fontSize)).toBeGreaterThanOrEqual(11);
    fixture.nativeElement.remove();
  });

  it('should show a visible focus ring on a focused bar', async () => {
    render(MONTHS);
    document.body.appendChild(fixture.nativeElement);
    const { userEvent } = await import('vitest/browser');
    await userEvent.keyboard('{Shift}');

    bars()[0].focus();

    expect(getComputedStyle(bars()[0]).outlineStyle).not.toBe('none');
    fixture.nativeElement.remove();
  });
});

describe('TrendChartComponent on a touch screen', () => {
  let fixture: ComponentFixture<TrendChartComponent>;
  let original: typeof window.matchMedia;

  beforeEach(() => {
    original = window.matchMedia;
    window.matchMedia = ((query: string) =>
      ({
        matches: query.includes('coarse'),
        media: query,
      }) as MediaQueryList) as typeof window.matchMedia;
    TestBed.configureTestingModule({ imports: [TrendChartComponent] });
    fixture = TestBed.createComponent(TrendChartComponent);
    fixture.componentRef.setInput('trend', MONTHS);
    fixture.componentRef.setInput('measure', 'SPENDING');
    fixture.componentRef.setInput('loading', false);
    fixture.detectChanges();
  });

  afterEach(() => {
    window.matchMedia = original;
  });

  const bars = (): HTMLButtonElement[] =>
    Array.from(fixture.nativeElement.querySelectorAll('button[data-bar]'));
  const open = (): HTMLButtonElement | null =>
    fixture.nativeElement.querySelector('[data-testid="chart-open"]');

  it('should preview a tapped bar and offer an Open button instead of needing a second tap', () => {
    const emitted: TrendBucket[] = [];
    fixture.componentInstance.selectBucket.subscribe((b: TrendBucket) => emitted.push(b));

    bars()[1].click();
    fixture.detectChanges();

    expect(emitted).toEqual([]);
    expect(open()).not.toBeNull();
    expect(open()!.textContent).toContain('Feb 2026');
  });

  it('should drill into the previewed bucket when Open is activated', () => {
    const emitted: TrendBucket[] = [];
    fixture.componentInstance.selectBucket.subscribe((b: TrendBucket) => emitted.push(b));

    bars()[1].click();
    fixture.detectChanges();
    open()!.click();

    expect(emitted).toEqual([MONTHS.current[1]]);
  });
});
