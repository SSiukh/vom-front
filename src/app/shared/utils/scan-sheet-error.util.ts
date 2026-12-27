import { HttpErrorResponse } from '@angular/common/http';
import type { ApiError } from '../models/api-error.model';

export function scanSheetErrorMessage(error: unknown, fallback: string): string {
  if (!(error instanceof HttpErrorResponse)) {
    return fallback;
  }
  if (error.status === 429) {
    return 'Забагато спроб — спробуйте пізніше';
  }
  if (error.status === 502) {
    return `${fallback}: Нова Пошта не відповіла як слід, спробуйте пізніше`;
  }
  const message = (error.error as Partial<ApiError> | null)?.message;
  if (error.status === 400 && message) {
    return `${fallback}: ${Array.isArray(message) ? message.join(', ') : message}`;
  }
  return fallback;
}
