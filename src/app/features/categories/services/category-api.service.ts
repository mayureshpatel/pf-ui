import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpContext } from '@angular/common/http';
import { map, Observable } from 'rxjs';
import { environment } from '@env';
import {
  Category,
  CategoryBatchRequest,
  CategoryBatchResult,
  CategoryCreateRequest,
  CategoryGroup,
  CategoryUpdateRequest,
} from '@models/category.model';
import { Merchant } from '@models/merchant.model';
import { AuthService } from '@core/auth/auth.service';
import { SKIP_GENERIC_ERROR_TOAST } from '@core/auth/error.interceptor';

const SKIP_TOAST_OPTIONS = { context: new HttpContext().set(SKIP_GENERIC_ERROR_TOAST, true) };

@Injectable({
  providedIn: 'root',
})
export class CategoryApiService {
  private readonly http: HttpClient = inject(HttpClient);
  private readonly authService: AuthService = inject(AuthService);
  private readonly apiUrl = `${environment.apiUrl}/categories`;
  private readonly transactionApiUrl = `${environment.apiUrl}/transactions`;

  getCategories(skipGenericToast = false): Observable<Category[]> {
    return this.http.get<Category[]>(`${this.apiUrl}`, skipGenericToast ? SKIP_TOAST_OPTIONS : {});
  }

  getGroupedCategories(): Observable<CategoryGroup[]> {
    return this.http.get<Category[]>(`${this.apiUrl}`).pipe(
      map((response: Category[]): CategoryGroup[] => {
        const categories: Category[] = Array.isArray(response) ? response : [];
        const parents: Category[] = categories.filter((c: Category): boolean => !c.parent);

        return parents.map((parent: Category): CategoryGroup => ({
          parent,
          items: categories.filter((c: Category): boolean => c.parent?.id === parent.id),
        }));
      }),
    );
  }

  getParentCategories(): Observable<Category[]> {
    return this.http.get<Category[]>(`${this.apiUrl}/parents`);
  }

  getChildCategories(): Observable<Category[]> {
    return this.http.get<Category[]>(`${this.apiUrl}/children`);
  }

  getCategoriesWithTransactions(): Observable<Category[]> {
    return this.http.get<Category[]>(`${this.transactionApiUrl}/existing-categories`);
  }

  getMerchantsWithTransactions(): Observable<Merchant[]> {
    return this.http.get<Merchant[]>(`${this.transactionApiUrl}/existing-merchants`);
  }

  createCategory(data: CategoryCreateRequest): Observable<number> {
    const userId: number | undefined = this.authService.user()?.id;
    return this.http.post<number>(this.apiUrl, { ...data, userId }, SKIP_TOAST_OPTIONS);
  }

  createCategoriesBatch(data: CategoryBatchRequest): Observable<CategoryBatchResult> {
    return this.http.post<CategoryBatchResult>(`${this.apiUrl}/batch`, data, SKIP_TOAST_OPTIONS);
  }

  updateCategory(id: number, data: CategoryUpdateRequest): Observable<number> {
    const userId: number | undefined = this.authService.user()?.id;
    return this.http.put<number>(this.apiUrl, { ...data, id, userId }, SKIP_TOAST_OPTIONS);
  }

  deleteCategory(id: number): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${id}`, SKIP_TOAST_OPTIONS);
  }
}
