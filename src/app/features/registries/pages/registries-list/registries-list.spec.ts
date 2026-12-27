import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { environment } from '../../../../../environments/environment';
import { RegistriesList } from './registries-list';

describe('RegistriesList', () => {
  let fixture: ComponentFixture<RegistriesList>;
  let el: HTMLElement;
  let httpMock: HttpTestingController;
  let router: Router;
  const baseUrl = `${environment.apiUrl}/scan-sheets`;
  const sendersUrl = `${environment.apiUrl}/senders?page=1&pageSize=100`;
  const sender = (id: string, isActive: boolean) => ({
    id,
    fullName: `Відправник ${id}`,
    isActive,
  });
  const sheet = (overrides: Partial<Record<string, unknown>> = {}) => ({
    ref: 'r1',
    number: '105',
    dateTime: '2026-12-12 15:07:14',
    count: 2,
    printed: false,
    ...overrides,
  });
  const click = (selector: string) => {
    (el.querySelector(selector) as HTMLElement).click();
    fixture.detectChanges();
  };

  const create = (sheets: unknown[]) => {
    TestBed.configureTestingModule({
      imports: [RegistriesList],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap({}) } },
        },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(RegistriesList);
    fixture.detectChanges();
    el = fixture.nativeElement as HTMLElement;
    httpMock
      .expectOne(sendersUrl)
      .flush({ items: [sender('s1', false), sender('s2', true)], total: 2 });
    httpMock.expectOne(`${baseUrl}?senderId=s2`).flush(sheets);
    fixture.detectChanges();
  };

  afterEach(() => httpMock.verify());

  it('opens the tab of the active sender and lists its registries', () => {
    create([sheet()]);

    expect(el.querySelector('.segmented-control__item--active')?.textContent).toContain('s2');
    expect(el.querySelector('tbody tr')?.textContent).toContain('12.12.2026, 15:07');
  });

  it('loads another sender on tab change', () => {
    create([]);

    click('.segmented-control__item');

    httpMock.expectOne(`${baseUrl}?senderId=s1`).flush([]);
  });

  it('opens the detail page of a registry', () => {
    create([sheet()]);

    click('tbody tr');

    expect(router.navigate).toHaveBeenCalledWith(['/registries', 'r1'], {
      queryParams: { senderId: 's2' },
    });
  });

  it('warns before the first PDF download', async () => {
    create([sheet()]);

    click('.registry-pdf');
    expect(el.querySelector('.dialog-card')).not.toBeNull();
    click('.dialog-actions .btn-destructive');

    httpMock
      .expectOne(`${baseUrl}/r1/print?senderId=s2`)
      .flush(new Blob(['x']), { status: 502, statusText: 'Bad Gateway' });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector('.error-text')?.textContent).toContain('Нова Пошта');
    });
  });

  it('disbands a registry after confirmation and reloads', () => {
    create([sheet()]);

    click('.registry-disband');
    click('.dialog-actions .btn-destructive');
    httpMock.expectOne(`${baseUrl}/r1?senderId=s2`).flush(null);
    httpMock.expectOne(`${baseUrl}?senderId=s2`).flush([]);
    fixture.detectChanges();

    expect(el.querySelector('.empty-state__title')?.textContent).toContain('Реєстрів немає');
  });
});
