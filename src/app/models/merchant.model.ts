import { components, operations } from '../generated/api-types';

export interface Merchant {
  id: number;
  userId: number;
  name: string;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  country: string | null;
  linkCount?: number;
  ruleCount?: number;
  transactionCount?: number;
  similarNames?: string[];
}

export type MerchantListFilter = NonNullable<
  operations['getMerchants']['parameters']['query']['filter']
>;

export interface MerchantCreateRequest {
  userId: number;
  name: string;
  city?: string;
  state?: string;
  postalCode?: string;
  country?: string;
}

export interface MerchantUpdateRequest extends MerchantCreateRequest {
  id: number;
}

export interface MerchantDescriptionLink {
  id: number;
  merchantId: number;
  description: string;
}

export type DescriptionLinkResult = components['schemas']['DescriptionLinkResultDto'];

export type DescriptionLinkUndoResult = components['schemas']['DescriptionLinkUndoResultDto'];

export interface LookAlikeWarning {
  groupName: string;
  words: string[];
  missingWords: string[];
  descriptions: string[];
  merchants: Merchant[];
  nextToGroup: string | null;
}

export interface DescriptionLinkCheck {
  merchantId: number;
  warnings: LookAlikeWarning[];
}

export interface TransactionDescription {
  description: string;
  transactionCount: number;
  merchantId: number | null;
  merchantName: string | null;
}

export interface DescriptionGroup {
  key: string;
  displayName: string;
  variantCount: number;
  transactionCount: number;
  variants: TransactionDescription[];
  similarKeys: string[];
}

export interface DescriptionGroupPage {
  content: DescriptionGroup[];
  page: { size: number; number: number; totalElements: number; totalPages: number };
  unlinkedDescriptionCount: number;
}

export interface MerchantSuggestion {
  name: string;
  merchants: Merchant[];
}
