import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpContext } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '@env';
import {
  MerchantRule,
  MerchantRuleChangePreview,
  MerchantRuleCoverage,
  MerchantRuleCreateRequest,
  MerchantRuleDraft,
  MerchantRuleMatchPreview,
  MerchantRuleUpdateRequest,
  MerchantRuleApplyRequest,
  MerchantRuleApplyResult,
} from '@models/merchant-rule.model';
import { SKIP_GENERIC_ERROR_TOAST } from '@core/auth/error.interceptor';

const SKIP_TOAST_OPTIONS = { context: new HttpContext().set(SKIP_GENERIC_ERROR_TOAST, true) };

@Injectable({
  providedIn: 'root',
})
export class MerchantRuleApiService {
  private readonly http: HttpClient = inject(HttpClient);
  private readonly apiUrl: string = `${environment.apiUrl}/merchant-rules`;

  getRules(): Observable<MerchantRule[]> {
    return this.http.get<MerchantRule[]>(this.apiUrl, SKIP_TOAST_OPTIONS);
  }

  getRulesForMerchant(merchantId: number): Observable<MerchantRule[]> {
    return this.http.get<MerchantRule[]>(this.apiUrl, {
      ...SKIP_TOAST_OPTIONS,
      params: { merchantId },
    });
  }

  createRule(data: MerchantRuleCreateRequest): Observable<number> {
    return this.http.post<number>(this.apiUrl, data, SKIP_TOAST_OPTIONS);
  }

  createAndApply(data: MerchantRuleApplyRequest): Observable<MerchantRuleApplyResult> {
    return this.http.post<MerchantRuleApplyResult>(
      `${this.apiUrl}/create-and-apply`,
      data,
      SKIP_TOAST_OPTIONS,
    );
  }

  updateRule(data: MerchantRuleUpdateRequest): Observable<number> {
    return this.http.put<number>(this.apiUrl, data, SKIP_TOAST_OPTIONS);
  }

  deleteRule(id: number): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${id}`, SKIP_TOAST_OPTIONS);
  }

  previewMatches(draft: MerchantRuleDraft): Observable<MerchantRuleMatchPreview> {
    const body: MerchantRuleDraft = {
      ruleId: draft.ruleId,
      keywords: draft.keywords,
      matchType: draft.matchType,
      priority: draft.priority,
      minAmount: draft.minAmount,
      maxAmount: draft.maxAmount,
      merchantId: draft.merchantId,
    };

    return this.http.post<MerchantRuleMatchPreview>(
      `${this.apiUrl}/match-preview`,
      body,
      SKIP_TOAST_OPTIONS,
    );
  }

  coverage(merchantId: number, descriptions: string[]): Observable<MerchantRuleCoverage> {
    return this.http.post<MerchantRuleCoverage>(
      `${this.apiUrl}/coverage`,
      { merchantId, descriptions },
      SKIP_TOAST_OPTIONS,
    );
  }

  previewApply(): Observable<MerchantRuleChangePreview[]> {
    return this.http.get<MerchantRuleChangePreview[]>(`${this.apiUrl}/preview`, SKIP_TOAST_OPTIONS);
  }

  applyRules(): Observable<number> {
    return this.http.post<number>(`${this.apiUrl}/apply`, {}, SKIP_TOAST_OPTIONS);
  }
}
