import { ToastAction } from '@core/services/toast.service';
import { LookupWarnings } from './lookup-warnings';

describe('LookupWarnings', () => {
  const RETRY = expect.objectContaining({ label: 'Retry' });
  let ready: boolean;
  const error = vi.fn<(summary: string, detail?: string, action?: ToastAction) => void>();
  const reload = vi.fn<() => void>();
  const reloadTags = vi.fn<() => void>();
  let warnings: LookupWarnings;

  beforeEach(() => {
    ready = false;
    [error, reload, reloadTags].forEach((mock) => mock.mockReset());
    warnings = new LookupWarnings({ error }, () => ready);
  });

  it('should hold a warning while the list has not loaded', () => {
    warnings.fail('Failed to load categories', reload);

    expect(error).not.toHaveBeenCalled();
  });

  it('should show a held warning once when the list loads', () => {
    warnings.fail('Failed to load categories', reload);
    ready = true;

    warnings.flush();
    warnings.flush();

    expect(error).toHaveBeenCalledExactlyOnceWith('Failed to load categories', undefined, RETRY);
  });

  it('should warn at once when the list had already loaded', () => {
    ready = true;

    warnings.fail('Failed to load categories', reload);

    expect(error).toHaveBeenCalledExactlyOnceWith('Failed to load categories', undefined, RETRY);
  });

  it('should reload only what failed, and only once', () => {
    warnings.fail('Failed to load categories', reload);

    warnings.retry();
    warnings.retry();

    expect(reload).toHaveBeenCalledTimes(1);
    expect(error).not.toHaveBeenCalled();
  });

  it('should not reload what has loaded since', () => {
    warnings.fail('Failed to load categories', reload);
    warnings.fail('Failed to load tags', reloadTags);

    warnings.loaded('Failed to load categories');
    warnings.retry();

    expect(reload).not.toHaveBeenCalled();
    expect(reloadTags).toHaveBeenCalledTimes(1);
  });

  it('should reload everything that failed from any one message', () => {
    ready = true;
    warnings.fail('Failed to load categories', reload);
    warnings.fail('Failed to load tags', reloadTags);

    const [first, second] = error.mock.calls.map(([, , action]) => action!);
    first.run();
    second.run();

    expect(reload).toHaveBeenCalledTimes(1);
    expect(reloadTags).toHaveBeenCalledTimes(1);
  });
});
