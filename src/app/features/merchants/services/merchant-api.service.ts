import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { AuthService } from '@core/auth/auth.service';
import { SKIP_GENERIC_ERROR_TOAST } from '@core/auth/error.interceptor';
import { Observable } from 'rxjs';
import { environment } from '@env';
import {
  DescriptionLinkCheck,
  DescriptionLinkResult,
  DescriptionLinkUndoResult,
  Merchant,
  MerchantListFilter,
  MerchantCreateRequest,
  MerchantDescriptionLink,
  MerchantSuggestion,
  MerchantUpdateRequest,
} from '@models/merchant.model';
import { PageRequest, PageResponse } from '@models/transaction.model';

const SKIP_TOAST_CONTEXT = new HttpContext().set(SKIP_GENERIC_ERROR_TOAST, true);

@Injectable({
  providedIn: 'root',
})
export class MerchantApiService {
  private readonly http: HttpClient = inject(HttpClient);
  private readonly authService: AuthService = inject(AuthService);
  private readonly apiUrl: string = `${environment.apiUrl}/merchants`;

  getMerchants(
    search: string | null,
    pageRequest: PageRequest,
    filter: MerchantListFilter | null = null,
  ): Observable<PageResponse<Merchant>> {
    let params: HttpParams = new HttpParams()
      .set('page', pageRequest.page.toString())
      .set('size', pageRequest.size.toString());

    if (pageRequest.sort) {
      params = params.set('sort', pageRequest.sort);
    }
    if (search) {
      params = params.set('search', search);
    }
    if (filter) {
      params = params.set('filter', filter);
    }

    return this.http.get<PageResponse<Merchant>>(this.apiUrl, {
      params,
      context: SKIP_TOAST_CONTEXT,
    });
  }

  suggestMerchants(names: string[], limit: number): Observable<MerchantSuggestion[]> {
    return this.http.post<MerchantSuggestion[]>(
      `${this.apiUrl}/suggestions`,
      { names, limit },
      { context: SKIP_TOAST_CONTEXT },
    );
  }

  createMerchant(request: MerchantCreateRequest): Observable<number> {
    const userId: number | undefined = this.authService.user()?.id;
    return this.http.post<number>(
      this.apiUrl,
      { ...request, userId },
      { context: SKIP_TOAST_CONTEXT },
    );
  }

  updateMerchant(request: MerchantUpdateRequest): Observable<number> {
    return this.http.put<number>(this.apiUrl, request, { context: SKIP_TOAST_CONTEXT });
  }

  deleteMerchant(id: number): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${id}`, { context: SKIP_TOAST_CONTEXT });
  }

  getDescriptionLinks(merchantId: number): Observable<MerchantDescriptionLink[]> {
    return this.http.get<MerchantDescriptionLink[]>(
      `${this.apiUrl}/${merchantId}/description-links`,
      { context: SKIP_TOAST_CONTEXT },
    );
  }

  addDescriptionLink(merchantId: number, description: string): Observable<DescriptionLinkResult> {
    return this.http.post<DescriptionLinkResult>(
      `${this.apiUrl}/${merchantId}/description-links`,
      { description },
      { context: SKIP_TOAST_CONTEXT },
    );
  }

  addDescriptionLinks(
    merchantId: number,
    descriptions: string[],
  ): Observable<DescriptionLinkResult> {
    return this.http.post<DescriptionLinkResult>(
      `${this.apiUrl}/${merchantId}/description-links/bulk`,
      { descriptions },
      { context: SKIP_TOAST_CONTEXT },
    );
  }

  checkDescriptionLinks(
    merchantId: number,
    descriptions: string[],
  ): Observable<DescriptionLinkCheck> {
    return this.http.post<DescriptionLinkCheck>(
      `${this.apiUrl}/${merchantId}/description-links/check`,
      { descriptions },
      { context: SKIP_TOAST_CONTEXT },
    );
  }

  undoDescriptionLinks(result: DescriptionLinkResult): Observable<DescriptionLinkUndoResult> {
    return this.http.post<DescriptionLinkUndoResult>(
      `${this.apiUrl}/${result.merchantId}/description-links/undo`,
      result,
      { context: SKIP_TOAST_CONTEXT },
    );
  }

  deleteDescriptionLink(merchantId: number, linkId: number): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${merchantId}/description-links/${linkId}`, {
      context: SKIP_TOAST_CONTEXT,
    });
  }
}
