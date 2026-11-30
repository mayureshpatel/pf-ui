import { TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { environment } from '@env';
import { SKIP_GENERIC_ERROR_TOAST } from '@core/auth/error.interceptor';
import {
  MerchantRuleChangePreview,
  MerchantRuleDraft,
  MerchantRuleMatchPreview,
} from '@models/merchant-rule.model';
import { MerchantRuleApiService } from './merchant-rule-api.service';

describe('MerchantRuleApiService', () => {
  let service: MerchantRuleApiService;
  let httpMock: HttpTestingController;
  const apiUrl = `${environment.apiUrl}/merchant-rules`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [MerchantRuleApiService, provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(MerchantRuleApiService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('should list rules without the generic error toast', () => {
    service.getRules().subscribe();

    const req = httpMock.expectOne(apiUrl);
    expect(req.request.method).toBe('GET');
    expect(req.request.context.get(SKIP_GENERIC_ERROR_TOAST)).toBe(true);
    req.flush([]);
  });

  it("should list one merchant's rules, with counts and losses, without the generic error toast", () => {
    service.getRulesForMerchant(10).subscribe();

    const req = httpMock.expectOne((r) => r.url === apiUrl && r.params.get('merchantId') === '10');
    expect(req.request.method).toBe('GET');
    expect(req.request.context.get(SKIP_GENERIC_ERROR_TOAST)).toBe(true);
    req.flush([]);
  });

  it('should create a rule exactly as given, with no user id, and return its id', () => {
    let id = 0;

    service
      .createRule({ keywords: ['kroger'], merchantId: 5, priority: 2 })
      .subscribe((value) => (id = value));

    const req = httpMock.expectOne(apiUrl);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ keywords: ['kroger'], merchantId: 5, priority: 2 });
    expect(req.request.body.userId).toBeUndefined();
    expect(req.request.context.get(SKIP_GENERIC_ERROR_TOAST)).toBe(true);
    req.flush(31);
    expect(id).toBe(31);
  });

  it('should update a rule with a PUT carrying its id', () => {
    let changed = 0;

    service
      .updateRule({ id: 9, keywords: ['kroger'], merchantId: 5, priority: 2 })
      .subscribe((value) => (changed = value));

    const req = httpMock.expectOne(apiUrl);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ id: 9, keywords: ['kroger'], merchantId: 5, priority: 2 });
    expect(req.request.context.get(SKIP_GENERIC_ERROR_TOAST)).toBe(true);
    req.flush(1);
    expect(changed).toBe(1);
  });

  it('should delete a rule by id', () => {
    service.deleteRule(9).subscribe();

    const req = httpMock.expectOne(`${apiUrl}/9`);
    expect(req.request.method).toBe('DELETE');
    expect(req.request.context.get(SKIP_GENERIC_ERROR_TOAST)).toBe(true);
    req.flush(null);
  });

  it('should list the changes applying the rules would make', () => {
    let result: MerchantRuleChangePreview[] = [];
    const changes = [{ transactionId: 1, description: 'KROGER' }] as MerchantRuleChangePreview[];

    service.previewApply().subscribe((value) => (result = value));

    const req = httpMock.expectOne(`${apiUrl}/preview`);
    expect(req.request.method).toBe('GET');
    expect(req.request.context.get(SKIP_GENERIC_ERROR_TOAST)).toBe(true);
    req.flush(changes);
    expect(result).toEqual(changes);
  });

  it('should apply the rules and return how many transactions changed', () => {
    let changed = -1;

    service.applyRules().subscribe((value) => (changed = value));

    const req = httpMock.expectOne(`${apiUrl}/apply`);
    expect(req.request.method).toBe('POST');
    expect(req.request.context.get(SKIP_GENERIC_ERROR_TOAST)).toBe(true);
    req.flush(12);
    expect(changed).toBe(12);
  });

  it('should ask which descriptions the merchant already covers, without the generic error toast', () => {
    let coveredDescriptions: string[] = [];

    service
      .coverage(10, ['KROGER #431'])
      .subscribe((c) => (coveredDescriptions = c.coveredDescriptions));

    const req = httpMock.expectOne(`${apiUrl}/coverage`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ merchantId: 10, descriptions: ['KROGER #431'] });
    expect(req.request.context.get(SKIP_GENERIC_ERROR_TOAST)).toBe(true);
    req.flush({ merchantId: 10, coveredDescriptions: ['KROGER #431'], rules: [] });
    expect(coveredDescriptions).toEqual(['KROGER #431']);
  });

  describe('previewMatches', () => {
    const draft: MerchantRuleDraft = {
      ruleId: null,
      keywords: ['kroger', '431'],
      matchType: 'AND',
      priority: 3,
      minAmount: 5,
      maxAmount: null,
      merchantId: 6,
    };
    const preview = {
      targetMerchantName: 'Kroger',
      totalMatches: 0,
      willAssignCount: 0,
      losesToOtherRuleCount: 0,
      alreadyHasMerchantCount: 0,
      linkedCount: 0,
      truncated: false,
      rows: [],
    } as MerchantRuleMatchPreview;

    it('should post the draft to merchant-rules/match-preview and return the preview', () => {
      let result: MerchantRuleMatchPreview | undefined;

      service.previewMatches(draft).subscribe((value) => (result = value));

      const req = httpMock.expectOne(`${apiUrl}/match-preview`);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({
        ruleId: null,
        keywords: ['kroger', '431'],
        matchType: 'AND',
        priority: 3,
        minAmount: 5,
        maxAmount: null,
        merchantId: 6,
      });
      expect(req.request.context.get(SKIP_GENERIC_ERROR_TOAST)).toBe(true);
      req.flush(preview);
      expect(result).toEqual(preview);
    });

    it("should send the edited rule's id and a null merchant until one is chosen", () => {
      service.previewMatches({ ...draft, ruleId: 12, merchantId: null }).subscribe();

      const req = httpMock.expectOne(`${apiUrl}/match-preview`);
      expect(req.request.body.ruleId).toBe(12);
      expect(req.request.body.merchantId).toBeNull();
      req.flush(preview);
    });
  });

  it('should create a merchant rule and apply it to the chosen transactions (PF-932)', () => {
    const reply = {
      ruleId: 7,
      merchantId: 5,
      changes: [{ transactionId: 1, previousMerchantId: null }],
    };
    let result: unknown;

    service
      .createAndApply({
        rule: { merchantId: 5, keywords: ['kroger'] },
        transactionIds: [1, 2],
      })
      .subscribe((r) => (result = r));

    const req = httpMock.expectOne(`${apiUrl}/create-and-apply`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      rule: { merchantId: 5, keywords: ['kroger'] },
      transactionIds: [1, 2],
    });
    expect(req.request.context.get(SKIP_GENERIC_ERROR_TOAST)).toBe(true);
    req.flush(reply);
    expect(result).toEqual(reply);
  });

  it('should send a new merchant name instead of an id when the merchant is to be created (PF-933)', () => {
    service
      .createAndApply({
        rule: { newMerchantName: 'Brand New', keywords: ['x'] },
        transactionIds: [1],
      })
      .subscribe();

    const req = httpMock.expectOne(`${apiUrl}/create-and-apply`);
    expect(req.request.body.rule).toEqual({ newMerchantName: 'Brand New', keywords: ['x'] });
    req.flush({ ruleId: 1, merchantId: 9, changes: [] });
  });
});
