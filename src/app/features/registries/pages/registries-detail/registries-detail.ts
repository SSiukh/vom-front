import { DatePipe } from '@angular/common';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { LucideChevronLeft, LucideDownload, LucideTrash2, LucideX } from '@lucide/angular';
import type { Subscription } from 'rxjs';
import { OrdersApiService } from '../../../../core/api/orders-api.service';
import { ScanSheetsApiService } from '../../../../core/api/scan-sheets-api.service';
import { FEATURE_ROUTES } from '../../../../core/routes.constants';
import { ConfirmDialog } from '../../../../shared/ui/confirm-dialog/confirm-dialog';
import { DEFAULT_PAGE_SIZE, Pagination } from '../../../../shared/ui/pagination/pagination';
import { downloadFile } from '../../../../shared/utils/download-file.util';
import { queryParamString } from '../../../../shared/utils/query-params.util';
import { scanSheetErrorMessage } from '../../../../shared/utils/scan-sheet-error.util';
import type { Order } from '../../../orders/models/order.model';
import type { ScanSheet } from '../../models/scan-sheet.model';
import { formatScanSheetDate } from '../../utils/scan-sheet-date.util';
import { DISBAND_CONFIRM_MESSAGE, PRINT_CONFIRM_MESSAGE } from '../../utils/scan-sheet-texts';

@Component({
  selector: 'app-registries-detail',
  imports: [
    DatePipe,
    ConfirmDialog,
    Pagination,
    LucideChevronLeft,
    LucideDownload,
    LucideTrash2,
    LucideX,
  ],
  templateUrl: './registries-detail.html',
})
export class RegistriesDetail {
  private readonly scanSheetsApi = inject(ScanSheetsApiService);
  private readonly ordersApi = inject(OrdersApiService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private ordersSubscription: Subscription | null = null;

  private readonly scanSheetRef = this.route.snapshot.paramMap.get('ref') ?? '';
  private readonly senderId = queryParamString(this.route.snapshot.queryParamMap, 'senderId') ?? '';

  protected readonly sheet = signal<ScanSheet | null>(null);
  protected readonly orders = signal<Order[]>([]);
  protected readonly total = signal(0);
  protected readonly page = signal(1);
  protected readonly pageSize = signal(DEFAULT_PAGE_SIZE);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);
  protected readonly confirmingPdf = signal(false);
  protected readonly confirmingDisband = signal(false);
  protected readonly removeTarget = signal<Order | null>(null);
  protected readonly busy = signal(false);

  protected readonly missing = signal(false);

  protected readonly actionsDisabled = computed(
    () => this.busy() || this.loading() || (this.sheet() === null && this.orders().length === 0),
  );
  protected readonly countMismatch = computed(() => {
    const sheet = this.sheet();
    return sheet !== null && !this.loading() && sheet.count !== this.total();
  });
  protected readonly removeMessage = computed(() => {
    const order = this.removeTarget();
    return order
      ? `ЕН ${order.npWaybillNumber ?? order.id} буде прибрано з реєстру. Замовлення та ЕН залишаться.`
      : '';
  });

  protected readonly formatDate = formatScanSheetDate;
  protected readonly printMessage = PRINT_CONFIRM_MESSAGE;
  protected readonly disbandMessage = DISBAND_CONFIRM_MESSAGE;

  constructor() {
    if (!this.senderId) {
      void this.router.navigate([FEATURE_ROUTES.registries], { replaceUrl: true });
      return;
    }
    this.load();
  }

  goBack(): void {
    void this.router.navigate([FEATURE_ROUTES.registries], {
      queryParams: { senderId: this.senderId },
    });
  }

  openOrder(order: Order): void {
    void this.router.navigate([FEATURE_ROUTES.orders, order.id]);
  }

  onRowSpaceKey(event: Event, order: Order): void {
    event.preventDefault();
    this.openOrder(order);
  }

  onPageChange(page: number): void {
    this.page.set(page);
    this.loadOrders();
  }

  onPageSizeChange(pageSize: number): void {
    this.pageSize.set(pageSize);
    this.page.set(1);
    this.loadOrders();
  }

  requestPdf(): void {
    if (this.sheet()?.printed) {
      this.downloadPdf();
      return;
    }
    this.confirmingPdf.set(true);
  }

  confirmPdf(): void {
    this.confirmingPdf.set(false);
    this.downloadPdf();
  }

  cancelPdf(): void {
    this.confirmingPdf.set(false);
  }

  requestDisband(): void {
    this.confirmingDisband.set(true);
  }

  cancelDisband(): void {
    this.confirmingDisband.set(false);
  }

  confirmDisband(): void {
    if (this.busy()) {
      return;
    }
    this.busy.set(true);
    this.actionError.set(null);
    this.scanSheetsApi
      .delete(this.scanSheetRef, this.senderId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.goBack();
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.confirmingDisband.set(false);
          this.actionError.set(scanSheetErrorMessage(error, 'Не вдалося розформувати реєстр'));
        },
      });
  }

  requestRemove(order: Order, event: Event): void {
    event.stopPropagation();
    this.removeTarget.set(order);
  }

  cancelRemove(): void {
    this.removeTarget.set(null);
  }

  confirmRemove(): void {
    const order = this.removeTarget();
    if (!order || this.busy()) {
      return;
    }
    this.busy.set(true);
    this.actionError.set(null);
    this.scanSheetsApi
      .removeOrders(this.scanSheetRef, this.senderId, [order.id])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.busy.set(false);
          this.removeTarget.set(null);
          if (result.failedOrderIds.length > 0) {
            this.actionError.set(['Нова Пошта не прибрала посилку', ...result.errors].join(': '));
          }
          this.load();
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.removeTarget.set(null);
          this.actionError.set(scanSheetErrorMessage(error, 'Не вдалося прибрати посилку'));
          this.load();
        },
      });
  }

  private downloadPdf(): void {
    if (this.busy()) {
      return;
    }
    const sheet = this.sheet();
    this.busy.set(true);
    this.actionError.set(null);
    this.scanSheetsApi
      .getPdf(this.scanSheetRef, this.senderId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (blob) => {
          this.busy.set(false);
          downloadFile(
            `registry-${sheet?.number ?? this.scanSheetRef}.pdf`,
            blob,
            'application/pdf',
          );
          if (!sheet?.printed) {
            this.load();
          }
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.actionError.set(scanSheetErrorMessage(error, 'Не вдалося завантажити PDF'));
        },
      });
  }

  private load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.scanSheetsApi
      .list(this.senderId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (scanSheets) => {
          const sheet = scanSheets.find((item) => item.ref === this.scanSheetRef) ?? null;
          this.sheet.set(sheet);
          this.missing.set(sheet === null);
          this.loadOrders();
        },
        error: (error: unknown) => {
          this.actionError.set(scanSheetErrorMessage(error, 'Не вдалося завантажити реєстр'));
          this.loadOrders();
        },
      });
  }

  private loadOrders(): void {
    this.loading.set(true);
    this.error.set(null);
    this.ordersSubscription?.unsubscribe();
    this.ordersSubscription = this.ordersApi
      .list(this.page(), this.pageSize(), {
        dateFrom: null,
        dateTo: null,
        productTypeId: null,
        senderId: this.senderId || null,
        shipmentStatusId: null,
        search: null,
        scanSheetRef: this.scanSheetRef,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ items, total }) => {
          const totalPages = Math.max(1, Math.ceil(total / this.pageSize()));
          if (this.page() > totalPages) {
            this.page.set(totalPages);
            this.loadOrders();
            return;
          }
          this.loading.set(false);
          this.orders.set(items);
          this.total.set(total);
        },
        error: () => {
          this.loading.set(false);
          this.error.set('Не вдалося завантажити замовлення реєстру');
        },
      });
  }
}
