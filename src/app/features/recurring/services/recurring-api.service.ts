import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpContext } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '@env';
import {
  DismissedPattern,
  RecurringSuggestion,
  RecurringTransaction,
  RecurringTransactionCreateRequest,
  RecurringTransactionUpdateRequest,
} from '@models/recurring.model';
import { SKIP_GENERIC_ERROR_TOAST } from '@core/auth/error.interceptor';

const SKIP_TOAST_OPTIONS = { context: new HttpContext().set(SKIP_GENERIC_ERROR_TOAST, true) };

@Injectable({
  providedIn: 'root',
})
export class RecurringApiService {
  private readonly http: HttpClient = inject(HttpClient);
  private readonly apiUrl: string = `${environment.apiUrl}/recurring`;

  getAll(): Observable<RecurringTransaction[]> {
    return this.http.get<RecurringTransaction[]>(this.apiUrl, SKIP_TOAST_OPTIONS);
  }

  getSuggestions(): Observable<RecurringSuggestion[]> {
    return this.http.get<RecurringSuggestion[]>(`${this.apiUrl}/suggestions`, SKIP_TOAST_OPTIONS);
  }

  create(request: RecurringTransactionCreateRequest): Observable<number> {
    return this.http.post<number>(this.apiUrl, request, SKIP_TOAST_OPTIONS);
  }

  update(request: RecurringTransactionUpdateRequest): Observable<number> {
    return this.http.put<number>(this.apiUrl, request, SKIP_TOAST_OPTIONS);
  }

  delete(id: number): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${id}`, SKIP_TOAST_OPTIONS);
  }

  getDismissed(): Observable<DismissedPattern[]> {
    return this.http.get<DismissedPattern[]>(`${this.apiUrl}/dismissals`, SKIP_TOAST_OPTIONS);
  }

  dismiss(patternKey: string, name: string): Observable<number> {
    return this.http.post<number>(
      `${this.apiUrl}/dismissals`,
      { patternKey, name },
      SKIP_TOAST_OPTIONS,
    );
  }

  restore(id: number): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/dismissals/${id}`, SKIP_TOAST_OPTIONS);
  }
}
