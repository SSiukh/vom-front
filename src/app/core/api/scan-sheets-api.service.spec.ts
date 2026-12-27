import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { ScanSheetsApiService } from './scan-sheets-api.service';

describe('ScanSheetsApiService', () => {
  let service: ScanSheetsApiService;
  let httpMock: HttpTestingController;
  const baseUrl = `${environment.apiUrl}/scan-sheets`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(ScanSheetsApiService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('lists the registries of a sender', () => {
    service.list('s1').subscribe();

    const request = httpMock.expectOne(`${baseUrl}?senderId=s1`);
    expect(request.request.method).toBe('GET');
    request.flush([]);
  });

  it('creates a registry from order ids', () => {
    service.create(['a', 'b']).subscribe();

    const request = httpMock.expectOne(baseUrl);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ orderIds: ['a', 'b'] });
    request.flush({});
  });

  it('requests the PDF as a blob', () => {
    service.getPdf('r1', 's1').subscribe();

    const request = httpMock.expectOne(`${baseUrl}/r1/print?senderId=s1`);
    expect(request.request.responseType).toBe('blob');
    request.flush(new Blob(['pdf']));
  });

  it('exposes the JSON message of a failed PDF request', async () => {
    let message: string | undefined;
    service.getPdf('r1', 's1').subscribe({
      error: (error: HttpErrorResponse) => (message = error.error.message),
    });

    httpMock
      .expectOne(`${baseUrl}/r1/print?senderId=s1`)
      .flush(new Blob(['{"message":"Sender not found"}']), {
        status: 400,
        statusText: 'Bad Request',
      });

    await vi.waitFor(() => expect(message).toBe('Sender not found'));
  });

  it('removes orders with a DELETE body', () => {
    service.removeOrders('r1', 's1', ['a']).subscribe();

    const request = httpMock.expectOne(`${baseUrl}/r1/documents`);
    expect(request.request.method).toBe('DELETE');
    expect(request.request.body).toEqual({ senderId: 's1', orderIds: ['a'] });
    request.flush({});
  });

  it('deletes a registry', () => {
    service.delete('r1', 's1').subscribe();

    const request = httpMock.expectOne(`${baseUrl}/r1?senderId=s1`);
    expect(request.request.method).toBe('DELETE');
    request.flush(null);
  });
});
