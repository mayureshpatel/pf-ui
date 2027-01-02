import { Merchant } from '@models/merchant.model';

export const NEW_MERCHANT_ID = -1;

export function merchantOptions(
  merchants: Merchant[],
  typed: string,
  allowCreate: boolean,
): Merchant[] {
  const name: string = typed.trim();
  const exists: boolean = merchants.some(
    (m: Merchant): boolean => m.name.trim().toLowerCase() === name.toLowerCase(),
  );
  if (!allowCreate || !name || exists) return merchants;
  return [...merchants, { id: NEW_MERCHANT_ID, name } as Merchant];
}
