import { ToastAction } from '@core/services/toast.service';
import { LoadedView } from './loaded-view';

describe('LoadedView', () => {
  const error = vi.fn<(summary: string, detail?: string, action?: ToastAction) => void>();
  const retry = vi.fn<() => void>();
  let view: LoadedView;

  beforeEach(() => {
    error.mockReset();
    retry.mockReset();
    view = new LoadedView({ error });
  });

  it('should have nothing to keep when the first load fails', () => {
    expect(view.keepAfterFailure('June', retry)).toBe(false);
    expect(error).not.toHaveBeenCalled();
  });

  it('should keep the view that is shown and offer a retry', () => {
    view.loaded('June');

    expect(view.keepAfterFailure('June', retry)).toBe(true);
    error.mock.calls[0][2]!.run();

    expect(error).toHaveBeenCalledExactlyOnceWith(
      "Couldn't refresh",
      'Showing what was loaded before.',
      expect.objectContaining({ label: 'Retry' }),
    );
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('should not keep another view, or come back to one that was cleared', () => {
    view.loaded('June');

    expect(view.keepAfterFailure('July', retry)).toBe(false);
    expect(view.keepAfterFailure('June', retry)).toBe(false);
    expect(error).not.toHaveBeenCalled();
  });
});
