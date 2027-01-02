import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '@env';
import {
  Account,
  AccountCreateRequest,
  AccountReconcileRequest,
  AccountSnapshot,
  AccountType,
  AccountUpdateRequest,
  BalanceEntryRequest,
} from '@models/account.model';
import { RequestOptions, SKIP_TOAST_OPTIONS } from '@core/auth/error-toast';

@Injectable({
  providedIn: 'root',
})
export class AccountApiService {
  private readonly http: HttpClient = inject(HttpClient);
  private readonly apiUrl: string = `${environment.apiUrl}/accounts`;
  private readonly accountTypeApiUrl: string = `${environment.apiUrl}/account-types`;

  getAccounts(options: RequestOptions = {}): Observable<Account[]> {
    return this.http.get<Account[]>(this.apiUrl, options);
  }

  create(data: AccountCreateRequest): Observable<number> {
    return this.http.post<number>(this.apiUrl, data, SKIP_TOAST_OPTIONS);
  }

  update(data: AccountUpdateRequest): Observable<number> {
    return this.http.put<number>(this.apiUrl, data, SKIP_TOAST_OPTIONS);
  }

  reconcile(data: AccountReconcileRequest): Observable<number> {
    return this.http.post<number>(`${this.apiUrl}/reconcile`, data, SKIP_TOAST_OPTIONS);
  }

  recordBalance(data: BalanceEntryRequest): Observable<number> {
    return this.http.post<number>(`${this.apiUrl}/balance`, data, SKIP_TOAST_OPTIONS);
  }

  getBalanceHistory(accountId: number): Observable<AccountSnapshot[]> {
    return this.http.get<AccountSnapshot[]>(
      `${this.apiUrl}/${accountId}/balance-history`,
      SKIP_TOAST_OPTIONS,
    );
  }

  delete(id: number): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${id}`, SKIP_TOAST_OPTIONS);
  }

  getAccountTypes(): Observable<AccountType[]> {
    return this.http.get<AccountType[]>(this.accountTypeApiUrl, SKIP_TOAST_OPTIONS);
  }
}
