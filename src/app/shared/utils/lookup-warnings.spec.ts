import { LookupWarnings } from './lookup-warnings';

describe('LookupWarnings', () => {
  let ready: boolean;
  const warn = vi.fn<(message: string) => void>();
  const reload = vi.fn<() => void>();
  let warnings: LookupWarnings;

  beforeEach(() => {
    ready = false;
    warn.mockReset();
    reload.mockReset();
    warnings = new LookupWarnings(warn, () => ready);
  });

  it('should hold a warning while the list has not loaded', () => {
    warnings.fail('Failed to load categories', reload);

    expect(warn).not.toHaveBeenCalled();
  });

  it('should show a held warning once when the list loads', () => {
    warnings.fail('Failed to load categories', reload);
    ready = true;

    warnings.flush();
    warnings.flush();

    expect(warn).toHaveBeenCalledExactlyOnceWith('Failed to load categories');
  });

  it('should warn at once when the list had already loaded', () => {
    ready = true;

    warnings.fail('Failed to load categories', reload);

    expect(warn).toHaveBeenCalledExactlyOnceWith('Failed to load categories');
  });

  it('should reload only the lookups whose warning is still held', () => {
    warnings.fail('Failed to load categories', reload);

    warnings.retry();
    warnings.retry();

    expect(reload).toHaveBeenCalledTimes(1);
    expect(warn).not.toHaveBeenCalled();
  });
});
