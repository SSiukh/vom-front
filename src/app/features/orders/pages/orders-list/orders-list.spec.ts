import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { environment } from '../../../../../environments/environment';
import { DictionariesService } from '../../../../core/dictionaries/dictionaries.service';
import { OrdersList } from './orders-list';
import {
  dropdownLabels,
  dropdownOptionValues,
  dropdownValue,
  pickDropdown,
} from '../../../../shared/ui/dropdown/dropdown-testing';
import { pickDate } from '../../../../shared/ui/date-picker/date-picker-testing';

describe('OrdersList', () => {
  let fixture: ComponentFixture<OrdersList>;
  let el: HTMLElement;
  const pickPageSize = (size: string) => {
    (el.querySelector('.pagination-size .dropdown__trigger') as HTMLButtonElement).click();
    fixture.detectChanges();
    (el.querySelector(`[data-value="${size}"]`) as HTMLElement).click();
    fixture.detectChanges();
  };
  let httpMock: HttpTestingController;
  let router: Router;
  const baseUrl = `${environment.apiUrl}/orders`;
  const sendersUrl = `${environment.apiUrl}/senders?page=1&pageSize=100`;

  const sender = (id: string, fullName: string) => ({
    id,
    fullName,
    phone: '+380501112233',
    isActive: true,
    createdAt: '',
    updatedAt: '',
  });

  const order = (overrides: Partial<Record<string, unknown>> = {}) => ({
    id: '1',
    shipmentTypeId: 'st1',
    paymentTypeId: 'pt1',
    partialAmount: null,
    totalAmount: 630,
    items: [{ productId: 'p1', productTypeId: 't1', nameSnapshot: 'Наклейка «Кіт»', quantity: 3 }],
    senderId: 's1',
    senderAddressRef: 'addr-1',
    recipient: {
      phone: '+380501234567',
      lastName: 'Коваленко',
      firstName: 'Ірина',
      middleName: null,
    },
    deliveryTypeId: 'dt1',
    deliveryDetails: {
      cityRef: 'c1',
      warehouseRef: 'w1',
      streetRef: null,
      house: null,
      apartment: null,
      postomatRef: null,
    },
    npWaybillNumber: '20450182773641',
    npWaybillRef: null,
    shipmentStatusId: null,
    isPacked: false,
    isOutOfStock: false,
    isSettled: false,
    createdAt: '2026-08-22T10:00:00.000Z',
    updatedAt: '2026-08-22T10:00:00.000Z',
    ...overrides,
  });

  const dictionariesStub = {
    paymentTypes: () => [
      { id: 'pt1', code: 'cod', label: 'Післяплата' },
      { id: 'pt2', code: 'full', label: 'Повна оплата' },
    ],
    shipmentStatuses: () => [
      { id: 'ss1', code: 'shipped', label: 'Відправлено' },
      { id: 'ss2', code: 'delivered', label: 'Доставлено' },
    ],
    productTypes: () => [
      { id: 't1', code: 'sticker', label: 'Наклейка', isCustom: false, brand: 'm' },
      { id: 't2', code: 'keychain', label: 'Брелок', isCustom: false, brand: 'vom' },
    ],
  };

  const create = (
    sendersResponse: 'ok' | 'error' = 'ok',
    queryParams: Record<string, string> = {},
  ) => {
    TestBed.configureTestingModule({
      imports: [OrdersList],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: DictionariesService, useValue: dictionariesStub },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap(queryParams) } },
        },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(OrdersList);
    fixture.detectChanges();
    el = fixture.nativeElement as HTMLElement;
    const sendersReq = httpMock.expectOne(sendersUrl);
    if (sendersResponse === 'ok') {
      sendersReq.flush({
        items: [sender('s1', 'ФОП Волошин О.М.'), sender('s2', 'ФОП Коваль І.П.')],
        total: 2,
      });
    } else {
      sendersReq.flush('boom', { status: 500, statusText: 'Server Error' });
    }
    fixture.detectChanges();
  };

  const flushList = (items: unknown[], total: number, url = `${baseUrl}?page=1&pageSize=10`) => {
    httpMock.expectOne(url).flush({ items, total });
    fixture.detectChanges();
  };

  beforeEach(() => {
    Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
  });

  afterEach(() => {
    vi.useRealTimers();
    httpMock.verify();
  });

  const searchField = () => el.querySelector('app-search-input input') as HTMLInputElement;
  const typeSearch = (value: string) => {
    searchField().value = value;
    searchField().dispatchEvent(new Event('input'));
    vi.advanceTimersByTime(350);
    fixture.detectChanges();
  };

  it('fetches page 1 unfiltered on init and renders a row per order', () => {
    create();
    flushList([order(), order({ id: '2' })], 2);

    expect(el.querySelectorAll('tbody tr').length).toBe(2);
  });

  it('shows the empty state when there are no orders', () => {
    create();
    flushList([], 0);

    expect(el.querySelector('.empty-state__title')?.textContent?.trim()).toBe(
      'Замовлень поки немає',
    );
  });

  it('renders waybill, recipient, phone, items summary, payment and total', () => {
    create();
    flushList([order()], 1);

    const row = el.querySelector('tbody tr') as HTMLElement;
    const cells = Array.from(row.querySelectorAll('td')).map((td) =>
      td.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(cells[0]).toBe('20450182773641');
    expect(cells[2]).toBe('Коваленко Ірина');
    expect(cells[3]).toBe('+380501234567');
    expect(cells[4]).toBe('Наклейка «Кіт» ×3');
    expect(cells[5]).toBe('Післяплата');
    expect(cells[6]).toBe('630 ₴');
  });

  it('shows no flag badges when neither isPacked nor isOutOfStock is set', () => {
    create();
    flushList([order()], 1);

    expect(el.querySelector('.col-flags .status-badge')).toBeNull();
  });

  it('marks an order that is in a registry', () => {
    create();
    flushList([order({ scanSheetRef: 'r1' })], 1);

    expect(el.querySelector('.col-flags .registry-mark')?.getAttribute('title')).toBe('В реєстрі');
  });

  it('shows the packed badge when isPacked is true', () => {
    create();
    flushList([order({ isPacked: true })], 1);

    const badge = el.querySelector('.col-flags .status-badge--success');
    expect(badge?.getAttribute('title')).toBe('Спаковано');
    expect(el.querySelector('.col-flags .status-badge--danger')).toBeNull();
  });

  it('shows the settled badge when isSettled is true', () => {
    create();
    flushList([order({ isSettled: true })], 1);

    const badge = el.querySelector('.col-flags .status-badge--success[title="Розраховано"]');
    expect(badge?.getAttribute('aria-label')).toBe('Розраховано');
  });

  it('shows the out-of-stock badge when isOutOfStock is true', () => {
    create();
    flushList([order({ isOutOfStock: true })], 1);

    const badge = el.querySelector('.col-flags .status-badge--danger');
    expect(badge?.getAttribute('title')).toBe('Відсутній товар');
    expect(el.querySelector('.col-flags .status-badge--success')).toBeNull();
  });

  it('shows both badges together when both flags are true', () => {
    create();
    flushList([order({ isPacked: true, isOutOfStock: true })], 1);

    expect(el.querySelectorAll('.col-flags .status-badge').length).toBe(2);
  });

  it('shows a dash for a missing waybill number', () => {
    create();
    flushList([order({ npWaybillNumber: null })], 1);

    expect(el.querySelector('.waybill-number')?.textContent?.trim()).toBe('—');
  });

  it('navigates to the detail page when a row is clicked', () => {
    create();
    flushList([order()], 1);

    (el.querySelector('tbody tr') as HTMLElement).click();

    expect(router.navigateByUrl).toHaveBeenCalledWith('/orders/1');
  });

  it('does not navigate when clicking the copy-waybill button', () => {
    create();
    flushList([order()], 1);

    (el.querySelector('.copyable-text__btn') as HTMLButtonElement).click();

    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });

  it('renders the shipment status badge, and a dash when there is none', () => {
    create();
    flushList([order({ shipmentStatusId: 'ss2' }), order({ id: '2', shipmentStatusId: null })], 2);

    const rows = el.querySelectorAll('tbody tr');
    const firstStatusCell = rows[0].querySelectorAll('td')[7];
    const secondStatusCell = rows[1].querySelectorAll('td')[7];
    expect(firstStatusCell.querySelector('.status-badge')?.textContent?.trim()).toBe('Доставлено');
    expect(
      firstStatusCell.querySelector('.status-badge')?.classList.contains('status-badge--delivered'),
    ).toBe(true);
    expect(secondStatusCell.querySelector('.dash')?.textContent?.trim()).toBe('—');
  });

  it('navigates to the create page when "Створити замовлення" is clicked', () => {
    create();
    flushList([], 0);

    (el.querySelector('.btn-primary') as HTMLButtonElement).click();

    expect(router.navigateByUrl).toHaveBeenCalledWith('/orders/new');
  });

  it('refetches with dateFrom/dateTo when the date filters change, resetting to page 1', () => {
    create();
    flushList([], 0);

    pickDate(fixture, 'date-from', '2026-08-01');
    flushList([], 0, `${baseUrl}?page=1&pageSize=10&dateFrom=2026-08-01`);
    pickDate(fixture, 'date-to', '2026-08-22');
    flushList([], 0, `${baseUrl}?page=1&pageSize=10&dateFrom=2026-08-01&dateTo=2026-08-22`);
  });

  it('shows the reset button only when a filter is active, and clears filters on click', () => {
    create();
    flushList([], 0);
    expect(el.querySelector('.filters-row__reset')).toBeNull();

    pickDate(fixture, 'date-from', '2026-08-01');
    flushList([], 0, `${baseUrl}?page=1&pageSize=10&dateFrom=2026-08-01`);

    const resetButton = el.querySelector('.filters-row__reset') as HTMLButtonElement;
    expect(resetButton).not.toBeNull();
    resetButton.click();
    flushList([], 0);
    expect(el.querySelector('.filters-row__reset')).toBeNull();
  });

  it('has a search field whose placeholder lists what can be searched', () => {
    create();
    flushList([], 0);

    expect(searchField().getAttribute('placeholder')).toBe(
      "Пошук: № накладної, прізвище, ім'я, по батькові",
    );
    expect(searchField().getAttribute('maxlength')).toBe('100');
  });

  it('refetches with search after the typing pause, resetting to page 1', () => {
    vi.useFakeTimers();
    create();
    flushList([order()], 25);
    const nextPage = Array.from(el.querySelectorAll('.pagination-box')).find(
      (b) => b.textContent?.trim() === '2',
    );
    (nextPage as HTMLElement).click();
    flushList([order()], 25, `${baseUrl}?page=2&pageSize=10`);

    searchField().value = 'Іваненко Іван';
    searchField().dispatchEvent(new Event('input'));
    vi.advanceTimersByTime(349);
    httpMock.expectNone(() => true);
    vi.advanceTimersByTime(1);

    const request = httpMock.expectOne(
      (candidate) => candidate.params.get('search') === 'Іваненко Іван',
    );
    expect(request.request.params.get('page')).toBe('1');
    request.flush({ items: [], total: 0 });
  });

  it('trims the search text before sending it', () => {
    vi.useFakeTimers();
    create();
    flushList([], 0);

    typeSearch('  20450182773641  ');

    flushList([], 0, `${baseUrl}?page=1&pageSize=10&search=20450182773641`);
  });

  it('does not refetch when the search text is only spaces or unchanged', () => {
    vi.useFakeTimers();
    create();
    flushList([], 0);

    typeSearch('   ');

    httpMock.expectNone(() => true);
  });

  it('drops search from the request when the field is emptied again', () => {
    vi.useFakeTimers();
    create();
    flushList([], 0);
    typeSearch('ivan');
    flushList([], 0, `${baseUrl}?page=1&pageSize=10&search=ivan`);

    typeSearch('');

    flushList([], 0);
  });

  it('combines search with the other filters', () => {
    vi.useFakeTimers();
    create();
    flushList([], 0);
    pickDate(fixture, 'date-from', '2026-08-01');
    flushList([], 0, `${baseUrl}?page=1&pageSize=10&dateFrom=2026-08-01`);

    typeSearch('ivan');

    flushList([], 0, `${baseUrl}?page=1&pageSize=10&dateFrom=2026-08-01&search=ivan`);
  });

  it('shows the reset button when only a search is active and clears the search field with it', () => {
    vi.useFakeTimers();
    create();
    flushList([], 0);
    expect(el.querySelector('.filters-row__reset')).toBeNull();
    typeSearch('ivan');
    flushList([], 0, `${baseUrl}?page=1&pageSize=10&search=ivan`);

    (el.querySelector('.filters-row__reset') as HTMLButtonElement).click();

    flushList([], 0);
    expect(searchField().value).toBe('');
    expect(el.querySelector('.filters-row__reset')).toBeNull();
  });

  it('mentions the search in the empty state when nothing matches', () => {
    vi.useFakeTimers();
    create();
    flushList([], 0);
    typeSearch('nobody');
    flushList([], 0, `${baseUrl}?page=1&pageSize=10&search=nobody`);

    expect(el.querySelector('.empty-state__text')?.textContent).toContain(
      'пошуком нічого не знайдено',
    );
    expect(el.querySelector('.empty-state__title')?.textContent?.trim()).toBe('Нічого не знайдено');
  });

  it('cancels the previous list request when a newer one starts, so a late answer cannot overwrite it', () => {
    vi.useFakeTimers();
    create();
    flushList([], 0);
    typeSearch('iv');
    const stale = httpMock.expectOne(`${baseUrl}?page=1&pageSize=10&search=iv`);

    typeSearch('ivan');

    expect(stale.cancelled).toBe(true);
    flushList([order()], 1, `${baseUrl}?page=1&pageSize=10&search=ivan`);
    expect(el.querySelectorAll('tbody tr').length).toBe(1);
  });

  it('does not let a pending search come back after the reset button was pressed', () => {
    vi.useFakeTimers();
    create();
    flushList([], 0);
    typeSearch('ivan');
    flushList([], 0, `${baseUrl}?page=1&pageSize=10&search=ivan`);
    searchField().value = 'ivanov';
    searchField().dispatchEvent(new Event('input'));
    vi.advanceTimersByTime(200);

    (el.querySelector('.filters-row__reset') as HTMLButtonElement).click();
    flushList([], 0);
    vi.advanceTimersByTime(1000);

    httpMock.expectNone(() => true);
    expect(searchField().value).toBe('');
    expect(el.querySelector('.filters-row__reset')).toBeNull();
  });

  it('refetches with productTypeId when the type filter changes, resetting to page 1', () => {
    create();
    flushList([], 0);

    pickDropdown(fixture, 'productTypeId', 't2');
    flushList([], 0, `${baseUrl}?page=1&pageSize=10&productTypeId=t2`);

    expect(el.querySelector('.filters-row__reset')).not.toBeNull();
  });

  it('offers "Усі статуси" and "Без статусу" alongside the real dictionary statuses', () => {
    create();
    flushList([], 0);

    const labels = dropdownLabels(fixture, 'shipmentStatusId');
    expect(labels).toEqual(['Усі статуси', 'Без статусу', 'Відправлено', 'Доставлено']);
  });

  it('refetches with shipmentStatusId when a real status is chosen, resetting to page 1', () => {
    create();
    flushList([], 0);

    pickDropdown(fixture, 'shipmentStatusId', 'ss1');
    flushList([], 0, `${baseUrl}?page=1&pageSize=10&shipmentStatusId=ss1`);

    expect(el.querySelector('.filters-row__reset')).not.toBeNull();
  });

  it('sends the "none" sentinel when "Без статусу" is chosen', () => {
    create();
    flushList([], 0);

    pickDropdown(fixture, 'shipmentStatusId', 'none');
    flushList(
      [order({ shipmentStatusId: null })],
      1,
      `${baseUrl}?page=1&pageSize=10&shipmentStatusId=none`,
    );

    expect(el.querySelectorAll('tbody tr').length).toBe(1);
  });

  it('clears the shipment-status filter (and its select value) on reset', () => {
    create();
    flushList([], 0);

    pickDropdown(fixture, 'shipmentStatusId', 'none');
    flushList([], 0, `${baseUrl}?page=1&pageSize=10&shipmentStatusId=none`);

    (el.querySelector('.filters-row__reset') as HTMLButtonElement).click();
    flushList([], 0);

    expect(dropdownValue(fixture, 'shipmentStatusId')).toBe('');
  });

  it('lists the senders from GET /senders?pageSize=100 after an "Усі відправники" option', () => {
    create();
    flushList([], 0);

    expect(dropdownLabels(fixture, 'senderId')).toEqual([
      'Усі відправники',
      'ФОП Волошин О.М.',
      'ФОП Коваль І.П.',
    ]);
    expect(dropdownOptionValues(fixture, 'senderId')).toEqual(['', 's1', 's2']);
  });

  it('refetches with senderId when a sender is chosen, resetting to page 1', () => {
    create();
    flushList([], 0);

    pickDropdown(fixture, 'senderId', 's2');
    flushList([], 0, `${baseUrl}?page=1&pageSize=10&senderId=s2`);

    expect(el.querySelector('.filters-row__reset')).not.toBeNull();
  });

  it('drops senderId from the request when "Усі відправники" is chosen again', () => {
    create();
    flushList([], 0);

    pickDropdown(fixture, 'senderId', 's1');
    flushList([], 0, `${baseUrl}?page=1&pageSize=10&senderId=s1`);
    pickDropdown(fixture, 'senderId', '');
    flushList([], 0);
  });

  it('combines the sender filter with the date and product-type filters', () => {
    create();
    flushList([], 0);

    pickDate(fixture, 'date-from', '2026-08-01');
    flushList([], 0, `${baseUrl}?page=1&pageSize=10&dateFrom=2026-08-01`);

    pickDropdown(fixture, 'productTypeId', 't2');
    flushList([], 0, `${baseUrl}?page=1&pageSize=10&dateFrom=2026-08-01&productTypeId=t2`);

    pickDropdown(fixture, 'senderId', 's1');
    flushList(
      [],
      0,
      `${baseUrl}?page=1&pageSize=10&dateFrom=2026-08-01&productTypeId=t2&senderId=s1`,
    );
  });

  it('resets to page 1 when the sender changes while on a later page', () => {
    create();
    flushList([order()], 25);

    const nextPage = Array.from(el.querySelectorAll('.pagination-box')).find(
      (b) => b.textContent?.trim() === '2',
    );
    (nextPage as HTMLElement).click();
    flushList([order()], 25, `${baseUrl}?page=2&pageSize=10`);

    pickDropdown(fixture, 'senderId', 's1');
    flushList([], 0, `${baseUrl}?page=1&pageSize=10&senderId=s1`);
  });

  it('clears the sender filter (and its select value) on reset', () => {
    create();
    flushList([], 0);

    pickDropdown(fixture, 'senderId', 's1');
    flushList([], 0, `${baseUrl}?page=1&pageSize=10&senderId=s1`);

    (el.querySelector('.filters-row__reset') as HTMLButtonElement).click();
    flushList([], 0);

    expect(dropdownValue(fixture, 'senderId')).toBe('');
  });

  it('keeps the list working with only "Усі відправники" when the senders request fails', () => {
    create('error');
    flushList([order()], 1);

    expect(dropdownLabels(fixture, 'senderId')).toEqual(['Усі відправники']);
    expect(el.querySelectorAll('tbody tr').length).toBe(1);
    expect(el.querySelector('.error-text')).toBeNull();
  });

  it('clears the type filter (and its select value) on reset', () => {
    create();
    flushList([], 0);

    pickDropdown(fixture, 'productTypeId', 't2');
    flushList([], 0, `${baseUrl}?page=1&pageSize=10&productTypeId=t2`);

    (el.querySelector('.filters-row__reset') as HTMLButtonElement).click();
    flushList([], 0);

    expect(dropdownValue(fixture, 'productTypeId')).toBe('');
  });

  it('reverses the row order client-side when "Старі" sort is selected', () => {
    create();
    flushList(
      [order({ id: '1', npWaybillNumber: 'EN-1' }), order({ id: '2', npWaybillNumber: 'EN-2' })],
      2,
    );

    const sortButtons = Array.from(
      el.querySelectorAll('.segmented-control__item'),
    ) as HTMLButtonElement[];
    const oldestButton = sortButtons.find(
      (b) => b.textContent?.trim() === 'Старі',
    ) as HTMLButtonElement;
    oldestButton.click();
    fixture.detectChanges();

    const waybills = Array.from(el.querySelectorAll('.waybill-number')).map((n) =>
      n.textContent?.trim(),
    );
    expect(waybills).toEqual(['EN-2', 'EN-1']);
  });

  it('requests the next page when pagination is used', () => {
    create();
    flushList(
      Array.from({ length: 10 }, (_, i) => order({ id: `${i}` })),
      25,
    );

    const pageTwoButton = Array.from(el.querySelectorAll('.pagination-box')).find(
      (b) => b.textContent?.trim() === '2',
    ) as HTMLButtonElement;
    pageTwoButton.click();

    flushList(
      Array.from({ length: 10 }, (_, i) => order({ id: `${i + 10}` })),
      25,
      `${baseUrl}?page=2&pageSize=10`,
    );
    expect(el.querySelectorAll('tbody tr').length).toBe(10);
  });

  it('clamps back to the last valid page when the current page becomes empty', () => {
    create();
    flushList([], 0);

    pickDate(fixture, 'date-from', '2026-08-01');
    httpMock
      .expectOne(`${baseUrl}?page=1&pageSize=10&dateFrom=2026-08-01`)
      .flush({ items: [order()], total: 25 });
    fixture.detectChanges();

    const pageThreeButton = Array.from(el.querySelectorAll('.pagination-box')).find(
      (b) => b.textContent?.trim() === '3',
    ) as HTMLButtonElement;
    pageThreeButton.click();
    httpMock
      .expectOne(`${baseUrl}?page=3&pageSize=10&dateFrom=2026-08-01`)
      .flush({ items: [order()], total: 5 });
    fixture.detectChanges();

    httpMock
      .expectOne(`${baseUrl}?page=1&pageSize=10&dateFrom=2026-08-01`)
      .flush({ items: [order()], total: 5 });
    fixture.detectChanges();

    expect(el.querySelectorAll('tbody tr').length).toBe(1);
  });

  it('hides the sort toggle once there is more than one page of results', () => {
    create();
    flushList(
      Array.from({ length: 10 }, (_, i) => order({ id: `${i}` })),
      25,
    );

    const labels = Array.from(el.querySelectorAll('.segmented-control__item')).map((b) =>
      b.textContent?.trim(),
    );
    expect(labels).not.toContain('Старі');
  });

  it('refetches page 1 with the new page size when the page-size selector changes', () => {
    create();
    flushList(
      Array.from({ length: 10 }, (_, i) => order({ id: `${i}` })),
      25,
    );

    pickPageSize('30');

    flushList(
      Array.from({ length: 25 }, (_, i) => order({ id: `${i}` })),
      25,
      `${baseUrl}?page=1&pageSize=30`,
    );

    expect(el.querySelectorAll('tbody tr').length).toBe(25);
    expect(el.querySelector('.pagination-pages')).toBeNull();
  });

  it('brings the sort toggle back once a larger page size makes everything fit on one page', () => {
    create();
    flushList(
      Array.from({ length: 10 }, (_, i) => order({ id: `${i}` })),
      25,
    );

    pickPageSize('30');
    flushList(
      Array.from({ length: 25 }, (_, i) => order({ id: `${i}` })),
      25,
      `${baseUrl}?page=1&pageSize=30`,
    );

    const labels = Array.from(el.querySelectorAll('.segmented-control__item')).map((b) =>
      b.textContent?.trim(),
    );
    expect(labels).toContain('Старі');
  });

  it('shows an error message when the list request fails', () => {
    create();
    httpMock
      .expectOne(`${baseUrl}?page=1&pageSize=10`)
      .flush('boom', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(el.querySelector('.error-text')?.textContent?.trim()).toBe(
      'Не вдалося завантажити список замовлень',
    );
  });

  it('syncs all statuses and shows a result summary, then reloads the list', () => {
    create();
    flushList([order()], 1);

    const syncButtons = Array.from(el.querySelectorAll('.btn-ghost')) as HTMLButtonElement[];
    const syncButton = syncButtons.find((b) =>
      b.textContent?.includes('Синхронізувати статуси'),
    ) as HTMLButtonElement;
    syncButton.click();
    fixture.detectChanges();

    expect(syncButton.disabled).toBe(true);
    httpMock
      .expectOne(`${baseUrl}/sync-statuses`)
      .flush({ totalOrders: 10, updatedCount: 4, unmappedCount: 1 });
    flushList([order()], 1);

    expect(el.querySelector('.success-banner')?.textContent?.trim()).toBe(
      'Оновлено 4 із 10 замовлень, 1 не вдалося визначити',
    );
    expect(syncButton.disabled).toBe(false);
  });

  it('shows a rate-limit message when the status sync is throttled (429)', () => {
    create();
    flushList([order()], 1);

    const syncButtons = Array.from(el.querySelectorAll('.btn-ghost')) as HTMLButtonElement[];
    const syncButton = syncButtons.find((b) =>
      b.textContent?.includes('Синхронізувати статуси'),
    ) as HTMLButtonElement;
    syncButton.click();
    httpMock
      .expectOne(`${baseUrl}/sync-statuses`)
      .flush('err', { status: 429, statusText: 'Too Many Requests' });
    fixture.detectChanges();

    expect(el.querySelector('.error-text')?.textContent?.trim()).toBe(
      'Забагато спроб — спробуйте пізніше',
    );
  });

  it('ignores a second sync click while one is already in flight', () => {
    create();
    flushList([order()], 1);

    const syncButtons = Array.from(el.querySelectorAll('.btn-ghost')) as HTMLButtonElement[];
    const syncButton = syncButtons.find((b) =>
      b.textContent?.includes('Синхронізувати статуси'),
    ) as HTMLButtonElement;
    syncButton.click();
    syncButton.click();

    httpMock
      .expectOne(`${baseUrl}/sync-statuses`)
      .flush({ totalOrders: 0, updatedCount: 0, unmappedCount: 0 });
    flushList([order()], 1);
  });

  describe('registry creation', () => {
    const syncUrl = `${baseUrl}/sync-statuses`;
    const scanSheetsUrl = `${environment.apiUrl}/scan-sheets`;
    const selectionUrl = `${baseUrl}?page=1&pageSize=10&shipmentStatusId=none&scanSheetRef=none`;
    const parcel = (id: string, overrides: Partial<Record<string, unknown>> = {}) =>
      order({ id, npWaybillRef: `ref-${id}`, scanSheetRef: null, ...overrides });
    const button = (selector: string) => el.querySelector(selector) as HTMLButtonElement;
    const checkboxes = () =>
      Array.from(el.querySelectorAll('.col-select input')) as HTMLInputElement[];

    const startSelection = (items: unknown[]) => {
      create();
      flushList([], 0);
      button('.create-registry').click();
      httpMock.expectOne(syncUrl).flush({ totalOrders: 0, updatedCount: 0, unmappedCount: 0 });
      fixture.detectChanges();
      flushList(items, items.length, selectionUrl);
    };

    it('syncs statuses first and disables parcels that do not match the first one', () => {
      startSelection([
        parcel('1'),
        parcel('2'),
        parcel('3', { senderAddressRef: 'addr-2' }),
        parcel('4', { npWaybillRef: null }),
      ]);
      expect(checkboxes().map((box) => box.disabled)).toEqual([false, false, false, true]);

      checkboxes()[0].click();
      fixture.detectChanges();

      expect(checkboxes().map((box) => box.disabled)).toEqual([false, false, true, true]);
    });

    it('creates a registry and reports rejected parcels', () => {
      startSelection([parcel('1'), parcel('2', { npWaybillNumber: '999' })]);
      (el.querySelectorAll('tbody tr')[0] as HTMLElement).click();
      checkboxes()[1].click();
      fixture.detectChanges();

      button('.registry-bar__create').click();
      const request = httpMock.expectOne(scanSheetsUrl);
      expect(request.request.body).toEqual({ orderIds: ['1', '2'] });
      request.flush({
        ref: 'r1',
        number: '105',
        addedOrderIds: ['1'],
        failedOrderIds: ['2'],
        errors: ['Відмова'],
      });
      fixture.detectChanges();
      flushList([], 0);

      expect(el.querySelector('.success-banner')?.textContent).toContain('№105');
      expect(el.querySelector('.warning-banner')?.textContent).toContain('999');
      expect(el.querySelector('.warning-banner')?.textContent).toContain('Відмова');
      expect(el.querySelector('.registry-bar')).toBeNull();
    });

    it('drops the selection and shows the reason when creation fails', () => {
      startSelection([parcel('1')]);
      checkboxes()[0].click();
      fixture.detectChanges();

      button('.registry-bar__create').click();
      httpMock
        .expectOne(scanSheetsUrl)
        .flush({ message: 'nope' }, { status: 400, statusText: 'Bad Request' });
      flushList([parcel('1')], 1, selectionUrl);

      expect(el.querySelector('.error-text')?.textContent).toContain('nope');
      expect(checkboxes()[0].checked).toBe(false);
    });

    it('warns about a possibly created registry on a 502', () => {
      startSelection([parcel('1')]);
      checkboxes()[0].click();
      fixture.detectChanges();

      button('.registry-bar__create').click();
      fixture.detectChanges();
      expect(button('.registry-bar__cancel').disabled).toBe(true);
      httpMock.expectOne(scanSheetsUrl).flush({}, { status: 502, statusText: 'Bad Gateway' });
      flushList([parcel('1')], 1, selectionUrl);

      expect(el.querySelector('.error-text')?.textContent).toContain('вручну');
    });

    it('keeps the selection across pages', () => {
      create();
      flushList([], 0);
      button('.create-registry').click();
      httpMock.expectOne(syncUrl).flush({ totalOrders: 0, updatedCount: 0, unmappedCount: 0 });
      fixture.detectChanges();
      flushList([parcel('1')], 11, selectionUrl);
      checkboxes()[0].click();

      (fixture.componentInstance as OrdersList).onPageChange(2);
      flushList([parcel('2')], 11, selectionUrl.replace('page=1&', 'page=2&'));

      expect(el.querySelector('.registry-bar')?.textContent).toContain('Вибрано: 1');
    });

    it('still enters selection mode when the status sync fails', () => {
      create();
      flushList([], 0);
      button('.create-registry').click();
      httpMock.expectOne(syncUrl).flush({}, { status: 429, statusText: 'Too Many Requests' });
      fixture.detectChanges();
      flushList([parcel('1')], 1, selectionUrl);

      expect(el.querySelector('.error-text')?.textContent).toContain('статуси');
      expect(el.querySelector('.registry-bar')).not.toBeNull();
    });

    it('leaves selection mode on cancel', () => {
      startSelection([parcel('1')]);

      button('.registry-bar__cancel').click();
      fixture.detectChanges();
      flushList([parcel('1')], 1);

      expect(checkboxes()).toEqual([]);
    });
  });
});

describe('OrdersList query param persistence', () => {
  let fixture: ComponentFixture<OrdersList>;
  let el: HTMLElement;
  let httpMock: HttpTestingController;
  let router: Router;
  const baseUrl = `${environment.apiUrl}/orders`;
  const sendersUrl = `${environment.apiUrl}/senders?page=1&pageSize=100`;

  const dictionariesStub = {
    paymentTypes: () => [],
    shipmentStatuses: () => [{ id: 'ss1', code: 'shipped', label: 'Відправлено' }],
    productTypes: () => [{ id: 't1', code: 'sticker', label: 'Наклейка', isCustom: false, brand: 'm' }],
  };

  const create = (queryParams: Record<string, string> = {}) => {
    TestBed.configureTestingModule({
      imports: [OrdersList],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: DictionariesService, useValue: dictionariesStub },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap(queryParams) } },
        },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(OrdersList);
    fixture.detectChanges();
    el = fixture.nativeElement as HTMLElement;
    httpMock
      .expectOne(sendersUrl)
      .flush({ items: [{ id: 's1', fullName: 'ФОП Волошин О.М.', phone: '', isActive: true, createdAt: '', updatedAt: '' }], total: 1 });
    fixture.detectChanges();
  };

  afterEach(() => httpMock.verify());

  it('restores the page and filters from the URL and requests the matching page', () => {
    create({
      page: '2',
      pageSize: '20',
      dateFrom: '2026-08-01',
      senderId: 's1',
      shipmentStatusId: 'ss1',
      search: 'ivan',
    });

    httpMock
      .expectOne(
        `${baseUrl}?page=2&pageSize=20&dateFrom=2026-08-01&senderId=s1&shipmentStatusId=ss1&search=ivan`,
      )
      .flush({ items: [], total: 50 });
    fixture.detectChanges();

    expect((el.querySelector('app-search-input input') as HTMLInputElement).value).toBe('ivan');
    expect(dropdownValue(fixture, 'senderId')).toBe('s1');
  });

  it('restores the sort order from the URL', () => {
    create({ sort: 'oldest' });

    httpMock.expectOne(`${baseUrl}?page=1&pageSize=10`).flush({ items: [], total: 1 });
    fixture.detectChanges();

    const oldestButton = Array.from(el.querySelectorAll('.segmented-control__item')).find(
      (b) => b.textContent?.trim() === 'Старі',
    ) as HTMLButtonElement;
    expect(oldestButton.classList.contains('segmented-control__item--active')).toBe(true);
  });

  it('writes the current filters to the URL (replacing, not pushing a new entry) when a filter changes', () => {
    create();
    httpMock.expectOne(`${baseUrl}?page=1&pageSize=10`).flush({ items: [], total: 0 });
    fixture.detectChanges();

    pickDropdown(fixture, 'senderId', 's1');
    httpMock.expectOne(`${baseUrl}?page=1&pageSize=10&senderId=s1`).flush({ items: [], total: 0 });

    expect(router.navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({
        replaceUrl: true,
        queryParams: expect.objectContaining({ senderId: 's1', page: null }),
      }),
    );
  });

  it('omits default values (page 1, the default page size, newest sort) from the synced query params', () => {
    create({ senderId: 's1' });
    httpMock.expectOne(`${baseUrl}?page=1&pageSize=10&senderId=s1`).flush({ items: [], total: 0 });
    fixture.detectChanges();

    (el.querySelector('.filters-row__reset') as HTMLButtonElement).click();
    httpMock.expectOne(`${baseUrl}?page=1&pageSize=10`).flush({ items: [], total: 0 });

    expect(router.navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({
        queryParams: {
          page: null,
          pageSize: null,
          dateFrom: null,
          dateTo: null,
          productTypeId: null,
          senderId: null,
          shipmentStatusId: null,
          search: null,
          sort: null,
        },
      }),
    );
  });
});
