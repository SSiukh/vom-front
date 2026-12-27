const SCAN_SHEET_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}:\d{2})/;

export function formatScanSheetDate(value: string): string {
  const match = SCAN_SHEET_DATE_PATTERN.exec(value);
  return match ? `${match[3]}.${match[2]}.${match[1]}, ${match[4]}` : value;
}
