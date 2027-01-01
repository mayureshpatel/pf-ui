import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Observable } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { environment } from '@env';
import { SKIP_GENERIC_ERROR_TOAST } from '@core/auth/error.interceptor';
import { DashboardApiService } from './dashboard-api.service';

type Period = [month?: number, year?: number, startDate?: string, endDate?: string];

describe('DashboardApiService', () => {
  let service: DashboardApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(DashboardApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function send(request: Observable<unknown>, path: string): TestRequest {
    request.subscribe();
    const sent = http.expectOne((r) => r.url === `${environment.apiUrl}/dashboard/${path}`);
    expect(sent.request.method).toBe('GET');
    expect(sent.request.context.get(SKIP_GENERIC_ERROR_TOAST)).toBe(true);
    sent.flush(null);
    return sent;
  }

  const byPeriod: [string, (...period: Period) => Observable<unknown>][] = [
    ['categories', (...period) => service.getCategoryBreakdown(...period)],
    ['merchants', (...period) => service.getMerchantBreakdown(...period)],
    ['pulse', (...period) => service.getPulse(...period)],
  ];

  for (const [path, call] of byPeriod) {
    describe(path, () => {
      const params = (...period: Period): string =>
        send(call(...period), path).request.params.toString();

      it('sends a month and year', () => {
        expect(params(3, 2026)).toBe('month=3&year=2026');
      });

      it('sends a date range, which wins over a month', () => {
        const range = 'startDate=2026-01-05&endDate=2026-02-04';
        expect(params(undefined, undefined, '2026-01-05', '2026-02-04')).toBe(range);
        expect(params(3, 2026, '2026-01-05', '2026-02-04')).toBe(range);
      });

      it('leaves out half a period', () => {
        expect(params()).toBe('');
        expect(params(3)).toBe('');
        expect(params(undefined, undefined, '2026-01-05')).toBe('');
        expect(params(3, 2026, '2026-01-05')).toBe('month=3&year=2026');
      });
    });
  }

  it('sends the year for the year to date', () => {
    expect(send(service.getYtdSummary(2026), 'ytd').request.params.toString()).toBe('year=2026');
  });

  it('sends no parameters for the cash flow trend and the action items', () => {
    expect(send(service.getCashFlowTrend(), 'trend/cashflow').request.params.toString()).toBe('');
    expect(send(service.getActionItems(), 'actions').request.params.toString()).toBe('');
  });
});
