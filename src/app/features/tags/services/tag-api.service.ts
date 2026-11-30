import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpContext } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '@env';
import { Tag, TagCreateRequest, TagUpdateRequest } from '@models/tag.model';
import { AuthService } from '@core/auth/auth.service';
import { SKIP_GENERIC_ERROR_TOAST } from '@core/auth/error.interceptor';

const SKIP_TOAST_OPTIONS = { context: new HttpContext().set(SKIP_GENERIC_ERROR_TOAST, true) };

@Injectable({
  providedIn: 'root',
})
export class TagApiService {
  private readonly http: HttpClient = inject(HttpClient);
  private readonly authService: AuthService = inject(AuthService);
  private readonly apiUrl: string = `${environment.apiUrl}/tags`;

  getTags(skipGenericToast = false): Observable<Tag[]> {
    return this.http.get<Tag[]>(this.apiUrl, skipGenericToast ? SKIP_TOAST_OPTIONS : {});
  }

  createTag(data: TagCreateRequest): Observable<number> {
    const userId: number | undefined = this.authService.user()?.id;
    return this.http.post<number>(this.apiUrl, { ...data, userId }, SKIP_TOAST_OPTIONS);
  }

  updateTag(data: TagUpdateRequest): Observable<number> {
    return this.http.put<number>(this.apiUrl, data, SKIP_TOAST_OPTIONS);
  }

  deleteTag(id: number): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${id}`, SKIP_TOAST_OPTIONS);
  }

  assignToTransaction(tagId: number, transactionId: number): Observable<void> {
    return this.http.post<void>(
      `${this.apiUrl}/${tagId}/transactions/${transactionId}`,
      {},
      SKIP_TOAST_OPTIONS,
    );
  }

  removeFromTransaction(tagId: number, transactionId: number): Observable<void> {
    return this.http.delete<void>(
      `${this.apiUrl}/${tagId}/transactions/${transactionId}`,
      SKIP_TOAST_OPTIONS,
    );
  }
}
