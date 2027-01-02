import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { markErrorShown } from '@core/auth/error-toast';
import { AppErrorHandler } from './app-error-handler';
import { ToastService } from './toast.service';

describe('AppErrorHandler', () => {
  const error = vi.fn();
  let log: ReturnType<typeof vi.spyOn>;
  let handler: AppErrorHandler;

  beforeEach(() => {
    vi.useFakeTimers();
    error.mockReset();
    log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    TestBed.configureTestingModule({
      providers: [AppErrorHandler, { provide: ToastService, useValue: { error } }],
    });
    handler = TestBed.inject(AppErrorHandler);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('should log an unexpected error once and show one message', () => {
    const problem = new Error('boom');

    handler.handleError(problem);

    expect(log).toHaveBeenCalledExactlyOnceWith(problem);
    expect(error).toHaveBeenCalledExactlyOnceWith('Something went wrong', 'Please try again.');
  });

  it('should not pile up messages when errors repeat, and show one again later', () => {
    handler.handleError(new Error('first'));
    handler.handleError(new Error('second'));
    expect(error).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(10_000);
    handler.handleError(new Error('third'));

    expect(error).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledTimes(3);
  });

  it('should not show a failed request a second time', () => {
    const failed = new HttpErrorResponse({ status: 500 });
    markErrorShown(failed);

    handler.handleError(failed);

    expect(error).not.toHaveBeenCalled();
  });

  it('should show a failed request that nothing else handled, and log only its status', () => {
    handler.handleError(
      new HttpErrorResponse({
        status: 500,
        url: '/api/v1/transactions?search=rent',
        error: { detail: 'Rent 1200' },
      }),
    );

    expect(error).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledExactlyOnceWith('Unhandled request failure, status 500');
  });

  it('should ignore the harmless resize notice browsers report as an error', () => {
    const cause = new ErrorEvent('error', {
      message: 'ResizeObserver loop completed with undelivered notifications.',
    });

    handler.handleError(new Error('An ErrorEvent with no error occurred.', { cause }));

    expect(log).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });
});
