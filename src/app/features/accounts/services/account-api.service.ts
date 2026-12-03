import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpContext } from '@angular/common/http';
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
import { Currency } from '@models/currency.model';
import { SKIP_GENERIC_ERROR_TOAST } from '@core/auth/error.interceptor';

const SKIP_TOAST_OPTIONS = { context: new HttpContext().set(SKIP_GENERIC_ERROR_TOAST, true) };

@Injectable({
  providedIn: 'root',
})
export class AccountApiService {
  private readonly http: HttpClient = inject(HttpClient);
  private readonly apiUrl: string = `${environment.apiUrl}/accounts`;
  private readonly accountTypeApiUrl: string = `${environment.apiUrl}/account-types`;
  private readonly currencyApiUrl: string = `${environment.apiUrl}/currency`;

  getAccounts(skipGenericToast = false): Observable<Account[]> {
    return this.http.get<Account[]>(this.apiUrl, skipGenericToast ? SKIP_TOAST_OPTIONS : {});
  }

  create(data: AccountCreateRequest): Observable<number> {
    return this.http.post<number>(this.apiUrl, data, SKIP_TOAST_OPTIONS);
  }

  update(data: AccountUpdateRequest): Observable<number> {
    return this.http.put<number>(this.apiUrl, data, SKIP_TOAST_OPTIONS);
  }

  reconcile(data: AccountReconcileRequest): Observable<number> {
    return this.http.post<number>(`${this.apiUrl}/reconcile`, data);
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

  getCurrencies(): Observable<Currency[]> {
    return this.http.get<Currency[]>(this.currencyApiUrl);
  }
}
