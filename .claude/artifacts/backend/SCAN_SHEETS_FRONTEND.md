# Scan sheets (Nova Poshta registries): frontend handoff

The backend is implemented and covered by tests with Nova Poshta mocked.
Creating, removing, deleting and printing have **not** been run against the
live Nova Poshta API yet, so expect possible adjustments after the first
manual check.

A scan sheet ("реєстр") groups several parcels of one sender so they can be
handed over together. Its PDF carries the barcode. Nova Poshta stores the
registries; our database only marks the orders.

## Order model change

`OrderResponseDto` has a new field:

```ts
scanSheetRef: string | null;
```

`null` means the order is not in a registry.

## Endpoints

All require the usual auth token and are throttled at 20 requests per minute.
`senderId` is our sender id; `:ref` is the registry id (UUID).

| Request | Success | Response |
|---|---|---|
| `POST /scan-sheets` body `{ orderIds: string[] }` | 201 | `{ ref, number, addedOrderIds, failedOrderIds, errors }` |
| `GET /scan-sheets?senderId=` | 200 | `ScanSheet[]` |
| `GET /scan-sheets/:ref/print?senderId=` | 200 | PDF |
| `DELETE /scan-sheets/:ref/documents` body `{ senderId, orderIds }` | 200 | `{ removedOrderIds, failedOrderIds, errors }` |
| `DELETE /scan-sheets/:ref?senderId=` | 204 | empty |

```ts
interface ScanSheet {
  ref: string;
  number: string;
  dateTime: string; // "2026-12-12 15:07:14": space-separated, no time zone
  count: number;
  printed: boolean;
}
```

## Selecting orders

An order can be selected only if all of these hold:

- `npWaybillRef` is not `null`;
- `scanSheetRef` is `null`;
- it has the same `senderId` as the other selected orders;
- it has the same `senderAddressRef` as the other selected orders (a Nova
  Poshta rule: one sender is not enough).

After the first order is selected, disable the ones that do not match. The
backend checks the same rules and answers 400. `orderIds` must be non-empty
and without duplicates.

## Filtering orders by registry

`GET /orders` accepts `scanSheetRef`, combinable with the other filters and
paginated as usual:

- `scanSheetRef=<ref>`: the orders of one registry, for a detail view and the
  "remove parcel" action. The total can differ from the registry's `count` if
  parcels were changed in the Nova Poshta cabinet.
- `scanSheetRef=none`: orders outside any registry, for the selection screen.
  Combine with `senderId` and `shipmentStatusId=none`. Run
  `PATCH /orders/sync-statuses` first: statuses do not update on their own,
  and some Nova Poshta codes map to no status.

There is no filter by `senderAddressRef`, so match the address on the client.

## Behaviour to handle

- **Partial success.** `POST` returns 201 even if Nova Poshta rejected some
  parcels. Always check `failedOrderIds` and show `errors` (texts come from
  Nova Poshta as they are). The same applies to removing orders.
- **Printing may lock the registry.** The Nova Poshta cabinet forbids adding
  and removing parcels after printing; whether the API does too is unknown. Do
  not open the PDF automatically after creation. Make it an explicit button,
  and warn that the contents should be final.
- **PDF download.** The route needs the auth header, so a plain link will not
  work. Request it with `responseType: 'blob'`, the same way as
  `GET /orders/:id/label` in `orders-api.service.ts`.
- **DELETE with a body.** Removing orders needs
  `http.delete(url, { body: { senderId, orderIds } })`.
- **Refresh data.** After create, remove, delete and after loading the
  registry list, reload the orders: their `scanSheetRef` may have changed.
- **Changes made in the Nova Poshta cabinet.** A registry deleted there is
  unmarked on the next `GET /scan-sheets` for that sender. A single parcel
  removed there stays marked until the whole registry is deleted.
- **Deleting and editing orders** works as before, including orders in a
  registry. Nova Poshta may refuse to delete the waybill of such an order; the
  existing error for a failed waybill removal applies.
- **Deleting a registry** keeps the parcels and waybills. Ask for
  confirmation.

## Errors

The usual error envelope. For validation and business rules:

- 400: order not found, no waybill, different sender or address, already in a
  registry, or a Nova Poshta refusal;
- 502 on print: Nova Poshta did not return a PDF;
- 429: throttled.

With `responseType: 'blob'` the error body also arrives as a `Blob`.

## Current limitations

- Parcels cannot be added to an existing registry.
- The registry number is not stored on the order. To show it, match
  `scanSheetRef` with `ref` from the sender's registry list.
