import { TestBed } from '@angular/core/testing';
import type { Order } from '../models/order.model';
import { RegistrySelection } from './registry-selection.service';

describe('RegistrySelection', () => {
  let selection: RegistrySelection;

  const order = (id: string, overrides: Partial<Order> = {}) =>
    ({
      id,
      senderId: 's1',
      senderAddressRef: 'a1',
      npWaybillRef: `ref-${id}`,
      scanSheetRef: null,
      shipmentStatusId: null,
      ...overrides,
    }) as Order;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [RegistrySelection] });
    selection = TestBed.inject(RegistrySelection);
  });

  it('blocks orders without a waybill, with a status or already in a registry', () => {
    expect(selection.blockedReason(order('1', { npWaybillRef: null }))).toBe('Немає ЕН');
    expect(selection.blockedReason(order('1', { scanSheetRef: 'r' }))).toBe('Вже в реєстрі');
    expect(selection.blockedReason(order('1', { shipmentStatusId: 'x' }))).toBe(
      'Посилка вже має статус',
    );
  });

  it('lets the first selected order fix the sender and address', () => {
    selection.toggle(order('1'));

    expect(selection.blockedReason(order('2'))).toBeNull();
    expect(selection.blockedReason(order('3', { senderId: 's2' }))).toBe('Інший відправник');
    expect(selection.blockedReason(order('4', { senderAddressRef: 'a2' }))).toBe(
      'Інша адреса відправлення',
    );
  });

  it('ignores a blocked order and deselects on a second toggle', () => {
    selection.toggle(order('1'));
    selection.toggle(order('2', { senderId: 's2' }));
    expect(selection.count()).toBe(1);

    selection.toggle(order('1'));
    expect(selection.count()).toBe(0);
  });

  it('clears the selection', () => {
    selection.toggle(order('1'));
    selection.clear();

    expect(selection.orders()).toEqual([]);
  });
});
