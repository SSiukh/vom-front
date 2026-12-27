import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import type { Subscription } from 'rxjs';
import {
  LucideCircleAlert,
  LucideClipboardList,
  LucidePackageCheck,
  LucidePackageOpen,
  LucidePlus,
  LucideRefreshCw,
  LucideWallet,
} from '@lucide/angular';
import {
  NO_SCAN_SHEET,
  NO_SHIPMENT_STATUS,
  OrdersApiService,
} from '../../../../core/api/orders-api.service';
import { ScanSheetsApiService } from '../../../../core/api/scan-sheets-api.service';
import { SendersApiService } from '../../../../core/api/senders-api.service';
import { DictionariesService } from '../../../../core/dictionaries/dictionaries.service';
import { FEATURE_ROUTES } from '../../../../core/routes.constants';
import {
  Dropdown,
  dictionaryOptions,
  type DropdownOption,
} from '../../../../shared/ui/dropdown/dropdown';
import { CopyableText } from '../../../../shared/ui/copyable-text/copyable-text';
import { DEFAULT_PAGE_SIZE, Pagination } from '../../../../shared/ui/pagination/pagination';
import { SearchInput } from '../../../../shared/ui/search-input/search-input';
import { Tooltip } from '../../../../shared/directives/tooltip.directive';
import { queryParamNumber, queryParamString } from '../../../../shared/utils/query-params.util';
import { scanSheetErrorMessage } from '../../../../shared/utils/scan-sheet-error.util';
import { shipmentStatusBadgeClass } from '../../../../shared/utils/shipment-status-badge.util';
import type { CreateScanSheetResult } from '../../../registries/models/scan-sheet.model';
import type { Sender } from '../../../senders/models/sender.model';
import type { BulkSyncStatusResult, Order } from '../../models/order.model';
import { DatePicker } from '../../../../shared/ui/date-picker/date-picker';
import { RegistrySelection } from '../../services/registry-selection.service';

const SENDERS_FETCH_PAGE_SIZE = 100;

type SortOrder = 'newest' | 'oldest';

interface CreatedRegistry {
  result: CreateScanSheetResult;
  senderId: string;
  failedWaybills: string;
}

@Component({
  selector: 'app-orders-list',
  imports: [
    DatePipe,
    Pagination,
    DatePicker,
    Dropdown,
    CopyableText,
    SearchInput,
    Tooltip,
    LucidePlus,
    LucidePackageOpen,
    LucidePackageCheck,
    LucideCircleAlert,
    LucideRefreshCw,
    LucideWallet,
    LucideClipboardList,
  ],
  providers: [RegistrySelection],
  templateUrl: './orders-list.html',
  styleUrl: './orders-list.css',
})
export class OrdersList {
  private readonly ordersApi = inject(OrdersApiService);
  private readonly sendersApi = inject(SendersApiService);
  private readonly scanSheetsApi = inject(ScanSheetsApiService);
  protected readonly selection = inject(RegistrySelection);
  protected readonly dictionaries = inject(DictionariesService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private loadSubscription: Subscription | null = null;
  private readonly searchInput = viewChild(SearchInput);

  protected readonly orders = signal<Order[]>([]);
  protected readonly total = signal(0);
  protected readonly page = signal(1);
  protected readonly pageSize = signal(DEFAULT_PAGE_SIZE);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly dateFrom = signal<string | null>(null);
  protected readonly dateTo = signal<string | null>(null);
  protected readonly productTypeId = signal<string | null>(null);
  protected readonly senderId = signal<string | null>(null);
  protected readonly shipmentStatusId = signal<string | null>(null);
  protected readonly search = signal<string | null>(null);
  private readonly noShipmentStatus = NO_SHIPMENT_STATUS;
  protected readonly productTypeOptions = computed<DropdownOption[]>(() => [
    { value: '', label: 'Усі типи' },
    ...dictionaryOptions(this.dictionaries.productTypes()),
  ]);
  protected readonly senderOptions = computed<DropdownOption[]>(() => [
    { value: '', label: 'Усі відправники' },
    ...this.senders().map((sender) => ({ value: sender.id, label: sender.fullName })),
  ]);
  protected readonly shipmentStatusOptions = computed<DropdownOption[]>(() => [
    { value: '', label: 'Усі статуси' },
    { value: this.noShipmentStatus, label: 'Без статусу' },
    ...dictionaryOptions(this.dictionaries.shipmentStatuses()),
  ]);
  protected readonly senders = signal<Sender[]>([]);
  protected readonly sortOrder = signal<SortOrder>('newest');
  protected readonly syncing = signal(false);
  protected readonly syncResultMessage = signal<string | null>(null);

  protected readonly preparingRegistry = signal(false);
  protected readonly selecting = signal(false);
  protected readonly creatingRegistry = signal(false);
  protected readonly registryError = signal<string | null>(null);
  protected readonly createdRegistry = signal<CreatedRegistry | null>(null);

  protected readonly hasActiveFilters = computed(
    () =>
      this.dateFrom() !== null ||
      this.dateTo() !== null ||
      this.productTypeId() !== null ||
      this.senderId() !== null ||
      this.shipmentStatusId() !== null ||
      this.search() !== null,
  );

  protected readonly canSort = computed(() => this.total() <= this.pageSize());

  protected readonly displayedOrders = computed(() => {
    const orders = this.orders();
    return this.canSort() && this.sortOrder() === 'oldest' ? [...orders].reverse() : orders;
  });

  protected readonly paymentTypeLabelById = computed(() => {
    const map = new Map<string, string>();
    for (const type of this.dictionaries.paymentTypes()) {
      map.set(type.id, type.label);
    }
    return map;
  });

  constructor() {
    this.restoreFromQueryParams();
    this.loadSenders();
    this.load();
  }

  onDateFromChange(value: string): void {
    this.dateFrom.set(value || null);
    this.page.set(1);
    this.syncQueryParams();
    this.load();
  }

  onDateToChange(value: string): void {
    this.dateTo.set(value || null);
    this.page.set(1);
    this.syncQueryParams();
    this.load();
  }

  onProductTypeChange(value: string): void {
    this.productTypeId.set(value || null);
    this.page.set(1);
    this.syncQueryParams();
    this.load();
  }

  onSenderChange(value: string): void {
    this.senderId.set(value || null);
    this.page.set(1);
    this.syncQueryParams();
    this.load();
  }

  onShipmentStatusChange(value: string): void {
    this.shipmentStatusId.set(value || null);
    this.page.set(1);
    this.syncQueryParams();
    this.load();
  }

  onSearchChange(term: string): void {
    const next = term.trim() || null;
    if (next === this.search()) {
      return;
    }
    this.search.set(next);
    this.page.set(1);
    this.syncQueryParams();
    this.load();
  }

  setSortOrder(order: SortOrder): void {
    this.sortOrder.set(order);
    this.syncQueryParams();
  }

  resetFilters(): void {
    this.dateFrom.set(null);
    this.dateTo.set(null);
    this.productTypeId.set(null);
    this.senderId.set(null);
    this.shipmentStatusId.set(null);
    this.search.set(null);
    this.searchInput()?.clear();
    this.sortOrder.set('newest');
    this.page.set(1);
    this.syncQueryParams();
    this.load();
  }

  onPageChange(page: number): void {
    this.page.set(page);
    this.syncQueryParams();
    this.load();
  }

  onPageSizeChange(pageSize: number): void {
    this.pageSize.set(pageSize);
    this.page.set(1);
    this.syncQueryParams();
    this.load();
  }

  startSelection(): void {
    if (this.preparingRegistry() || this.syncing()) {
      return;
    }
    this.preparingRegistry.set(true);
    this.registryError.set(null);
    this.createdRegistry.set(null);
    this.ordersApi
      .syncAllStatuses()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.enterSelection(),
        error: () => {
          this.registryError.set(
            'Не вдалося оновити статуси — деякі посилки зі списку могли вже бути відправлені',
          );
          this.enterSelection();
        },
      });
  }

  cancelSelection(): void {
    this.registryError.set(null);
    this.leaveSelection();
  }

  createRegistry(): void {
    const selected = this.selection.orders();
    if (selected.length === 0 || this.creatingRegistry()) {
      return;
    }
    this.creatingRegistry.set(true);
    this.registryError.set(null);
    this.scanSheetsApi
      .create(selected.map((order) => order.id))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.creatingRegistry.set(false);
          this.createdRegistry.set({
            result,
            senderId: selected[0].senderId,
            failedWaybills: selected
              .filter((order) => result.failedOrderIds.includes(order.id))
              .map((order) => order.npWaybillNumber ?? order.id)
              .join(', '),
          });
          this.leaveSelection();
        },
        error: (error: unknown) => {
          this.creatingRegistry.set(false);
          this.registryError.set(this.resolveCreateErrorMessage(error));
          if (!(error instanceof HttpErrorResponse && error.status === 429)) {
            this.selection.clear();
          }
          this.load();
        },
      });
  }

  private resolveCreateErrorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse && error.status === 502) {
      return 'Реєстр міг створитися в Новій Пошті, але не зберегтися тут. Перед повторною спробою перевірте кабінет Нової Пошти і видаліть його там вручну.';
    }
    if (!(error instanceof HttpErrorResponse) || error.status === 0) {
      return 'Невідомо, чи створився реєстр — перед повторною спробою перевірте сторінку «Реєстри»';
    }
    return scanSheetErrorMessage(error, 'Не вдалося створити реєстр');
  }

  openCreatedRegistry(created: CreatedRegistry): void {
    void this.router.navigate([FEATURE_ROUTES.registries, created.result.ref], {
      queryParams: { senderId: created.senderId },
    });
  }

  goToCreate(): void {
    this.router.navigateByUrl(`${FEATURE_ROUTES.orders}/new`);
  }

  goToDetail(order: Order): void {
    this.router.navigateByUrl(`${FEATURE_ROUTES.orders}/${order.id}`);
  }

  onRowClick(event: Event, order: Order): void {
    if ((event.target as HTMLElement).closest('.copyable-text')) {
      return;
    }
    this.activateRow(order);
  }

  onRowSpaceKey(event: Event, order: Order): void {
    if ((event.target as HTMLElement).closest('.copyable-text')) {
      return;
    }
    event.preventDefault();
    this.activateRow(order);
  }

  private activateRow(order: Order): void {
    if (this.selecting()) {
      this.selection.toggle(order);
      return;
    }
    this.goToDetail(order);
  }

  private enterSelection(): void {
    this.preparingRegistry.set(false);
    this.selecting.set(true);
    this.reloadFromFirstPage();
  }

  private leaveSelection(): void {
    this.selecting.set(false);
    this.selection.clear();
    this.reloadFromFirstPage();
  }

  private reloadFromFirstPage(): void {
    this.orders.set([]);
    this.page.set(1);
    this.syncQueryParams();
    this.load();
  }

  itemsSummary(order: Order): string {
    return order.items.map((item) => `${item.nameSnapshot} ×${item.quantity}`).join(', ');
  }

  itemsSummaryTooltip(order: Order): string {
    return order.items.map((item) => `${item.nameSnapshot} ×${item.quantity}`).join('\n');
  }

  statusLabel(order: Order): string | null {
    if (!order.shipmentStatusId) {
      return null;
    }
    return (
      this.dictionaries.shipmentStatuses().find((s) => s.id === order.shipmentStatusId)?.label ??
      null
    );
  }

  statusBadgeClass(order: Order): string {
    const code = this.dictionaries
      .shipmentStatuses()
      .find((s) => s.id === order.shipmentStatusId)?.code;
    return shipmentStatusBadgeClass(code);
  }

  syncAllStatuses(): void {
    if (this.syncing() || this.preparingRegistry() || this.selecting()) {
      return;
    }
    this.syncing.set(true);
    this.error.set(null);
    this.syncResultMessage.set(null);
    this.ordersApi
      .syncAllStatuses()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.syncing.set(false);
          this.syncResultMessage.set(this.buildSyncResultMessage(result));
          this.load();
        },
        error: (error: unknown) => {
          this.syncing.set(false);
          this.error.set(this.resolveSyncErrorMessage(error));
        },
      });
  }

  private buildSyncResultMessage(result: BulkSyncStatusResult): string {
    if (result.totalOrders === 0) {
      return 'Немає замовлень з номером ЕН для синхронізації';
    }
    const base = `Оновлено ${result.updatedCount} із ${result.totalOrders} замовлень`;
    return result.unmappedCount > 0
      ? `${base}, ${result.unmappedCount} не вдалося визначити`
      : base;
  }

  private resolveSyncErrorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse && error.status === 429) {
      return 'Забагато спроб — спробуйте пізніше';
    }
    return 'Не вдалося синхронізувати статуси замовлень';
  }

  private restoreFromQueryParams(): void {
    const params = this.route.snapshot.queryParamMap;
    this.page.set(queryParamNumber(params, 'page', 1));
    this.pageSize.set(queryParamNumber(params, 'pageSize', DEFAULT_PAGE_SIZE));
    this.dateFrom.set(queryParamString(params, 'dateFrom'));
    this.dateTo.set(queryParamString(params, 'dateTo'));
    this.productTypeId.set(queryParamString(params, 'productTypeId'));
    this.senderId.set(queryParamString(params, 'senderId'));
    this.shipmentStatusId.set(queryParamString(params, 'shipmentStatusId'));
    this.search.set(queryParamString(params, 'search'));
    const sort = queryParamString(params, 'sort');
    if (sort === 'oldest' || sort === 'newest') {
      this.sortOrder.set(sort);
    }
  }

  private syncQueryParams(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      replaceUrl: true,
      queryParams: {
        page: this.page() > 1 ? this.page() : null,
        pageSize: this.pageSize() !== DEFAULT_PAGE_SIZE ? this.pageSize() : null,
        dateFrom: this.dateFrom(),
        dateTo: this.dateTo(),
        productTypeId: this.productTypeId(),
        senderId: this.senderId(),
        shipmentStatusId: this.shipmentStatusId(),
        search: this.search(),
        sort: this.sortOrder() !== 'newest' ? this.sortOrder() : null,
      },
    });
  }

  private loadSenders(): void {
    this.sendersApi
      .list(1, SENDERS_FETCH_PAGE_SIZE)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => this.senders.set(response.items),
        error: () => this.senders.set([]),
      });
  }

  private load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.loadSubscription?.unsubscribe();
    this.loadSubscription = this.ordersApi
      .list(this.page(), this.pageSize(), {
        dateFrom: this.dateFrom(),
        dateTo: this.dateTo(),
        productTypeId: this.productTypeId(),
        senderId: this.senderId(),
        shipmentStatusId: this.selecting() ? NO_SHIPMENT_STATUS : this.shipmentStatusId(),
        search: this.search(),
        scanSheetRef: this.selecting() ? NO_SCAN_SHEET : null,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          const totalPages = Math.max(1, Math.ceil(response.total / this.pageSize()));
          if (this.page() > totalPages) {
            this.page.set(totalPages);
            this.syncQueryParams();
            this.load();
            return;
          }
          this.loading.set(false);
          this.orders.set(response.items);
          this.total.set(response.total);
        },
        error: () => {
          this.loading.set(false);
          this.error.set('Не вдалося завантажити список замовлень');
        },
      });
  }
}
