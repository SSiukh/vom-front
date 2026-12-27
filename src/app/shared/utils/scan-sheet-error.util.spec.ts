import { HttpErrorResponse } from '@angular/common/http';
import { scanSheetErrorMessage } from './scan-sheet-error.util';

describe('scanSheetErrorMessage', () => {
  const failure = (status: number, error?: unknown) => new HttpErrorResponse({ status, error });

  it('explains throttling and print failures', () => {
    expect(scanSheetErrorMessage(failure(429), 'X')).toBe('Забагато спроб — спробуйте пізніше');
    expect(scanSheetErrorMessage(failure(502), 'X')).toContain('Нова Пошта');
  });

  it('appends the backend message of a 400', () => {
    expect(scanSheetErrorMessage(failure(400, { message: 'bad' }), 'X')).toBe('X: bad');
    expect(scanSheetErrorMessage(failure(400, { message: ['a', 'b'] }), 'X')).toBe('X: a, b');
  });

  it('falls back otherwise', () => {
    expect(scanSheetErrorMessage(failure(500), 'X')).toBe('X');
    expect(scanSheetErrorMessage(failure(400, new Blob()), 'X')).toBe('X');
    expect(scanSheetErrorMessage(new Error('x'), 'X')).toBe('X');
  });
});
