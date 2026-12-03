import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AuthService } from '@core/auth/auth.service';
import { SKIP_GENERIC_ERROR_TOAST } from '@core/auth/error.interceptor';
import { BudgetApiService } from './budget-api.service';

describe('BudgetApiService', () => {
  let service: BudgetApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { user: () => ({ id: 1 }) } },
      ],
    });
    service = TestBed.inject(BudgetApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('should keep the generic toast off for the budget list so the page error is the only alert', () => {
    service.getBudgets(5, 2026).subscribe();

    const req = http.expectOne((r) => r.method === 'GET');
    req.flush([]);

    expect(req.request.context.get(SKIP_GENERIC_ERROR_TOAST)).toBe(true);
  });
});
