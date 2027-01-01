import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { map, Observable } from 'rxjs';
import { environment } from '@env';
import {
  Transaction,
  TransactionFilter,
  TransactionCreateRequest,
  TransactionUpdateRequest,
  PageRequest,
  PageResponse,
  RuleCoverage,
  TransferSuggestion,
} from '@models/transaction.model';
import { Category } from '@models/category.model';
import { DescriptionGroupPage, TransactionDescription } from '@models/merchant.model';
import { toLocalDateString } from '@shared/utils/transaction.utils';
import { SKIP_GENERIC_ERROR_TOAST } from '@core/auth/error.interceptor';

const SKIP_TOAST_CONTEXT = new HttpContext().set(SKIP_GENERIC_ERROR_TOAST, true);
const SKIP_TOAST_OPTIONS = { context: SKIP_TOAST_CONTEXT };

@Injectable({
  providedIn: 'root',
})
export class TransactionApiService {
  private readonly http: HttpClient = inject(HttpClient);
  private readonly apiUrl: string = `${environment.apiUrl}/transactions`;

  getRuleCoverage(ids: number[]): Observable<RuleCoverage[]> {
    return this.http.get<RuleCoverage[]>(`${this.apiUrl}/rule-coverage`, {
      ...SKIP_TOAST_OPTIONS,
      params: new HttpParams().set('ids', ids.join(',')),
    });
  }

  getTransactions(
    filter: TransactionFilter,
    pageRequest: PageRequest,
  ): Observable<PageResponse<Transaction>> {
    let params: HttpParams = new HttpParams()
      .set('page', pageRequest.page.toString())
      .set('size', pageRequest.size.toString());

    if (pageRequest.sort) {
      params = params.set('sort', pageRequest.sort);
    }

    if (filter.accountId) params = params.set('accountId', filter.accountId.toString());
    if (filter.type) params = params.set('type', filter.type);
    if (filter.description) params = params.set('description', filter.description);
    if (filter.categoryId) {
      params = params.set('categoryId', filter.categoryId.toString());
    } else if (filter.categoryName) {
      const categoryVal: string =
        filter.categoryName === '__UNDEFINED__' ? '' : filter.categoryName;
      params = params.set('categoryName', categoryVal);
    }
    if (filter.merchant) params = params.set('vendorName', filter.merchant);
    if (filter.minAmount != null) params = params.set('minAmount', filter.minAmount.toString());
    if (filter.maxAmount != null) params = params.set('maxAmount', filter.maxAmount.toString());
    if (filter.startDate) params = params.set('startDate', toLocalDateString(filter.startDate));
    if (filter.endDate) params = params.set('endDate', toLocalDateString(filter.endDate));
    if (filter.tagId) params = params.set('tagId', filter.tagId.toString());

    return this.http.get<PageResponse<Transaction>>(this.apiUrl, {
      params,
      context: SKIP_TOAST_CONTEXT,
    });
  }

  createTransaction(data: TransactionCreateRequest): Observable<number> {
    return this.http.post<number>(this.apiUrl, data, SKIP_TOAST_OPTIONS);
  }

  updateTransaction(data: TransactionUpdateRequest): Observable<number> {
    return this.http.put<number>(this.apiUrl, data, SKIP_TOAST_OPTIONS);
  }

  deleteTransaction(id: number): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${id}`, SKIP_TOAST_OPTIONS);
  }

  bulkDeleteTransactions(ids: number[]): Observable<void> {
    return this.http.request<void>('delete', `${this.apiUrl}/bulk`, { body: ids });
  }

  bulkUpdateTransactions(updates: TransactionUpdateRequest[]): Observable<number> {
    return this.http.patch<number>(`${this.apiUrl}/bulk`, updates, SKIP_TOAST_OPTIONS);
  }

  getTransferSuggestions(): Observable<TransferSuggestion[]> {
    return this.http.get<TransferSuggestion[]>(
      `${this.apiUrl}/suggestions/transfers`,
      SKIP_TOAST_OPTIONS,
    );
  }

  markAsTransfer(ids: number[]): Observable<void> {
    return this.http.post<void>(`${this.apiUrl}/mark-as-transfer`, ids, SKIP_TOAST_OPTIONS);
  }

  unmarkAsTransfer(ids: number[]): Observable<void> {
    return this.http.post<void>(`${this.apiUrl}/unmark-as-transfer`, ids, SKIP_TOAST_OPTIONS);
  }

  getCountsByCategory(): Observable<Category[]> {
    return this.http
      .get<{ category: Category; transactionCount: number }[]>(
        `${this.apiUrl}/count-by-category`,
        SKIP_TOAST_OPTIONS,
      )
      .pipe(
        map((rows: { category: Category; transactionCount: number }[]): Category[] =>
          rows.map((row): Category => ({
            ...row.category,
            transactionCount: row.transactionCount,
          })),
        ),
      );
  }

  getDescriptions(params: {
    search?: string;
    unlinkedOnly?: boolean;
    page: number;
    size: number;
  }): Observable<PageResponse<TransactionDescription>> {
    let httpParams: HttpParams = new HttpParams()
      .set('page', params.page.toString())
      .set('size', params.size.toString());
    const search: string = params.search?.trim() ?? '';
    if (search) {
      httpParams = httpParams.set('search', search);
    }
    if (params.unlinkedOnly) {
      httpParams = httpParams.set('unlinkedOnly', 'true');
    }
    return this.http.get<PageResponse<TransactionDescription>>(`${this.apiUrl}/descriptions`, {
      params: httpParams,
      ...SKIP_TOAST_OPTIONS,
    });
  }

  getDescriptionGroups(params: {
    search?: string;
    unlinkedOnly?: boolean;
    page: number;
    size: number;
  }): Observable<DescriptionGroupPage> {
    let httpParams: HttpParams = new HttpParams()
      .set('page', params.page.toString())
      .set('size', params.size.toString());
    const search: string = params.search?.trim() ?? '';
    if (search) {
      httpParams = httpParams.set('search', search);
    }
    if (params.unlinkedOnly) {
      httpParams = httpParams.set('unlinkedOnly', 'true');
    }
    return this.http.get<DescriptionGroupPage>(`${this.apiUrl}/description-groups`, {
      params: httpParams,
      ...SKIP_TOAST_OPTIONS,
    });
  }
}
