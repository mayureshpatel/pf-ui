import { HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, inject, Signal, signal, WritableSignal } from '@angular/core';
import { finalize, Observable } from 'rxjs';
import { ToastAction, ToastService } from './toast.service';

export interface PageSaveWarning {
  message: string;
  detail: string;
}

export interface PageSaveOptions<T> {
  success: string | ((result: T) => string | null);
  detail?: string;
  shownOnPage?: (result: T) => boolean;
  action?: (result: T) => ToastAction;
  incomplete?: (result: T) => string | null;
  warning?: (result: T) => PageSaveWarning | null;
  fallback: string;
  reason?: (error: HttpErrorResponse) => string | null;
  onDone?: (result: T) => void;
  onFail?: (error: HttpErrorResponse, message: string) => boolean;
}

export class PageSave {
  private readonly toast: ToastService = inject(ToastService);
  private readonly busy: WritableSignal<boolean> = signal(false);
  private pageOpen = true;

  readonly saving: Signal<boolean> = this.busy.asReadonly();

  constructor() {
    inject(DestroyRef).onDestroy((): void => {
      this.pageOpen = false;
    });
  }

  run<T>(request: () => Observable<T>, options: PageSaveOptions<T>): void {
    if (this.busy()) return;
    this.busy.set(true);
    request()
      .pipe(finalize((): void => this.busy.set(false)))
      .subscribe({
        next: (result: T): void => {
          this.showResult(result, options);
          if (this.pageOpen) options.onDone?.(result);
        },
        error: (error: HttpErrorResponse): void => {
          console.error(options.fallback, error);
          const message: string =
            options.reason?.(error) ?? (error.error?.detail || options.fallback);
          const shownByPage: boolean = this.pageOpen && (options.onFail?.(error, message) ?? false);
          if (!shownByPage) this.toast.error(message);
        },
      });
  }

  private showResult<T>(result: T, options: PageSaveOptions<T>): void {
    const problem: string | null = options.incomplete?.(result) ?? null;
    const warning: PageSaveWarning | null = options.warning?.(result) ?? null;
    const message: string | null =
      typeof options.success === 'string' ? options.success : options.success(result);
    const shownByPage: boolean = this.pageOpen && (options.shownOnPage?.(result) ?? false);
    if (problem !== null) this.toast.error(problem);
    else if (warning !== null) this.toast.warn(warning.message, warning.detail);
    else if (message !== null && !shownByPage) this.showSuccess(message, result, options);
  }

  private showSuccess<T>(message: string, result: T, options: PageSaveOptions<T>): void {
    const { detail, action } = options;
    if (action) this.toast.success(message, detail, action(result));
    else if (detail) this.toast.success(message, detail);
    else this.toast.success(message);
  }
}
