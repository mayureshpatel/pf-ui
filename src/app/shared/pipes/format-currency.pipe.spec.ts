import { describe, it, expect } from 'vitest';
import { FormatCurrencyPipe } from './format-currency.pipe';

describe('FormatCurrencyPipe', () => {
  const pipe = new FormatCurrencyPipe();

  it('should format a positive number as USD with cents by default', () => {
    const result = pipe.transform(1234567.89);

    expect(result).toBe('$1,234,567.89');
  });

  it('should omit cents when showCents is false', () => {
    const result = pipe.transform(1234567.89, false);

    expect(result).toBe('$1,234,568');
  });

  it('should format 0 for null, matching pre-existing callers that never pass a currencyCode (PF-284)', () => {
    const result = pipe.transform(null);

    expect(result).toBe('$0.00');
  });

  it('should format 0 for undefined', () => {
    const result = pipe.transform(undefined);

    expect(result).toBe('$0.00');
  });

  it('should format in a dynamic currency code when one is passed (PF-284)', () => {
    const result = pipe.transform(1234.5, true, 'EUR');

    expect(result).toBe('€1,234.50');
  });

  it("should format a null value in the requested currency, not hardcode '$0.00' (PF-284 regression guard)", () => {
    const result = pipe.transform(null, true, 'EUR');

    expect(result).toBe('€0.00');
  });
});
