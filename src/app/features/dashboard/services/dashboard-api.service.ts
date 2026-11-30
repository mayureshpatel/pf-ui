import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '@env';
import {
  ActionItem,
  CashFlowTrend,
  CategoryBreakdown,
  DashboardPulse,
  MerchantBreakdown,
  YtdSummary,
} from '@models/dashboard.model';
import { SKIP_GENERIC_ERROR_TOAST } from '@core/auth/error.interceptor';

const SKIP_TOAST_CONTEXT = new HttpContext().set(SKIP_GENERIC_ERROR_TOAST, true);

@Injectable({
  providedIn: 'root',
})
export class DashboardApiService {
  private readonly http: HttpClient = inject(HttpClient);
  private readonly apiUrl: string = `${environment.apiUrl}/dashboard`;

  getCategoryBreakdown(
    month?: number,
    year?: number,
    startDate?: string,
    endDate?: string,
  ): Observable<CategoryBreakdown[]> {
    return this.http.get<CategoryBreakdown[]>(`${this.apiUrl}/categories`, {
      params: this.getPeriodHttpParams(month, year, startDate, endDate),
      context: SKIP_TOAST_CONTEXT,
    });
  }

  getMerchantBreakdown(
    month?: number,
    year?: number,
    startDate?: string,
    endDate?: string,
  ): Observable<MerchantBreakdown[]> {
    return this.http.get<MerchantBreakdown[]>(`${this.apiUrl}/merchants`, {
      params: this.getPeriodHttpParams(month, year, startDate, endDate),
      context: SKIP_TOAST_CONTEXT,
    });
  }

  getPulse(
    month?: number,
    year?: number,
    startDate?: string,
    endDate?: string,
  ): Observable<DashboardPulse> {
    return this.http.get<DashboardPulse>(`${this.apiUrl}/pulse`, {
      params: this.getPeriodHttpParams(month, year, startDate, endDate),
      context: SKIP_TOAST_CONTEXT,
    });
  }

  getCashFlowTrend(): Observable<CashFlowTrend[]> {
    return this.http.get<CashFlowTrend[]>(`${this.apiUrl}/trend/cashflow`, {
      context: SKIP_TOAST_CONTEXT,
    });
  }

  getYtdSummary(year: number): Observable<YtdSummary> {
    const params: HttpParams = new HttpParams().set('year', year.toString());

    return this.http.get<YtdSummary>(`${this.apiUrl}/ytd`, {
      params,
      context: SKIP_TOAST_CONTEXT,
    });
  }

  getActionItems(): Observable<ActionItem[]> {
    return this.http.get<ActionItem[]>(`${this.apiUrl}/actions`, { context: SKIP_TOAST_CONTEXT });
  }

  private getPeriodHttpParams(
    month?: number,
    year?: number,
    startDate?: string,
    endDate?: string,
  ): HttpParams {
    let params: HttpParams = new HttpParams();

    if (startDate && endDate) {
      params = params.set('startDate', startDate).set('endDate', endDate);
    } else if (month && year) {
      params = params.set('month', month.toString()).set('year', year.toString());
    }

    return params;
  }
}
