import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '@env';
import {
  ExploreResult,
  NetWorthBreakdown,
  ExploreState,
  ExploreTransaction,
  ExploreTrend,
} from '../models/reports.model';
import { PageResponse } from '@models/transaction.model';
import { toApiParams, todayParam } from '../utils/explore-state';
import { NetWorthState, toBreakdownParams } from '../utils/net-worth-state';
import { SKIP_GENERIC_ERROR_TOAST } from '@core/auth/error.interceptor';

const SKIP_TOAST_CONTEXT = new HttpContext().set(SKIP_GENERIC_ERROR_TOAST, true);

@Injectable({
  providedIn: 'root',
})
export class ReportApiService {
  private readonly http: HttpClient = inject(HttpClient);
  private readonly apiUrl: string = `${environment.apiUrl}/reports`;

  getNetWorthBreakdown(state: NetWorthState): Observable<NetWorthBreakdown> {
    return this.http.get<NetWorthBreakdown>(`${this.apiUrl}/net-worth/breakdown`, {
      params: new HttpParams({ fromObject: toBreakdownParams(state) }),
      context: SKIP_TOAST_CONTEXT,
    });
  }

  explore(state: ExploreState): Observable<ExploreResult> {
    return this.http.get<ExploreResult>(`${this.apiUrl}/explore`, {
      params: new HttpParams({ fromObject: { ...toApiParams(state), today: todayParam() } }),
      context: SKIP_TOAST_CONTEXT,
    });
  }

  trend(state: ExploreState): Observable<ExploreTrend> {
    const params: Record<string, string> = toApiParams(state);
    delete params['groupBy'];
    params['today'] = todayParam();
    return this.http.get<ExploreTrend>(`${this.apiUrl}/explore/trend`, {
      params: new HttpParams({ fromObject: params }),
      context: SKIP_TOAST_CONTEXT,
    });
  }

  transactions(
    state: ExploreState,
    page: number,
    size: number,
  ): Observable<PageResponse<ExploreTransaction>> {
    const params: Record<string, string> = toApiParams(state);
    delete params['groupBy'];
    delete params['compare'];
    params['today'] = todayParam();
    return this.http.get<PageResponse<ExploreTransaction>>(`${this.apiUrl}/explore/transactions`, {
      params: new HttpParams({ fromObject: { ...params, page: String(page), size: String(size) } }),
      context: SKIP_TOAST_CONTEXT,
    });
  }
}
