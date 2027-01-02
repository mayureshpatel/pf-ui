import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AuthService } from '@core/auth/auth.service';
import { SKIP_GENERIC_ERROR_TOAST, SKIP_TOAST_OPTIONS } from '@core/auth/error-toast';
import { TagApiService } from './tag-api.service';

describe('TagApiService', () => {
  let service: TagApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { user: () => ({ id: 1 }) } },
      ],
    });
    service = TestBed.inject(TagApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const skips = (): boolean => {
    const req = http.expectOne(() => true);
    const skipped = req.request.context.get(SKIP_GENERIC_ERROR_TOAST);
    req.flush(null);
    return skipped;
  };

  it('should keep the generic toast off for a create and an update', () => {
    service.createTag({ name: 'A', color: '#3b82f6', userId: 1 } as never).subscribe();
    expect(skips()).toBe(true);
    service.updateTag({ id: 1, name: 'A', color: '#3b82f6' } as never).subscribe();
    expect(skips()).toBe(true);
  });

  it('should keep the generic toast off for a load only when asked', () => {
    service.getTags().subscribe();
    expect(skips()).toBe(false);
    service.getTags(SKIP_TOAST_OPTIONS).subscribe();
    expect(skips()).toBe(true);
  });
});
