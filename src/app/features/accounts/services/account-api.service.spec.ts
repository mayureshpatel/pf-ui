import { TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { environment } from '@env';
import { SKIP_GENERIC_ERROR_TOAST, SKIP_TOAST_OPTIONS } from '@core/auth/error-toast';
import { AccountApiService } from './account-api.service';
import {
  Account,
  AccountCreateRequest,
  AccountReconcileRequest,
  AccountType,
  AccountUpdateRequest,
  AccountSnapshot,
  BalanceEntryRequest,
} from '@models/account.model';

describe('AccountApiService', () => {
  let service: AccountApiService;
  let httpMock: HttpTestingController;
  const apiUrl = `${environment.apiUrl}/accounts`;
  const accountTypeApiUrl = `${environment.apiUrl}/account-types`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [AccountApiService, provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(AccountApiService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('getAccounts', () => {
    it('should return an Observable<Account[]>', () => {
      const mockAccounts = [{ id: 1, name: 'Test Account' }] as Account[];

      service.getAccounts().subscribe((accounts) => {
        expect(accounts.length).toBe(1);
        expect(accounts).toEqual(mockAccounts);
      });

      const req = httpMock.expectOne(apiUrl);
      expect(req.request.method).toBe('GET');
      req.flush(mockAccounts);
    });

    it('should keep the generic toast off only when asked', () => {
      service.getAccounts().subscribe();
      const plain = httpMock.expectOne(apiUrl);
      expect(plain.request.context.get(SKIP_GENERIC_ERROR_TOAST)).toBe(false);
      plain.flush([]);

      service.getAccounts(SKIP_TOAST_OPTIONS).subscribe();
      const skipped = httpMock.expectOne(apiUrl);
      expect(skipped.request.context.get(SKIP_GENERIC_ERROR_TOAST)).toBe(true);
      skipped.flush([]);
    });
  });

  describe('create', () => {
    it('should POST a new account and return ID', () => {
      const createReq: AccountCreateRequest = {
        name: 'New Account',
        type: 'CHECKING',
        startingBalance: 100,
        currencyCode: 'USD',
        bankName: 'STANDARD',
      };

      service.create(createReq).subscribe((id) => {
        expect(id).toBe(1);
      });

      const req = httpMock.expectOne(apiUrl);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual(createReq);
      req.flush(1);
    });
  });

  describe('update', () => {
    it('should PUT an existing account and return ID', () => {
      const updateReq: AccountUpdateRequest = {
        id: 1,
        name: 'Updated Account',
        type: 'SAVINGS',
        currencyCode: 'USD',
        bankName: 'STANDARD',
        version: 1,
      };

      service.update(updateReq).subscribe((id) => {
        expect(id).toBe(1);
      });

      const req = httpMock.expectOne(apiUrl);
      expect(req.request.method).toBe('PUT');
      expect(req.request.body).toEqual(updateReq);
      req.flush(1);
    });
  });

  describe('reconcile', () => {
    it('should POST reconcile data and return ID', () => {
      const reconcileReq: AccountReconcileRequest = {
        accountId: 1,
        newBalance: 500,
        version: 1,
      };

      service.reconcile(reconcileReq).subscribe((id) => {
        expect(id).toBe(1);
      });

      const req = httpMock.expectOne(`${apiUrl}/reconcile`);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual(reconcileReq);
      expect(req.request.context.get(SKIP_GENERIC_ERROR_TOAST)).toBe(true);
      req.flush(1);
    });
  });

  describe('delete', () => {
    it('should DELETE an account by id', () => {
      const accountId = 1;

      service.delete(accountId).subscribe();

      const req = httpMock.expectOne(`${apiUrl}/${accountId}`);
      expect(req.request.method).toBe('DELETE');
      req.flush(null);
    });
  });

  describe('getAccountTypes', () => {
    it('should return an Observable<AccountType[]>', () => {
      const mockTypes = [{ code: 'CHECKING', label: 'Checking' }] as AccountType[];

      service.getAccountTypes().subscribe((types) => {
        expect(types.length).toBe(1);
        expect(types).toEqual(mockTypes);
      });

      const req = httpMock.expectOne(accountTypeApiUrl);
      expect(req.request.method).toBe('GET');
      req.flush(mockTypes);
    });
  });

  describe('recordBalance', () => {
    it('should POST the balance entry to /accounts/balance and return the snapshot id', () => {
      const request: BalanceEntryRequest = {
        accountId: 7,
        balance: 1234.5,
        asOfDate: '2026-11-11',
        version: 3,
      };
      let result: number | undefined;

      service.recordBalance(request).subscribe((id) => (result = id));

      const req = httpMock.expectOne(`${apiUrl}/balance`);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual(request);
      req.flush(55);
      expect(result).toBe(55);
    });
  });

  describe('getBalanceHistory', () => {
    it('should GET the account balance history', () => {
      const history = [{ id: 1, snapshotDate: '2026-11-11', balance: 10 }] as AccountSnapshot[];
      let result: AccountSnapshot[] | undefined;

      service.getBalanceHistory(7).subscribe((h) => (result = h));

      const req = httpMock.expectOne(`${apiUrl}/7/balance-history`);
      expect(req.request.method).toBe('GET');
      expect(req.request.context.get(SKIP_GENERIC_ERROR_TOAST)).toBe(true);
      req.flush(history);
      expect(result).toEqual(history);
    });
  });
});
