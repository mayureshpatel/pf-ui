import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpContext } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '@env';
import {
  CategoryRule,
  CategoryRuleCreateRequest,
  CategoryRuleUpdateRequest,
  RuleChangePreview,
  RuleDraft,
  RuleMatchPreview,
  CategoryRuleApplyRequest,
  CategoryRuleApplyResult,
} from '@models/category-rule.model';
import { AuthService } from '@core/auth/auth.service';
import { SKIP_GENERIC_ERROR_TOAST } from '@core/auth/error.interceptor';

const SKIP_TOAST_OPTIONS = { context: new HttpContext().set(SKIP_GENERIC_ERROR_TOAST, true) };

@Injectable({
  providedIn: 'root',
})
export class CategoryRuleApiService {
  private readonly http: HttpClient = inject(HttpClient);
  private readonly authService: AuthService = inject(AuthService);
  private readonly apiUrl: string = `${environment.apiUrl}/category-rules`;

  getRules(): Observable<CategoryRule[]> {
    return this.http.get<CategoryRule[]>(this.apiUrl, SKIP_TOAST_OPTIONS);
  }

  createRule(data: CategoryRuleCreateRequest): Observable<number> {
    const userId: number | undefined = this.authService.user()?.id;

    return this.http.post<number>(this.apiUrl, { ...data, userId }, SKIP_TOAST_OPTIONS);
  }

  createAndApply(data: CategoryRuleApplyRequest): Observable<CategoryRuleApplyResult> {
    const userId: number | undefined = this.authService.user()?.id;

    return this.http.post<CategoryRuleApplyResult>(
      `${this.apiUrl}/create-and-apply`,
      { rule: { ...data.rule, userId }, transactionIds: data.transactionIds },
      SKIP_TOAST_OPTIONS,
    );
  }

  updateRule(data: CategoryRuleUpdateRequest): Observable<number> {
    return this.http.put<number>(this.apiUrl, data, SKIP_TOAST_OPTIONS);
  }

  previewApply(): Observable<RuleChangePreview[]> {
    return this.http.get<RuleChangePreview[]>(`${this.apiUrl}/preview`, SKIP_TOAST_OPTIONS);
  }

  previewMatches(draft: RuleDraft): Observable<RuleMatchPreview> {
    const body: RuleDraft = {
      ruleId: draft.ruleId,
      keywords: draft.keywords,
      matchType: draft.matchType,
      priority: draft.priority,
      minAmount: draft.minAmount,
      maxAmount: draft.maxAmount,
    };

    return this.http.post<RuleMatchPreview>(
      `${this.apiUrl}/match-preview`,
      body,
      SKIP_TOAST_OPTIONS,
    );
  }

  applyRules(): Observable<void> {
    return this.http.post<void>(`${this.apiUrl}/apply`, {}, SKIP_TOAST_OPTIONS);
  }

  deleteRule(id: number): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${id}`, SKIP_TOAST_OPTIONS);
  }
}
