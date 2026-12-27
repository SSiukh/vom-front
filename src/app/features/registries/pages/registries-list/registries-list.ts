import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { LucideClipboardList, LucideDownload, LucideTrash2 } from '@lucide/angular';
import type { Subscription } from 'rxjs';
import { ScanSheetsApiService } from '../../../../core/api/scan-sheets-api.service';
import { SendersApiService } from '../../../../core/api/senders-api.service';
import { FEATURE_ROUTES } from '../../../../core/routes.constants';
import { ConfirmDialog } from '../../../../shared/ui/confirm-dialog/confirm-dialog';
import { downloadFile } from '../../../../shared/utils/download-file.util';
import { queryParamString } from '../../../../shared/utils/query-params.util';
import { scanSheetErrorMessage } from '../../../../shared/utils/scan-sheet-error.util';
import type { Sender } from '../../../senders/models/sender.model';
import type { ScanSheet } from '../../models/scan-sheet.model';
import { formatScanSheetDate } from '../../utils/scan-sheet-date.util';
import { DISBAND_CONFIRM_MESSAGE, PRINT_CONFIRM_MESSAGE } from '../../utils/scan-sheet-texts';

const SENDERS_FETCH_PAGE_SIZE = 100;

@Component({
  selector: 'app-registries-list',
  imports: [ConfirmDialog, LucideClipboardList, LucideDownload, LucideTrash2],
  templateUrl: './registries-list.html',
})
export class RegistriesList {
  private readonly scanSheetsApi = inject(ScanSheetsApiService);
  private readonly sendersApi = inject(SendersApiService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private loadSubscription: Subscription | null = null;

  protected readonly senders = signal<Sender[]>([]);
  protected readonly senderId = signal<string | null>(null);
  protected readonly scanSheets = signal<ScanSheet[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);
  protected readonly printTarget = signal<ScanSheet | null>(null);
  protected readonly disbandTarget = signal<ScanSheet | null>(null);
  protected readonly busy = signal(false);

  protected readonly formatDate = formatScanSheetDate;
  protected readonly printMessage = PRINT_CONFIRM_MESSAGE;
  protected readonly disbandMessage = DISBAND_CONFIRM_MESSAGE;

  constructor() {
    this.loadSenders();
  }

  selectSender(senderId: string): void {
    if (senderId === this.senderId()) {
      return;
    }
    this.senderId.set(senderId);
    this.scanSheets.set([]);
    this.actionError.set(null);
    this.syncQueryParams();
    this.load();
  }

  openDetail(sheet: ScanSheet): void {
    void this.router.navigate([FEATURE_ROUTES.registries, sheet.ref], {
      queryParams: { senderId: this.senderId() },
    });
  }

  onRowSpaceKey(event: Event, sheet: ScanSheet): void {
    event.preventDefault();
    this.openDetail(sheet);
  }

  requestPdf(sheet: ScanSheet, event: Event): void {
    event.stopPropagation();
    if (sheet.printed) {
      this.downloadPdf(sheet);
      return;
    }
    this.printTarget.set(sheet);
  }

  confirmPdf(): void {
    const sheet = this.printTarget();
    this.printTarget.set(null);
    if (sheet) {
      this.downloadPdf(sheet);
    }
  }

  cancelPdf(): void {
    this.printTarget.set(null);
  }

  requestDisband(sheet: ScanSheet, event: Event): void {
    event.stopPropagation();
    this.disbandTarget.set(sheet);
  }

  cancelDisband(): void {
    this.disbandTarget.set(null);
  }

  confirmDisband(): void {
    const sheet = this.disbandTarget();
    const senderId = this.senderId();
    if (!sheet || !senderId || this.busy()) {
      return;
    }
    this.busy.set(true);
    this.actionError.set(null);
    this.scanSheetsApi
      .delete(sheet.ref, senderId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.disbandTarget.set(null);
          this.load();
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.disbandTarget.set(null);
          this.actionError.set(scanSheetErrorMessage(error, 'Не вдалося розформувати реєстр'));
          this.load();
        },
      });
  }

  private downloadPdf(sheet: ScanSheet): void {
    const senderId = this.senderId();
    if (!senderId || this.busy()) {
      return;
    }
    this.busy.set(true);
    this.actionError.set(null);
    this.scanSheetsApi
      .getPdf(sheet.ref, senderId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (blob) => {
          this.busy.set(false);
          downloadFile(`registry-${sheet.number}.pdf`, blob, 'application/pdf');
          if (!sheet.printed) {
            this.load();
          }
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.actionError.set(scanSheetErrorMessage(error, 'Не вдалося завантажити PDF'));
        },
      });
  }

  private loadSenders(): void {
    this.sendersApi
      .list(1, SENDERS_FETCH_PAGE_SIZE)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ items }) => {
          this.senders.set(items);
          const requested = queryParamString(this.route.snapshot.queryParamMap, 'senderId');
          const initial =
            items.find((sender) => sender.id === requested) ??
            items.find((sender) => sender.isActive) ??
            items[0];
          if (!initial) {
            this.loading.set(false);
            return;
          }
          this.senderId.set(initial.id);
          this.load();
        },
        error: () => {
          this.loading.set(false);
          this.error.set('Не вдалося завантажити відправників');
        },
      });
  }

  private load(): void {
    const senderId = this.senderId();
    if (!senderId) {
      return;
    }
    this.loading.set(true);
    this.error.set(null);
    this.loadSubscription?.unsubscribe();
    this.loadSubscription = this.scanSheetsApi
      .list(senderId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (scanSheets) => {
          this.loading.set(false);
          this.scanSheets.set(scanSheets);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(scanSheetErrorMessage(error, 'Не вдалося завантажити реєстри'));
        },
      });
  }

  private syncQueryParams(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      replaceUrl: true,
      queryParams: { senderId: this.senderId() },
    });
  }
}
