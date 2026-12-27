import { formatScanSheetDate } from './scan-sheet-date.util';

describe('formatScanSheetDate', () => {
  it('formats the Nova Poshta date without applying a time zone', () => {
    expect(formatScanSheetDate('2026-12-12 15:07:14')).toBe('12.12.2026, 15:07');
  });

  it('keeps an unexpected value as is', () => {
    expect(formatScanSheetDate('unknown')).toBe('unknown');
  });
});
