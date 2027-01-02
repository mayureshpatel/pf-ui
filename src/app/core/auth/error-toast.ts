import { HttpContext, HttpContextToken } from '@angular/common/http';

export const SKIP_GENERIC_ERROR_TOAST = new HttpContextToken<boolean>((): boolean => false);

export interface RequestOptions {
  context?: HttpContext;
}

export const SKIP_TOAST_OPTIONS = {
  context: new HttpContext().set(SKIP_GENERIC_ERROR_TOAST, true),
};
