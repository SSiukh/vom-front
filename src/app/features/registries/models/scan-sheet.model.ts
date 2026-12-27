export interface ScanSheet {
  ref: string;
  number: string;
  dateTime: string;
  count: number;
  printed: boolean;
}

export interface CreateScanSheetResult {
  ref: string;
  number: string;
  addedOrderIds: string[];
  failedOrderIds: string[];
  errors: string[];
}

export interface RemoveScanSheetOrdersResult {
  removedOrderIds: string[];
  failedOrderIds: string[];
  errors: string[];
}
