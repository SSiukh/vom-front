import { Injectable, computed, signal } from '@angular/core';
import type { Order } from '../models/order.model';

@Injectable()
export class RegistrySelection {
  private readonly selected = signal<ReadonlyMap<string, Order>>(new Map());

  readonly orders = computed(() => [...this.selected().values()]);
  readonly count = computed(() => this.selected().size);

  isSelected(orderId: string): boolean {
    return this.selected().has(orderId);
  }

  blockedReason(order: Order): string | null {
    if (!order.npWaybillRef) {
      return 'Немає ЕН';
    }
    if (order.scanSheetRef) {
      return 'Вже в реєстрі';
    }
    if (order.shipmentStatusId) {
      return 'Посилка вже має статус';
    }
    const first = this.orders()[0];
    if (first && order.senderId !== first.senderId) {
      return 'Інший відправник';
    }
    if (first && order.senderAddressRef !== first.senderAddressRef) {
      return 'Інша адреса відправлення';
    }
    return null;
  }

  toggle(order: Order): void {
    const next = new Map(this.selected());
    if (!next.delete(order.id)) {
      if (this.blockedReason(order) !== null) {
        return;
      }
      next.set(order.id, order);
    }
    this.selected.set(next);
  }

  clear(): void {
    this.selected.set(new Map());
  }
}
