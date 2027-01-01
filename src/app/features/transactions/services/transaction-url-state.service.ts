import { Injectable } from '@angular/core';
import { Params } from '@angular/router';
import { TransactionFilter, TransactionState, TransactionType } from '@models/transaction.model';
import { fromLocalDateString, toLocalDateString } from '@shared/utils/transaction.utils';

const parseUrlDate = (value: string): Date =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) ? fromLocalDateString(value) : new Date(value);

const parseUrlAmount = (value: string | undefined): number | undefined => {
  const amount: number = value ? Number(value) : NaN;
  return Number.isFinite(amount) ? amount : undefined;
};

@Injectable({
  providedIn: 'root',
})
export class TransactionUrlStateService {
  hydrateFromParams(params: Params): TransactionState {
    const filter: TransactionFilter = {
      accountId: params['accountId'] ? Number(params['accountId']) : undefined,
      type: (params['type'] as TransactionType) || undefined,
      description: params['description'] || undefined,
      merchant: params['merchant'] || undefined,
      categoryName: params['categoryName'] || undefined,
      categoryId: params['categoryId'] ? Number(params['categoryId']) : undefined,
      minAmount: parseUrlAmount(params['minAmount']),
      maxAmount: parseUrlAmount(params['maxAmount']),
      startDate: params['startDate'] ? parseUrlDate(params['startDate']) : undefined,
      endDate: params['endDate'] ? parseUrlDate(params['endDate']) : undefined,
      tagId: params['tagId'] ? Number(params['tagId']) : undefined,
    };

    const page: number = params['page'] ? Number(params['page']) : 0;
    const size: number = params['size'] ? Number(params['size']) : 20;
    const sort: string = params['sort'] || 'date,desc';

    return { filter, page, size, sort };
  }

  buildQueryParams(state: TransactionState): Params {
    const queryParams: Params = {};
    const { filter, page, size, sort } = state;

    if (filter.accountId) queryParams['accountId'] = filter.accountId;
    if (filter.type) queryParams['type'] = filter.type;
    if (filter.description) queryParams['description'] = filter.description;
    if (filter.merchant) queryParams['merchant'] = filter.merchant;
    if (filter.categoryName) queryParams['categoryName'] = filter.categoryName;
    if (filter.categoryId) queryParams['categoryId'] = filter.categoryId;
    if (filter.minAmount !== undefined) queryParams['minAmount'] = filter.minAmount;
    if (filter.maxAmount !== undefined) queryParams['maxAmount'] = filter.maxAmount;
    if (filter.startDate) queryParams['startDate'] = toLocalDateString(filter.startDate);
    if (filter.endDate) queryParams['endDate'] = toLocalDateString(filter.endDate);
    if (filter.tagId) queryParams['tagId'] = filter.tagId;
    if (!filter.startDate && !filter.endDate) queryParams['period'] = 'all';

    if (page > 0) queryParams['page'] = page;
    if (size !== 20) queryParams['size'] = size;
    if (sort !== 'date,desc') queryParams['sort'] = sort;

    return queryParams;
  }
}
