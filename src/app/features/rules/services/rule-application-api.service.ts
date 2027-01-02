import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '@env';
import { SKIP_TOAST_OPTIONS } from '@core/auth/error-toast';
import { AuthService } from '@core/auth/auth.service';
import {
  CreateBothAndApplyRequest,
  CreateBothAndApplyResult,
  RuleApplicationUndoRequest,
  RuleApplicationUndoResult,
} from '@models/category-rule.model';

@Injectable({ providedIn: 'root' })
export class RuleApplicationApiService {
  private readonly http: HttpClient = inject(HttpClient);
  private readonly authService: AuthService = inject(AuthService);
  private readonly apiUrl: string = `${environment.apiUrl}/rule-applications`;

  createBothAndApply(request: CreateBothAndApplyRequest): Observable<CreateBothAndApplyResult> {
    const userId: number | undefined = this.authService.user()?.id;
    return this.http.post<CreateBothAndApplyResult>(
      `${this.apiUrl}/create-both-and-apply`,
      { ...request, category: { ...request.category, rule: { ...request.category.rule, userId } } },
      SKIP_TOAST_OPTIONS,
    );
  }

  undo(request: RuleApplicationUndoRequest): Observable<RuleApplicationUndoResult> {
    return this.http.post<RuleApplicationUndoResult>(
      `${this.apiUrl}/undo`,
      request,
      SKIP_TOAST_OPTIONS,
    );
  }
}
