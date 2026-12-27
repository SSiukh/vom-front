# vom-back — Architecture & API Reference

Canonical reference for how `vom-back` is built and how every client-facing
endpoint works. Field-level frontend page specs live in
`.claude/artifacts/frontend/VOM_SYSTEMS.md`; the MongoDB schema lives in
`.claude/artifacts/data-base/DATA-BASE.md`. This document is the bridge
between them: what HTTP surface the backend actually exposes, module by
module. `.claude/skills/backend-api-integration/SKILL.md` covers the
cross-cutting *procedure* (auth flow, conventions, error shape) — this doc
is the exhaustive per-endpoint reference it points to.

## 1. Tech stack & runtime

- **Framework:** NestJS 11 (`@nestjs/common`/`core` ^11), TypeScript.
- **Database:** MongoDB via Prisma Client ^6.19 (pinned — not v7).
- **Auth:** hand-written `JwtService`-based guard (no Passport), Argon2id
  password hashing, TOTP 2FA (`otplib` v13) + 10 SHA-256-hashed recovery
  codes, stateful/rotating refresh tokens.
- **File storage:** Cloudinary (product photos only).
- **External API:** Nova Poshta (`api.novaposhta.ua`) — sender verification,
  address lookups, waybill create/update/delete, shipment status.
- **Validation:** global `class-validator`/`class-transformer`
  `ValidationPipe` (`whitelist`, `forbidNonWhitelisted`, `transform`).
- **Docs:** `@nestjs/swagger`, served at `/api/docs` outside production.
- **Rate limiting:** `@nestjs/throttler`, app-wide default 60 req/min/IP,
  tighter per-route limits on Nova-Poshta-calling and auth routes.
- **Tests:** Jest (unit, colocated `*.spec.ts`) + a real e2e suite against
  a live Atlas dev database (`test/*.e2e-spec.ts`).

### Required environment variables (`.env`)

| Variable | Used by | Notes |
|---|---|---|
| `DATABASE_URL` | Prisma | MongoDB Atlas connection string |
| `JWT_SECRET` | Auth | Fails fast at boot if unset |
| `ENCRYPTION_KEY` | `EncryptionService` | 64-char hex (32 bytes), AES-256-GCM — encrypts `Sender.apiKey`, `User.twoFaSecret` at rest |
| `CLOUDINARY_CLOUD_NAME` / `CLOUDINARY_API_KEY` / `CLOUDINARY_API_SECRET` | Products photo upload | |
| `NP_TEST_API_KEY` | e2e tests only | Not read by app code at runtime |
| `PORT` | `main.ts` | Optional, defaults to `3000` |
| `NODE_ENV` | `main.ts` | Swagger only mounts when this is **not** `'production'` |

### Running it

```
npm run start:dev        # dev server, watch mode
npm run create-admin     # standalone CLI to create the first User (never via prisma/seed.ts)
npx prisma db seed       # seeds all 7 dictionary collections
npm test                 # unit tests
npm run test:e2e         # e2e tests (needs NODE_OPTIONS=--experimental-vm-modules, already in the script)
```

## 2. Module map

```
src/
├── auth/            login, 2FA (setup/confirm/verify), refresh, logout — global auth guard lives here
├── senders/         Nova Poshta sender accounts (one active at a time)
├── products/        catalog products (Cloudinary photo upload)
├── orders/          order wizard, Nova Poshta waybill lifecycle, stock
├── expenses/        simple expense ledger
├── crm/             read-only aggregated Orders view (own module, not bolted onto orders/)
├── dashboard/       read-only analytics (revenue/expenses/shipment-status breakdowns)
├── dictionaries/    read-only довідники (6 lookup collections)
├── nova-poshta/     Nova Poshta API client + address-lookup endpoints
├── cloudinary/      upload service (used by products/)
├── prisma/          PrismaService (@Global())
├── shared/          AllExceptionsFilter, ParseObjectIdPipe, EncryptionService
├── core/            CoreModule: Config/Prisma/Throttler + global filter/guard wiring
├── app.controller.ts / app.service.ts   → GET /ping only
└── main.ts
```

Every feature module is self-contained (own `dto/`, `entities/`,
`*.controller.ts`, `*.service.ts`, `*.module.ts`) per
`nestjs-project-structure`. `AuthModule` registers the global `JwtAuthGuard`
itself (as `APP_GUARD`); `CoreModule` owns `ConfigModule`, `PrismaModule`,
`ThrottlerModule`, and the global exception filter/IP throttler guard.

## 3. Auth — full flow and every route

**Procedure and gotchas are in `backend-api-integration` skill — read that
first.** This section is the field-level reference for each route.

All `/auth/*` routes are `@ApiTags('auth')`, base path `/auth`.

| Method & path | Auth | Throttle | Body | Response |
|---|---|---|---|---|
| `POST /auth/login` | Public | 10/min/IP + account lockout (10 fails/15min) | `LoginDto {login, password}` | `LoginResponseDto` |
| `POST /auth/2fa/verify-login` | Public | 10/min/IP + account lockout | `VerifyLoginDto {pendingToken, code}` | `TokenPairResponseDto` |
| `POST /auth/refresh` | Public | 10/min/IP | `RefreshDto {refreshToken}` | `TokenPairResponseDto` |
| `POST /auth/logout` | **Protected, 2FA required** | default | — | `204 No Content` |
| `POST /auth/2fa/setup` | Protected, **2FA gate skipped** | default | — | `SetupTwoFaResponseDto` |
| `POST /auth/2fa/confirm` | Protected, **2FA gate skipped** | default | `ConfirmTwoFaDto {code}` | `ConfirmTwoFaResponseDto` |
| `GET /auth/2fa/status` | Protected, **2FA gate skipped** | default | — | `TwoFaStatusResponseDto` |

**DTOs:**

```ts
LoginDto            { login: string; password: string }
LoginResponseDto     { requiresTwoFa: boolean; pendingToken?: string; accessToken?: string; refreshToken?: string }
VerifyLoginDto        { pendingToken: string; code: string }  // code = TOTP or a recovery code
TokenPairResponseDto  { accessToken: string; refreshToken: string }
RefreshDto            { refreshToken: string }
SetupTwoFaResponseDto { qrCodeDataUrl: string; secret: string }  // qrCodeDataUrl is a full data:image/png;base64 URI
ConfirmTwoFaDto       { code: string }
ConfirmTwoFaResponseDto { recoveryCodes: string[] }  // 10 codes, shown once only, never retrievable again
TwoFaStatusResponseDto { twoFaEnabled: boolean }
```

**Token lifetimes:** access 15 min, refresh 7 days. Refresh tokens are
stateful (hashed on `User.refreshTokenHash`) and rotate on every use;
reusing an already-rotated one revokes the session.

**Errors this module can throw** (beyond generic validation 400s):
- `401 "Invalid login or password"` — wrong credentials, or unknown login
  (deliberately identical message/timing for both, to avoid username
  enumeration).
- `429` — account lockout or IP throttle, message
  `"Too many failed attempts — try again later"`.
- `401 "Invalid or expired token"` / `"Invalid token type"` — malformed/
  wrong-kind JWT passed to `verify-login`/`refresh`.
- `401 "Refresh token is invalid or has already been used"` — reused/stale
  refresh token; session is revoked, must log in again.
- `403 "Two-factor authentication setup is required before using this endpoint"`
  — global guard, any non-exempt route, when `twoFaEnabled=false`.
- `400 "Start 2FA setup (POST /auth/2fa/setup) first"` / `"Invalid confirmation code"`
  — from `2fa/confirm` if setup was never started or the code is wrong.

## 4. Senders (`/senders`)

One "sender" = one Nova Poshta account/API key this business ships from.
**Only one sender can be `isActive` at a time** — `activate()` atomically
deactivates every other row first.

**The sender always drops packages off at a відділення (warehouse) —
never a street-address door pickup.** This is a real, confirmed business
rule (not a technical default): Nova Poshta's `Counterparty.
getCounterpartyAddresses` API returns the counterparty's registered
*street* address, which is a different thing from the warehouse the
business actually uses to ship from, and there is no NP API that exposes
"the one warehouse pinned in the NP web cabinet's 'Мої адреси' section" —
that's an NP-web-cabinet-only concept, not retrievable via their JSON API
(confirmed by testing against a real account: `getCounterpartyAddresses`
returned a street address, and `Counterparty.getCounterparties` doesn't
return a usable city for a `PrivatePerson` counterparty either). So the
pickup warehouse is **entered manually** by the admin (city search +
warehouse select — the same `GET /nova-poshta/warehouses` mechanism the
Orders wizard already uses for the recipient side), not auto-fetched.

| Method & path | Throttle | Body/Query | Response |
|---|---|---|---|
| `GET /senders` | default | `?page&pageSize` | `ListSendersResponseDto` |
| `POST /senders/verify` | 5/min | `VerifySenderDto {apiKey}` | `SenderVerificationResultDto {fullName, phone}` |
| `POST /senders` | 5/min | `CreateSenderDto {apiKey, cityRef?, warehouseRef?}` | `SenderResponseDto` |
| `PATCH /senders/:id/activate` | default | — | `SenderResponseDto` |
| `PATCH /senders/:id/refresh` | 5/min | — | `SenderResponseDto` |
| `PATCH /senders/:id/warehouse` | 5/min | `SetSenderWarehouseDto {cityRef, warehouseRef}` | `SenderResponseDto` |
| `DELETE /senders/:id` | default | — | `204` (soft delete — sets `isDeactivated`) |
| `GET /senders/:id/addresses` | default | — | `SenderAddressResponseDto[] {npAddressRef, description}` (currently always 0 or 1 entries — the one configured pickup warehouse) |

`fullName`/`phone`/Nova-Poshta refs are **always** resolved server-side from
the real Nova Poshta account via the `apiKey` — never accept them as client
input. `cityRef`/`warehouseRef` on create (and on `PATCH .../warehouse`)
are validated server-side against a live `GET /nova-poshta/warehouses`
call for that city — `warehouseRef: 'unknown-warehouse-ref' → 400
"Unknown warehouse for the given city"` if it doesn't resolve; the stored
`description` always comes from that live lookup too, never from client
input. `verify` is a pure dry-run (doesn't persist anything) so the
frontend can show "this is who you're about to add" before committing to
`POST /senders`. `refresh` only re-pulls identity (name/phone/NP refs) —
it does **not** touch the configured pickup warehouse; use
`PATCH /senders/:id/warehouse` to change that. `SenderResponseDto`:
`{id, fullName, phone, isActive, createdAt, updatedAt}`.

`cityRef`/`warehouseRef` on **create** are optional — a sender can be
created identity-only, with no pickup address yet (`addresses: []`,
`GET /senders/:id/addresses` returns `[]`), and given one later via
`PATCH /senders/:id/warehouse`. They must be given **together or not at
all** — `cityRef` without `warehouseRef` (or vice versa) is rejected with
`400`. A sender with no address can't be used on an order yet
(`POST /orders` requires a valid `senderAddressRef`) until its warehouse is
set.

## 5. Products (`/products`)

**Multipart only** for create/update — see the skill doc's "File upload"
section for the exact form-field mechanics.

| Method & path | Body | Response |
|---|---|---|
| `GET /products` | `?page&pageSize&typeId&name&sortOrder` | `ListProductsResponseDto` |
| `GET /products/:id` | — | `ProductResponseDto` |
| `POST /products` | multipart: `photo` (required) + `CreateProductDto` fields | `ProductResponseDto` |
| `PATCH /products/:id` | multipart: `photo` (optional) + partial `CreateProductDto` fields | `ProductResponseDto` |
| `DELETE /products/:id` | — | `204` (hard delete) |

```ts
CreateProductDto { typeId: string; name: string; price: number; promoPrice?: number; stockQuantity: number }
ProductResponseDto { id; typeId; name; photoUrl; price; promoPrice: number|null; stockQuantity; createdAt; updatedAt }
```

`typeId` must reference a **non-custom** `product_types` row (`isCustom:
false`) — creating/editing a catalog product against the custom type
("Кастомна наклейка") is rejected: `400 "Cannot create or edit a catalog
product with the custom product type"`. Photo validated server-side by
real magic-number sniffing (jpeg/png/webp), 5MB max; if the DB write fails
after a successful upload, the just-uploaded Cloudinary asset is deleted
automatically (no orphaned images).

`name` (optional, max 100 chars) does a case-insensitive substring search
over the product name, combinable with `typeId`. Regex metacharacters in
the value are escaped server-side, so it is always a literal substring
match, never a pattern.

`sortOrder` (optional, `asc`|`desc`) sorts the list by `stockQuantity`
instead of the default `createdAt desc`; combinable with `typeId`/`name`.

## 6. Orders (`/orders`)

The largest module — a multi-step wizard collapsed into one `Order`
document, with Nova Poshta waybill creation/update/deletion kept in sync.

| Method & path | Throttle | Body/Query | Response |
|---|---|---|---|
| `POST /orders` | 20/min | `CreateOrderDto` | `OrderResponseDto` |
| `GET /orders` | default | `?page&pageSize&dateFrom&dateTo&productTypeId&senderId&shipmentStatusId&search&scanSheetRef` | `ListOrdersResponseDto` |
| `GET /orders/:id` | default | — | `OrderResponseDto` |
| `GET /orders/:id/label` | 20/min | — | Nova Poshta waybill label, 100x100mm sticker PDF (`Content-Type: application/pdf`, binary body) |
| `PATCH /orders/:id` | 20/min | `UpdateOrderDto` (all fields optional) | `OrderResponseDto` |
| `PATCH /orders/:id/sync-status` | 20/min | — | `OrderResponseDto` (manual Nova Poshta status pull, no polling) |
| `PATCH /orders/sync-statuses` | 20/min | — | `BulkSyncStatusResponseDto {totalOrders, updatedCount, unmappedCount}` (syncs every order with a waybill, grouped by sender) |
| `PATCH /orders/:id/status-flags` | default | `SetOrderStatusFlagsDto {isPacked?, isOutOfStock?, isSettled?}` | `OrderResponseDto` |
| `DELETE /orders/:id` | 20/min | — | `204` |

`productTypeId` (optional) filters to orders containing at least one line
item of that product type — the same `items: { some: { productTypeId } }`
mechanism as the CRM table's identical filter (§8).

`senderId` (optional, Mongo id from `GET /senders`) filters to that sender's
orders; combinable with every other filter (AND). Malformed id → `400`;
a well-formed id matching nothing → an empty list, not a 404. Note
`GET /senders` hides deactivated senders, so a deactivated sender's old
orders can't be reached through a dropdown built from it.

`search` (optional, max 100 chars) — case-insensitive substring search over
the waybill number (`npWaybillNumber`) and the recipient's last/first/middle
name. It is split on whitespace and **every** word must match somewhere
(waybill number or any name part), so `Іваненко Іван` finds that recipient
regardless of field order; regex metacharacters are matched literally.
Combinable with all other filters (AND). The identical `search` param exists
on `GET /crm/table` (§8).

**`GET /orders/:id/label`** proxies a Nova Poshta waybill label (100x100mm
sticker PDF containing the barcode and waybill number — the same barcode
shown in the Nova Poshta app) for printing. 400 if the order has no waybill yet
(`npWaybillNumber` is `null`) or if its sender no longer exists. This is NOT
a JSON `calledMethod` on `api.novaposhta.ua/v2.0/json/` like the rest of
this integration — Nova Poshta's label printing is a separate mechanism, an
authenticated GET to `my.novaposhta.ua` with the decrypted sender apiKey
embedded directly in the URL path, confirmed live against a real account.
Because that apiKey must never reach the frontend, this endpoint fetches
the PDF server-side and streams the bytes back
(`StreamableFile`, `inline` disposition) rather than returning a redirect
link or the apiKey itself. Nova Poshta does not signal errors via HTTP
status on that mechanism (an invalid key silently returns its business-
cabinet HTML with `200`, an unknown waybill number returns an empty `200`
body), so the backend validates the response by content-type and non-empty
body and raises a `502` (`BadGatewayException`) if that check fails —
treat a `502` from this endpoint as "Nova Poshta's label service didn't
return a usable PDF," not as this backend being down.

`shipmentStatusId` (optional) filters to orders with that shipment status.
Besides a Mongo id from `GET /dictionaries/shipment-statuses`, it also
accepts the literal `"none"` for orders that haven't received a status yet.
Malformed value (not `"none"` and not a valid id) → `400`.

```ts
CreateOrderDto {
  shipmentTypeId: string; paymentTypeId: string;
  partialAmount?: number;           // required only if paymentType.code === 'partial'
  items: OrderItemDto[];            // ArrayMinSize(1)
  senderId: string; senderAddressRef: string;  // one of GET /senders/:id/addresses — the sender's configured pickup warehouse
  recipient: RecipientDto;          // {phone (UA format), lastName, firstName, middleName?}
  deliveryTypeId: string;
  deliveryDetails: DeliveryDetailsDto;  // {cityRef, warehouseRef?, streetRef?, house?, apartment?, postomatRef?}
}
OrderItemDto {
  productTypeId: string;
  productId?: string;    // required unless the product type is custom
  name?: string;         // required only for the custom product type (no catalog row to name it from)
  price?: number;        // required only for the custom product type
  quantity: number;      // >= 1
  isPromo?: boolean;     // sell at the catalog product's promoPrice, only if it has one
}
UpdateOrderDto {
  shipmentTypeId?; paymentTypeId?; partialAmount?;
  items?: OrderItemDto[];   // full replacement of the line-item list, not a patch
}
```

`OrderResponseDto` includes the resolved `totalAmount` (server-computed,
never trust a client value), the embedded `items[]` (each with a captured
`nameSnapshot`/`photoUrlSnapshot`/`price` at order-creation time — these
don't change retroactively if the underlying product changes later),
`recipient`, `deliveryDetails`, and `npWaybillNumber`/`npWaybillRef`/
`shipmentStatusId` (all nullable until the Nova Poshta call completes).

`PATCH /orders/sync-statuses` batches this same pull across every order
that has a waybill number, grouped by sender (one Nova Poshta call per
sender rather than per order). A Nova Poshta API failure (e.g. `apiKey`
rejected) surfaces as a `400` from the underlying `callMethod` helper,
not a `502` — this endpoint has no compensating-transaction/cleanup step
that could fail independently, unlike waybill create/update/delete.

**`isPacked`/`isOutOfStock`/`isSettled` are a separate, manual status axis — not
Nova Poshta tracking.** `shipmentStatusId` is auto-synced from real NP
tracking events (Доставлено/Відправлено/Отримано/Відмовлено/
Переадресовано) via `PATCH /orders/:id/sync-status`; `isPacked`
("Спаковано") and `isOutOfStock` ("Відсутній товар") are plain booleans
(default `false`) with no dictionary/enum behind them and no connection
to Nova Poshta —
the operator sets them directly via `PATCH /orders/:id/status-flags`
(any of the three, independently) once fulfillment work on the order actually
starts, sometime after creation. `isSettled` ("гроші розібрано і все потрібне
скинуто") is the same kind of boolean (default `false`), set manually once the
money side of the order is resolved and everything due has been transferred.
The frontend owns the label/UI for these; the backend just stores and returns
the three flags.

**Payment types and cash-on-delivery (накладений платіж):** three
`payment_types` codes drive what Nova Poshta is told to collect on
delivery — `full` → nothing (fully prepaid), `cod` → the entire
`totalAmount`, `partial` → exactly `partialAmount` (the still-owed balance;
must not exceed `totalAmount`, enforced server-side).

**Delivery types:** `deliveryTypeId` of code `'address'` (door-to-door to
the recipient) is **permanently rejected** — `400 "Door-to-door ('Адреса')
delivery is not supported yet..."` — this is a real, permanent business/API
limitation, not a temporary gap; only `warehouse`/`postomat` recipient
delivery is supported. The corresponding `deliveryDetails` field
(`warehouseRef` or `postomatRef`) is required depending on which one.

**Editing after a waybill exists:** only shipment type, payment type/
`partialAmount`, and items are editable via `PATCH` — the
recipient, delivery type/details, sender, and sender address are
**permanently non-editable** once set (Nova Poshta's own API has no path to
change them after the waybill's one-shot creation). Sending them in
`UpdateOrderDto` is a 400 (not a declared field).

**Errors specific to this module:**
- `400` — unknown shipment/payment/delivery type id; missing
  warehouse/postomat ref for the chosen delivery type; sender/sender-address
  not found or deactivated; `partialAmount` missing (when required) or
  exceeding `totalAmount`; not enough stock (including under a detected
  concurrent-order race).
- `502` — the Order/stock DB change succeeded, but the paired Nova Poshta
  waybill create/update/delete call (or its revert-on-failure/cleanup
  attempt) failed — needs manual follow-up in Nova Poshta, see the skill
  doc's checklist.

## 6a. Scan sheets (`/scan-sheets`) — Nova Poshta registries

Nova Poshta is the source of truth: registries are not stored in the database,
only `Order.scanSheetRef` marks membership (returned on `OrderResponseDto`).
All routes are authenticated and throttled at 20/min.

| Route | Input | Output |
|---|---|---|
| `POST /scan-sheets` | `{orderIds}` | `{ref, number, addedOrderIds, failedOrderIds, errors}` |
| `GET /scan-sheets?senderId=` | — | `[{ref, number, dateTime, count, printed}]` |
| `GET /scan-sheets/:ref/print?senderId=` | — | `application/pdf` |
| `DELETE /scan-sheets/:ref/documents` | `{senderId, orderIds}` | `{removedOrderIds, failedOrderIds, errors}` |
| `DELETE /scan-sheets/:ref?senderId=` | — | 204 |

- All orders in one registry need a waybill, the same sender and the same
  sender address.
- `scanSheetRef=<ref>` / `scanSheetRef=none` on `GET /orders` filters by
  registry membership.
- `POST` can succeed partially: always check `failedOrderIds`.
- Printing can lock a registry on the Nova Poshta side: their cabinet refuses
  adding and removing parcels once it is printed. Not verified for the API.
  Request the PDF only when the registry is final.
- Deleting or editing an order is not restricted by registry membership.
- A registry deleted in the Nova Poshta cabinet has its marks cleared on the
  next `GET /scan-sheets` of that sender. A single parcel removed in the
  cabinet keeps its mark, so `POST /scan-sheets` rejects that order with 400
  until the registry itself is deleted.

## 7. Expenses (`/expenses`)

Plain CRUD, no external calls, no throttle beyond the app default.

| Method & path | Body/Query | Response |
|---|---|---|
| `POST /expenses` | `CreateExpenseDto {typeId, name?, amount, brand?}` | `ExpenseResponseDto` |
| `GET /expenses` | `?page&pageSize` | `ListExpensesResponseDto` |
| `GET /expenses/:id` | — | `ExpenseResponseDto` |
| `PATCH /expenses/:id` | partial `CreateExpenseDto` | `ExpenseResponseDto` |
| `DELETE /expenses/:id` | — | `204` (hard delete) |

`name` is only meaningful (and only stored) when the effective
`expense_types` row has `requiresName: true` (currently just "Інше") — a
`name` sent for any other type is silently dropped, not rejected; switching
*away* from a `requiresName` type on update clears any previously-stored
name.

`brand?: 'vom' | 'm' | null` — which business group the expense belongs to;
omitted or `null` means **shared** (split across both groups, not counted
against either on the group-scoped Dashboard view). On `PATCH`, omitting
`brand` leaves it untouched; sending an explicit `null` clears it back to
shared. Expenses created before this field existed have no `brand` at all
and are also treated as shared.

## 8. CRM table (`GET /crm/table`)

Read-only, aggregated view over Orders — its own module/DTO shape, not
`OrderResponseDto` reused.

Query (`ListCrmQueryDto`): `page`, `pageSize`, `dateFrom`, `dateTo`,
`productTypeId` (orders containing at least one line item of that type),
`shipmentStatusId`, `search` (same semantics as on `GET /orders`),
`sortOrder` (`'asc'|'desc'`, by `createdAt`, default `desc`).

Response (`ListCrmResponseDto`): `{ items: CrmRowResponseDto[], total,
totalAmountSum }` — `totalAmountSum` is the sum over the **entire filtered
set**, not just the current page (computed via a separate aggregate query
run in parallel with the paginated one).

```ts
CrmRowResponseDto {
  id; createdAt; npWaybillNumber: string|null; paymentTypeId;
  recipientFullName: string; recipientPhone: string; totalAmount;
  shipmentStatusId: string|null; productTypeIds: string[]; // deduplicated across the order's items
}
```

## 9. Dashboard (`GET /dashboard`)

Read-only analytics. Query: `dateFrom?`, `dateTo?` (both optional — omit
for all-time), `brand?: 'vom' | 'm'` (optional — omit for the combined
view across both groups).

```ts
DashboardResponseDto {
  totalRevenue: number; totalExpenses: number; profit: number; // realizedRevenue - totalExpenses
  realizedRevenue: number; // sum of totalAmount for orders with shipmentStatus "received" — money actually in hand
  pendingRevenue: number;  // sum for orders with no status yet, or "shipped"/"delivered"/"redirected" — deal still alive
  lostRevenue: number;     // sum for orders with shipmentStatus "refused" — deal fell through
  orderCount: number;
  sharedExpenses: number | null; // sum of brand:null expenses in the period; null unless `brand` is given
  revenueByDay: { date: string /* YYYY-MM-DD */; revenue: number }[];
  expensesByCategory: { expenseTypeId; label; amount }[];       // always includes every expense_type, even at 0
  shipmentStatusBreakdown: { shipmentStatusId; label; count }[]; // always includes every shipment_status, even at 0
}
```

**All dates are Kyiv time (`Europe/Kiev`).** `dateFrom`/`dateTo` (on
`GET /dashboard`, `GET /orders` and `GET /crm/table`): a date-only value
(`YYYY-MM-DD`, what a date input sends) means the whole Kyiv calendar day —
`dateFrom` starts at that day's 00:00 Kyiv time, `dateTo` runs through that
day's last millisecond (so `dateFrom=dateTo=2026-09-25` is exactly 25 Sept
Kyiv time, inclusive). A full ISO timestamp is used as-is, as an absolute
instant. `revenueByDay` buckets orders by their **Kyiv** calendar day
(`date` is `YYYY-MM-DD` in Kyiv), so an order placed at 00:30 Kyiv counts
toward that day, not the previous UTC day. Orders with `shipmentStatusId:
null` (not yet synced) count toward `orderCount`/`totalRevenue` but are
excluded from every status bucket.

**`realizedRevenue`/`pendingRevenue`/`lostRevenue` always partition
`totalRevenue`** — `totalRevenue === realizedRevenue + pendingRevenue +
lostRevenue` holds for every response, including under a `brand` filter.
Every order falls into exactly one bucket by its current
`shipmentStatusId`'s dictionary `code`: `received` → `realizedRevenue`,
`refused` → `lostRevenue`, anything else (no status yet, `shipped`,
`delivered`, `redirected`, or any future/unrecognized code) →
`pendingRevenue`. `profit` uses `realizedRevenue`, not the gross
`totalRevenue` — it only counts money that has actually landed.

**`brand` filter:** when given, every order-derived figure
(`totalRevenue`, `realizedRevenue`/`pendingRevenue`/`lostRevenue`,
`revenueByDay`, `orderCount`) is scoped to orders containing at least one
line item whose product type belongs to that group, and the revenue
figures count only the matching line items' subtotals — not the order's
full `totalAmount` — for a mixed-group order. `expensesByCategory`/
`totalExpenses` are scoped to expenses whose `brand` equals the chosen
group (shared and the other group's expenses are excluded);
`sharedExpenses` separately reports the shared (`brand: null` or unset)
total for the same period, regardless of which group was requested.
Omitting `brand` reproduces the exact pre-existing (ungrouped) response,
with `sharedExpenses: null`.

## 10. Dictionaries (`/dictionaries/*`) — read-only

Every route returns a flat array, no pagination, no auth beyond the
standard guard. These rarely change — fetch once per session and cache.

| Path | Response item shape |
|---|---|
| `GET /dictionaries/shipment-types` | `{id, code, label, isDefault}` |
| `GET /dictionaries/product-types` | `{id, code, label, isCustom, brand}` — `brand`: `'vom'` \| `'m'`, the business group this product type belongs to |
| `GET /dictionaries/payment-types` | `{id, code, label}` — codes: `full`, `cod`, `partial` |
| `GET /dictionaries/expense-types` | `{id, code, label, requiresName}` |
| `GET /dictionaries/delivery-types` | `{id, code, label}` — codes include `warehouse`, `postomat`, `address` (the last is accepted here for display but rejected by Orders — see §6) |
| `GET /dictionaries/shipment-statuses` | `{id, code, label}` |

## 11. Nova Poshta address lookups (`/nova-poshta/*`)

Powers the Orders wizard's address selects — independent of waybill
creation itself. All throttled at 30/min (higher than Senders' 5/min since
these back autocomplete-style UI, not one-shot verification).

| Path | Query | Response |
|---|---|---|
| `GET /nova-poshta/cities` | `query` (search string) | `AddressOptionDto[] {ref, description}` |
| `GET /nova-poshta/warehouses` | `cityRef` | `AddressOptionDto[]` |
| `GET /nova-poshta/streets` | `cityRef`, `query?` | `AddressOptionDto[]` |
| `GET /nova-poshta/postomats` | `cityRef` | `AddressOptionDto[]` |

**`/cities`'s `description` includes область/район, not just the bare
locality name** — e.g. `"м. Львів, Львівська обл."` or `"с. Брюховичі,
Перемишлянський р-н, Львівська обл."` (backed by Nova Poshta's
`Address.searchSettlements`, not the older `Address.getCities`, which only
returns the locality name and is ambiguous when multiple same-named
localities exist in different regions). `ref` is the real deliverable-city
ref (NP's `DeliveryCity` field) — the same ref accepted by `/warehouses`,
`/streets`, `/postomats`, and `Order`'s `deliveryDetails.cityRef`/sender's
`cityRef`, not the settlement's own internal ref.

These resolve against the **currently active** sender's Nova Poshta API key
server-side — the frontend never sends or sees an API key here.

## 12. Health check

`GET /ping` — `Public`, no auth, no throttle beyond the app default.
Returns `{ status: 'ok' }`, `200`. Use for uptime/liveness checks only, not
as an auth-check (it tells you the server process is up, not that a token
is valid).
