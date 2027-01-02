import { HttpErrorResponse } from '@angular/common/http';
import { ErrorHandler, inject, Injectable } from '@angular/core';
import { wasErrorShown } from '@core/auth/error-toast';
import { ToastService } from './toast.service';

const MESSAGE_GAP_MS = 8000;

@Injectable()
export class AppErrorHandler implements ErrorHandler {
  private readonly toast: ToastService = inject(ToastService);
  private lastShownAt = -MESSAGE_GAP_MS;

  handleError(error: unknown): void {
    if (isResizeNotice(error)) return;
    const failedRequest: boolean = error instanceof HttpErrorResponse;
    if (failedRequest && wasErrorShown(error as HttpErrorResponse)) return;
    this.log(
      failedRequest
        ? `Unhandled request failure, status ${(error as HttpErrorResponse).status}`
        : error,
    );
    if (Date.now() - this.lastShownAt < MESSAGE_GAP_MS) return;
    this.lastShownAt = Date.now();
    this.toast.error('Something went wrong', 'Please try again.');
  }

  private log(entry: unknown): void {
    // eslint-disable-next-line no-console
    console.error(entry);
  }
}

function isResizeNotice(error: unknown): boolean {
  const cause: unknown = error instanceof Error ? error.cause : null;
  return cause instanceof ErrorEvent && cause.message.startsWith('ResizeObserver loop');
}
