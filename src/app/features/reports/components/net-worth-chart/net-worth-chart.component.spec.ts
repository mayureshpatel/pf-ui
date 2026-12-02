import { vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NetWorthMeasure, NetWorthPoint } from '../../models/reports.model';
import { NetWorthChartComponent } from './net-worth-chart.component';
import { ThemeService } from '@core/services/theme.service';
import { CHART_PALETTE } from '@shared/utils/chart-palette';

const point = (date: string, assets: number, debts: number): NetWorthPoint => ({
  date,
  assets,
  debts,
  netWorth: assets - debts,
  partial: false,
});
const points = [
  point('2026-08-31', 5820, 300),
  point('2026-09-30', 5970, 400),
  point('2026-10-31', 6000, 400),
];

describe('NetWorthChartComponent (PF-887)', () => {
  let fixture: ComponentFixture<NetWorthChartComponent>;
  let component: NetWorthChartComponent;
  let picked: string[];

  function render(measure: NetWorthMeasure = 'NET_WORTH', month: string | null = null): void {
    fixture.componentRef.setInput('points', points);
    fixture.componentRef.setInput('measure', measure);
    fixture.componentRef.setInput('month', month);
    fixture.detectChanges();
  }
  const datasets = () => component['chartData']().datasets;
  const selectedColour = (set: number): unknown =>
    (datasets()[set].backgroundColor as unknown[])[2];

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [NetWorthChartComponent] });
    fixture = TestBed.createComponent(NetWorthChartComponent);
    component = fixture.componentInstance;
    picked = [];
    component.monthSelect.subscribe((m: string) => picked.push(m));
  });

  it('should draw assets above zero, debts below it and net worth as a line', () => {
    render();

    expect(component['chartData']().labels).toEqual(['Aug', 'Sep', 'Oct']);
    expect(datasets().map((d) => d.label)).toEqual(['Assets', 'Debts (below zero)', 'Net worth']);
    expect(datasets()[0].data).toEqual([5820, 5970, 6000]);
    expect(datasets()[1].data).toEqual([-300, -400, -400]);
    expect(datasets()[2].data).toEqual([5520, 5570, 5600]);
    expect((datasets()[2] as { type?: string }).type).toBe('line');
  });

  it('should colour assets and debts from the shared chart palette, in both themes (PF-942)', () => {
    const theme = TestBed.inject(ThemeService);

    theme.isDarkMode.set(false);
    render();
    expect(selectedColour(0)).toBe(CHART_PALETTE.light.income);
    expect((datasets()[1].borderColor as string[])[2]).toBe(CHART_PALETTE.light.expense);

    theme.isDarkMode.set(true);
    fixture.detectChanges();
    expect(selectedColour(0)).toBe(CHART_PALETTE.dark.income);
    expect((datasets()[1].borderColor as string[])[2]).toBe(CHART_PALETTE.dark.expense);
    theme.isDarkMode.set(false);
  });

  it('should plot only the chosen side for Assets or Debts', () => {
    render('ASSETS');
    expect(datasets().map((d) => d.label)).toEqual(['Assets']);
    render('DEBTS');
    expect(datasets().map((d) => d.label)).toEqual(['Debts (below zero)']);
  });

  it('should select a month from a click on the chart', () => {
    render();

    component['onChartSelect']({ element: { index: 1 } });

    expect(picked).toEqual(['2026-09']);
  });

  it('should select a month from the labelled select, which is the keyboard route', () => {
    render();
    const select = fixture.nativeElement.querySelector('select') as HTMLSelectElement;

    select.value = '2026-08';
    select.dispatchEvent(new Event('change'));

    expect(picked).toEqual(['2026-08']);
    expect(
      fixture.nativeElement.querySelector('label[for="net-worth-month"]').textContent,
    ).toContain('Show accounts as of');
  });

  it('should preselect the chosen month, else the last one', () => {
    render('NET_WORTH', '2026-09');
    const chosen = (fixture.nativeElement.querySelector('select') as HTMLSelectElement).value;
    render('NET_WORTH', null);
    const fallback = (fixture.nativeElement.querySelector('select') as HTMLSelectElement).value;

    expect(chosen).toBe('2026-09');
    expect(fallback).toBe('2026-10');
  });

  it('should say how to use it and provide the same numbers in a hidden table', () => {
    render();

    expect(fixture.nativeElement.textContent).toContain(
      "Click a month, or use the menu, to see that month's accounts.",
    );
    const cells = Array.from<HTMLElement>(
      fixture.nativeElement.querySelectorAll('table.sr-only tbody tr'),
    ).map((r) =>
      Array.from(r.children)
        .map((c) => (c.textContent ?? '').trim())
        .join(' '),
    );
    expect(cells[0]).toBe('Aug 2026 $5,820 $300 $5,520');
    expect(cells).toHaveLength(3);
  });

  it('should render nothing for no data', () => {
    fixture.componentRef.setInput('points', []);
    fixture.componentRef.setInput('measure', 'NET_WORTH');
    fixture.componentRef.setInput('month', null);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('select')).toBeNull();
  });

  it('should keep the selected month at full colour and fade the others', () => {
    render('NET_WORTH', '2026-09');

    const colours = datasets()[0].backgroundColor as string[];
    expect(colours[1]).toBe(CHART_PALETTE.light.income);
    expect(colours[0]).toBe(CHART_PALETTE.light.income + '55');
    expect(colours[2]).toBe(CHART_PALETTE.light.income + '55');
  });

  it('should name the canvas with a summary and title the chart by its measure', () => {
    render('DEBTS');

    expect(component['title']()).toBe('Month-end debts');
    expect(component['summary']()).toContain('Aug 2026 to Oct 2026');
    expect(fixture.nativeElement.querySelector('canvas').getAttribute('aria-label')).toContain(
      'Month-end debts',
    );
  });

  it('should say where balances start when the range begins with $0 months', () => {
    fixture.componentRef.setInput('points', [
      point('2026-08-31', 0, 0),
      point('2026-09-30', 100, 0),
    ]);
    fixture.componentRef.setInput('measure', 'NET_WORTH');
    fixture.componentRef.setInput('month', null);

    fixture.detectChanges();

    expect(
      fixture.nativeElement.querySelector('[data-testid="chart-start-note"]').textContent,
    ).toContain('Balances start in Sep 2026');
  });

  it('should explain that a comparison lives in the cards, and a lone month needs more history', () => {
    fixture.componentRef.setInput('points', [point('2026-08-31', 100, 0)]);
    fixture.componentRef.setInput('measure', 'NET_WORTH');
    fixture.componentRef.setInput('month', null);
    fixture.componentRef.setInput('comparing', true);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="chart-compare-note"]')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('[data-testid="chart-one-point"]')).toBeTruthy();
  });

  describe('PF-974 leftovers', () => {
    const renderPoints = (pts: NetWorthPoint[], month: string | null = null): void => {
      fixture.componentRef.setInput('points', pts);
      fixture.componentRef.setInput('measure', 'NET_WORTH');
      fixture.componentRef.setInput('month', month);
      fixture.detectChanges();
    };

    it('should give the start and the end value in the accessible name', () => {
      render();

      expect(component['summary']()).toContain('Aug 2026 to Oct 2026: from $5,520 to $5,600');
    });

    it('should name a single month without a range', () => {
      renderPoints([point('2026-10-31', 6000, 400)]);

      expect(component['summary']()).toContain('Oct 2026: $5,600');
      expect(component['summary']()).not.toContain(' to ');
    });

    it('should read debts in the tooltip as what you owe', () => {
      render('DEBTS');
      const label = component['chartOptions']().plugins!.tooltip!.callbacks!.label!;

      const text = label.call(
        {} as never,
        {
          raw: -400,
          dataset: { label: 'Debts (below zero)' },
        } as never,
      );

      expect(text).toBe('Debts: owe $400');
    });

    it('should draw dark-theme gridlines stronger than the light-theme ones', () => {
      const theme = TestBed.inject(ThemeService);
      render();
      const gridColour = (): string =>
        (component['chartOptions']().scales!['y']!.grid!.color as (c: unknown) => string)({
          tick: { value: 1000 },
        });

      theme.isDarkMode.set(false);
      fixture.detectChanges();
      expect(gridColour()).toBe(CHART_PALETTE.light.grid);

      theme.isDarkMode.set(true);
      fixture.detectChanges();
      expect(gridColour()).not.toBe(CHART_PALETTE.dark.grid);
      theme.isDarkMode.set(false);
    });

    it('should say there are no balances when every month is zero', () => {
      renderPoints([point('2026-09-30', 0, 0), point('2026-10-31', 0, 0)]);

      const empty: HTMLElement = fixture.nativeElement.querySelector('[data-testid="chart-empty"]');
      expect(empty.textContent).toContain('No balances in this range');
      expect(fixture.nativeElement.querySelector('p-chart')).toBeNull();
    });

    it('should keep the chart when at least one month has a balance', () => {
      render();

      expect(fixture.nativeElement.querySelector('[data-testid="chart-empty"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('p-chart')).not.toBeNull();
    });

    it('should build the hatch patterns once, not once per bar', () => {
      const many = Array.from({ length: 12 }, (_, i) =>
        point(`2026-${String(i + 1).padStart(2, '0')}-28`, 1000, 500),
      );
      const create = vi.spyOn(document, 'createElement');
      renderPoints(many);
      component['chartData']();
      component['chartData']();

      const canvases = create.mock.calls.filter(([tag]) => tag === 'canvas').length;
      create.mockRestore();
      expect(canvases).toBeLessThanOrEqual(3);
    });

    it('should shade the whole column of the selected month, even when it is $0', () => {
      renderPoints(
        [point('2026-08-31', 0, 0), point('2026-09-30', 0, 0), point('2026-10-31', 500, 0)],
        '2026-09',
      );
      const fillRect = vi.fn();
      const chart = {
        chartArea: { top: 10, bottom: 110 },
        data: { labels: ['Aug', 'Sep', 'Oct'] },
        scales: { x: { width: 300, getPixelForValue: (i: number): number => 50 + i * 100 } },
        ctx: { save: vi.fn(), restore: vi.fn(), fillRect, fillStyle: '' },
      };

      component['bandPlugin']().beforeDatasetsDraw!(chart as never, {} as never, {} as never);

      expect(fillRect).toHaveBeenCalledWith(100, 10, 100, 100);
    });
  });
});
