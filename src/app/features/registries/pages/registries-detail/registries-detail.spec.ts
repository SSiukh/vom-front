import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { environment } from '../../../../../environments/environment';
import { RegistriesDetail } from './registries-detail';

describe('RegistriesDetail', () => {
  let fixture: ComponentFixture<RegistriesDetail>;
  let el: HTMLElement;
  let httpMock: HttpTestingController;
  let router: Router;
  const baseUrl = `${environment.apiUrl}/scan-sheets`;
  const listUrl = `${baseUrl}?senderId=s1`;
  const ordersUrl = `${environment.apiUrl}/orders?page=1&pageSize=10&senderId=s1&scanSheetRef=r1`;
  const sheet = {
    ref: 'r1',
    number: '105',
    dateTime: '2026-12-12 15:07:14',
    count: 1,
    printed: true,
  };
  const order = {
    id: 'o1',
    npWaybillNumber: '999',
    createdAt: '2026-12-12T10:00:00.000Z',
    recipient: { lastName: 'Коваленко', firstName: 'Ірина', middleName: null, phone: '1' },
    totalAmount: 100,
  };
  const click = (selector: string) => {
    (el.querySelector(selector) as HTMLElement).click();
    fixture.detectChanges();
  };
  const flushRegistry = (orders: unknown[], sheets: unknown[] = [sheet]) => {
    httpMock.expectOne(listUrl).flush(sheets);
    httpMock.expectOne(ordersUrl).flush({ items: orders, total: orders.length });
    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [RegistriesDetail],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap({ ref: 'r1' }),
              queryParamMap: convertToParamMap({ senderId: 's1' }),
            },
          },
        },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(RegistriesDetail);
    fixture.detectChanges();
    el = fixture.nativeElement as HTMLElement;
  });

  afterEach(() => httpMock.verify());

  it('shows the registry with its orders', () => {
    flushRegistry([order]);

    expect(el.querySelector('.page-title')?.textContent).toContain('№105');
    expect(el.querySelector('tbody tr')?.textContent).toContain('999');
    expect(el.querySelector('.warning-banner')).toBeNull();
  });

  it('reports a missing registry and disables its actions', () => {
    flushRegistry([], []);

    expect(el.querySelector('.registry-missing')).not.toBeNull();
    expect((el.querySelector('.registry-pdf') as HTMLButtonElement).disabled).toBe(true);
    expect((el.querySelector('.registry-disband') as HTMLButtonElement).disabled).toBe(true);
  });

  it('warns when the parcel count differs from Nova Poshta', () => {
    flushRegistry([]);

    expect(el.querySelector('.warning-banner')).not.toBeNull();
  });

  it('removes a parcel, shows rejections and reloads', () => {
    flushRegistry([order]);

    click('.registry-remove');
    click('.dialog-actions .btn-destructive');
    const request = httpMock.expectOne(`${baseUrl}/r1/documents`);
    expect(request.request.body).toEqual({ senderId: 's1', orderIds: ['o1'] });
    request.flush({ removedOrderIds: [], failedOrderIds: ['o1'], errors: ['Відмова'] });
    flushRegistry([order]);

    expect(el.querySelector('.error-text')?.textContent).toContain('Відмова');
  });

  it('disbands the registry and returns to the list', () => {
    flushRegistry([order]);

    click('.registry-disband');
    click('.dialog-actions .btn-destructive');
    httpMock.expectOne(`${baseUrl}/r1?senderId=s1`).flush(null);

    expect(router.navigate).toHaveBeenCalledWith(['/registries'], {
      queryParams: { senderId: 's1' },
    });
  });

  it('downloads the PDF of a printed registry without asking', () => {
    flushRegistry([order]);

    click('.registry-pdf');

    expect(el.querySelector('.dialog-card')).toBeNull();
    httpMock
      .expectOne(`${baseUrl}/r1/print?senderId=s1`)
      .flush(new Blob(['x']), { status: 429, statusText: 'Too Many Requests' });
  });
});
