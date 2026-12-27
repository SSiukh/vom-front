import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { catchError, from, switchMap, throwError, type Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import type {
  CreateScanSheetResult,
  RemoveScanSheetOrdersResult,
  ScanSheet,
} from '../../features/registries/models/scan-sheet.model';

@Injectable({ providedIn: 'root' })
export class ScanSheetsApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/scan-sheets`;

  list(senderId: string): Observable<ScanSheet[]> {
    return this.http.get<ScanSheet[]>(this.baseUrl, { params: this.senderParams(senderId) });
  }

  create(orderIds: string[]): Observable<CreateScanSheetResult> {
    return this.http.post<CreateScanSheetResult>(this.baseUrl, { orderIds });
  }

  getPdf(ref: string, senderId: string): Observable<Blob> {
    return this.http
      .get(`${this.sheetUrl(ref)}/print`, {
        params: this.senderParams(senderId),
        responseType: 'blob',
      })
      .pipe(catchError((error: unknown) => this.rethrowWithJsonBody(error)));
  }

  removeOrders(
    ref: string,
    senderId: string,
    orderIds: string[],
  ): Observable<RemoveScanSheetOrdersResult> {
    return this.http.delete<RemoveScanSheetOrdersResult>(`${this.sheetUrl(ref)}/documents`, {
      body: { senderId, orderIds },
    });
  }

  delete(ref: string, senderId: string): Observable<void> {
    return this.http.delete<void>(this.sheetUrl(ref), {
      params: this.senderParams(senderId),
    });
  }

  private sheetUrl(ref: string): string {
    return `${this.baseUrl}/${encodeURIComponent(ref)}`;
  }

  private rethrowWithJsonBody(error: unknown): Observable<never> {
    if (!(error instanceof HttpErrorResponse && error.error instanceof Blob)) {
      return throwError(() => error);
    }
    const { status, statusText, headers } = error;
    const url = error.url ?? undefined;
    return from(error.error.text()).pipe(
      switchMap((text) =>
        throwError(
          () =>
            new HttpErrorResponse({
              error: this.parseJson(text),
              status,
              statusText,
              headers,
              url,
            }),
        ),
      ),
    );
  }

  private parseJson(text: string): unknown {
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  }

  private senderParams(senderId: string): HttpParams {
    return new HttpParams().set('senderId', senderId);
  }
}
