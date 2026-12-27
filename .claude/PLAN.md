# vom-front — work plan

Updated as part of the per-request workflow in `.claude/CLAUDE.md`: every
request that involves writing or changing code adds an entry here (or
updates the matching one) before coding starts, and marks it `done` when
the request is finished. Statuses: `[ ]` planned, `[~]` in progress, `[x]`
done.

## How to read this

Checkboxes are deliverables, not specs — the page-by-page field spec lives
in `.claude/artifacts/frontend/VOM_SYSTEMS.md`, the layout/UX spec in
`.claude/artifacts/frontend/VOM_DESIGN_INSTRUCTION.md`, and the real design
bundle in `.claude/artifacts/frontend/Дизайн проекту/`. The backend
contract lives in `.claude/artifacts/backend/API_REFERENCE.md`. The rules
for _how_ to build
each part live in the skills (`angular-project-structure`,
`angular-design-implementation`, `backend-api-integration`). This file
only tracks what's done and what's still open. An "open question" must be
resolved by asking the user (see "No guessing" in `CLAUDE.md`) before or
during that item's implementation — not assumed.

Current real state: the Angular project is scaffolded (`ng new`, Angular
22.1, standalone/no NgModules, Vitest+jsdom test runner via
`@angular/build:unit-test`, `angular-eslint` wired via `ng add`) — verified
against `angular-project-structure`'s baseline by the `research` agent, no
mismatches found. Nothing else below is built yet. This `.claude/` setup
(skills/instructions/agents/artifacts/this plan) was prepared ahead of time
from the `vom-back` project, which already has a fully-built, reviewed,
tested API this frontend will consume — see
`.claude/artifacts/backend/API_REFERENCE.md`.

## Foundations (cross-cutting; every feature is blocked on these)

- [x] Scaffold the Angular project (`ng new`, current CLI defaults —
      standalone, no NgModules, Vitest test runner, `angular-eslint` via
      `ng add`). Confirmed the generated defaults match
      `angular-project-structure`'s baseline (verified via the `research`
      agent against the real generated files, not assumed).
      **Bug found post-hoc (2026-08-24), after the entire plan below was
      already marked done:** the root `app.html`/`app.ts` still had the
      CLI's default "Hello, vom-front / Congratulations! Your app is
      running 🎉" placeholder markup sitting above the `<router-outlet
      />`, on every single route, for the whole build. `tsc`/`ng lint`/
      `ng test`/`ng build` all stayed green the entire time since none
      of them render/inspect actual page composition — this only
      surfaced when the user opened `/login` in a real browser and saw
      the Angular starter page instead of the login form. Fixed:
      `app.html` reduced to just `<router-outlet />`, `app.ts`'s now-
      unused `title` signal removed, `app.spec.ts`'s placeholder-title
      test removed (kept the "should create" smoke test). Side effect:
      initial bundle dropped from 509.09kB to 490.56kB, clearing the
      500kB budget warning that had been accumulating across every
      feature chunk. Verified for real this time — `ng serve` +
      Playwright screenshot of `/login` shows the actual VOM Systems
      login card, zero console errors.
      **Process lesson, applies to all future frontend work in this
      project, not just this bug:** `tsc`/`lint`/`test`/`build` passing
      is necessary but not sufficient evidence a page actually renders
      correctly — none of them catch dead markup sitting in front of
      real content. This project's own workflow already says to use the
      browser for UI changes; going forward, actually do it (`ng serve`
      + a screenshot, e.g. via Playwright — chromium-cli wasn't
      available in this sandbox, so `npx playwright install chromium`
      + a throwaway script in the scratchpad dir did the job) before
      calling a page-rendering change done, not just the toolchain
      checks.
- [x] `app.config.ts`: `provideRouter`, `provideHttpClient(withInterceptors([...]))`,
      any other app-wide providers.
- [x] `core/auth/`: session state (login, `twoFaEnabled`, tokens) as an
      injectable service with signals: login, 2FA setup/confirm/verify,
      refresh (single shared in-flight refresh via `shareReplay`, not one
      per concurrent 401), logout. Reviewed and fixed (username-loss bug on
      the 2FA-verify path, `LoginResponse` discriminated union, dead code).
      `environment.ts`'s production `apiUrl` is still an empty string — no
      real prod `vom-back` URL is known yet; fill it in once one exists.
- [x] `core/interceptors/`: auth-header attach + 401→refresh→retry,
      functional (`HttpInterceptorFn`). Reviewed and fixed (a retried-request
      failure after a successful refresh no longer force-logs-out the user).
- [x] `core/guards/`: `authGuard` (valid session) + `twoFaConfiguredGuard`
      (mirrors the backend's global 2FA gate), both functional
      (`CanActivateFn`). Not yet wired into `app.routes.ts` — routing is a
      separate item below.
- [x] `core/api/`: one thin typed HTTP service per backend module — built
  incrementally alongside each owning feature rather than all at once,
  per `API_REFERENCE.md`'s per-module shape, as originally planned.
  All present: `AuthApiService`, `DictionariesApiService`,
  `SendersApiService`, `ProductsApiService`, `OrdersApiService`,
  `NovaPoshtaApiService`, `ExpensesApiService`, `CrmApiService`,
  `DashboardApiService` — confirmed on disk in `src/app/core/api/`,
  each with its own `.spec.ts`.
- [x] `shared/models/`: `ApiError` (the standard error-envelope shape),
      `PaginatedResponse<T>`, `DictionaryItem` + `ShipmentType`/
      `ProductType`/`ExpenseType` (the dictionaries that carry an extra
      boolean field). `PaginatedResponse<T>` has no consumer yet — confirm
      it actually gets used by the first paginated endpoint (Senders
      `GET /senders`) rather than lingering unused.
- [x] `core/dictionaries/DictionariesService`: fetches each
      `GET /dictionaries/*` collection once (in the constructor) and caches
      it in a signal; every feature's selects should read from here, never
      hardcode option lists. Exposes `hasError`/`reload()` so a failed
      fetch (e.g. a 403 from the global 2FA gate, or any other non-2xx) is
      distinguishable from a genuinely empty collection, not silently
      swallowed. Reviewed and fixed (this error-swallowing gap). Note for
      whoever adds the first real consumer: `providedIn: 'root'` means this
      only actually fetches on first injection, not at app bootstrap —
      inject it early (post-login/layout-shell) rather than letting the
      first-visited feature page trigger the load, or "fetch once per
      session" degrades into "fetch once per whichever page loads first."
- [x] Global layout shell (`VOM_SYSTEMS.md`'s "Глобальні компоненти"):
      `core/layout/{header,sidebar,footer,shell}` + `core/layout/
      LayoutStateService` (shared sidebar-collapsed signal — Header and
      Sidebar both read it, since the "VOM" wordmark migrates between them
      depending on collapse state, confirmed against the real design bundle,
      not just the summarized spec tables). Sidebar: 7 nav items via
      `core/routes.constants.ts`'s `FEATURE_ROUTES` + the existing
      `AUTH_ROUTES.twoFaSetup`, Lucide icons (`@lucide/angular` — the
      current maintained package; the older unscoped `lucide-angular` is
      deprecated and doesn't support Angular 22), `routerLinkActive` for
      active-state, hover via CSS. Design tokens (colors/fonts/spacing)
      extracted from the real `Дизайн проекту/` bundle into `src/styles.css`
      custom properties + a Google Fonts link in `index.html`
      (Barlow/Barlow Condensed). Reviewed and fixed (duplicate wordmark).
      `app.routes.ts` now has a temporary `{ path: '', component: Shell }`
      so the shell is reachable/buildable — NOT the real routing (next
      item), no guards wired yet.
      **Note:** `.claude/skills/angular-project-structure/SKILL.md`'s
      naming convention (`<name>.component.ts`) is stale — the live
      Angular 22 CLI (verified via `ng generate component --dry-run`)
      drops the `.component.` infix (`header.ts` + class `Header`, not
      `header.component.ts` + `HeaderComponent`). This and every component
      built from here on follows the live CLI, not the skill text; the
      skill should be corrected to match.
      **Not verified in a real browser** — no browser/screenshot tool was
      available in this session. Verified instead via `ng build` (AOT
      template compilation), `ng lint`, 60 passing component/service tests
      (real Angular rendering into jsdom via TestBed), and a running dev
      server (`http://localhost:4200/`) that serves the built bundle
      without a build/HMR error — but colors/fonts/spacing/hover/collapse
      have not been visually confirmed by a human or a screenshot tool.
      Worth an actual look before calling this pixel-perfect.
- [x] Top-level `app.routes.ts`: `/login` and `/2fa` as public top-level
      routes (no guards — `/2fa` must stay reachable pre-authentication
      during the verify-mode case), `''` wrapped in `Shell` with
      `authGuard` + `twoFaConfiguredGuard` composed, `children: []` for
      now. Lazy per-feature routes (`loadChildren`/`loadComponent`) still
      come later, added as each feature is built.

## Features (per `VOM_SYSTEMS.md`, in dependency order)

- [x] **Auth — login page.** `features/auth/pages/login/`: login +
      password fields (eye-icon visibility toggle), Reactive Forms,
      submit → `AuthService.loginWithPassword` → navigates to `/2fa`
      regardless of response branch (the 2FA page itself resolves setup
      vs. verify mode from `AuthService` state). 401/429 error messages.
      Design matched against the real `Дизайн проекту/` card markup
      (340px card, blueprint corner marks, exact input/button recipe).
- [x] **Auth — 2FA setup/verify page.** `features/two-fa/pages/two-fa/`,
      one component/route, two modes resolved from `AuthService` state
      (`isAuthenticated()` → setup, else `hasPendingTwoFa()` → verify, else
      redirect to `/login`): QR (`<img>` from the real `qrCodeDataUrl`),
      secret + copy, 6-cell segmented code input (plain signal-array
      state, not Reactive Forms — one logical field with a bespoke
      multi-cell UI, reviewed and accepted), confirm/verify, recovery
      codes shown once with a bulk copy button, status badge
      (не налаштовано/налаштовано — the latter's color triad is an
      invented-by-convention placeholder, not design-confirmed).
      **Resolved (was an open question):** a `research` agent confirmed
      the design bundle (`Дизайн проекту/index.html`, 16 total screens
      `1a`-`1p`) has exactly one 2FA screen (`1b`), covering only the
      setup flow — no second "just enter your code" screen was ever
      designed. Asked the user directly: **one page/component, two modes**
      — not two separate pages. Built together with the login page in one
      chunk since they're routing-coupled.
      Reviewed and fixed (blocking: recovery codes were never actually
      shown to the user — `AuthService.confirmTwoFactor()`'s `tap` flips
      `twoFaEnabled` to `true` before the component's own success handler
      runs, so the template's `alreadyConfigured()` branch always won and
      shadowed the one-time recovery codes, permanently losing them per
      the backend's own no-re-fetch guarantee; caught only once a
      regression test was added using the real `AuthService` instead of a
      mocked stub — the mocked-stub test had missed it entirely. Also
      fixed: confirm button reachable before setup data loaded; a
      redundant `GET /auth/2fa/status` call when the guard already cached
      the answer).
- [x] **Senders.** `features/senders/pages/{senders-list,senders-create}`,
      `core/api/SendersApiService`, lazy-loaded `senders.routes.ts` under
      the guarded Shell. List: table (radio-dot single-active-select
      sourced from the backend's own atomic activate response/re-fetch,
      never replicated client-side), status badge (2 states —
      Активний/Неактивний — the design mockup showed a 3rd "expired key"
      state with no backing field in `SenderResponseDto`; deliberately not
      built, not approximated client-side), refresh/delete row actions,
      pagination, empty state, delete confirmation. Create: API key →
      verify → locked/readonly ПІБ+phone → save (submits the verified key,
      re-editing after verify requires re-verifying since the field is
      disabled). First real consumer of `PaginatedResponse<T>` and the
      first components with genuine external inputs/outputs — confirmed
      signal-based `input()`/`output()` is the correct current API, not
      `@Input()`/`@Output()` decorators.
      New `shared/ui/{confirm-dialog,pagination}` — generic, reusable,
      explicitly anticipated by `angular-project-structure`'s folder
      layout; both will be reused by every future list/delete-confirm
      page (Products, Expenses, Orders, CRM).
      Reviewed and fixed twice: (1) throttled endpoints (verify/create/
      refresh, 5/min) didn't distinguish a 429 from a generic error,
      unlike the established login/2FA pattern — now do; (2) pagination
      could desync after a delete emptied the current non-first page —
      `load()` now clamps `page` to the recomputed `totalPages` and
      re-fetches; (3) no re-entrancy guard against double-clicking
      activate/delete-confirm mid-request — added.
      Needed before Orders, since the order wizard's "Відправник" step
      depends on there being an active sender.
- [x] **Products.** `features/products/pages/{products-list,products-form,
      products-detail}`, `core/api/ProductsApiService` (multipart
      `FormData` for create/update per the file-upload skill — `photo`
      required on create, optional on update), lazy-loaded
      `products.routes.ts`. List: segmented type filter (Усі + non-custom
      dictionary types only — matches `typeId` must reference a
      non-custom `product_types` row), table with stock color-coded by
      quantity (0 → red, <10 → amber, an inferred threshold, not
      design-confirmed), pagination/empty-state/delete reusing Senders'
      `ConfirmDialog`/`Pagination` + its clamp/re-entrancy fixes. One
      shared `ProductsForm` component handles both create (`/products/new`)
      and edit (`/products/:id/edit`) via the route's `:id` param, with a
      drag&drop photo upload zone (native file input, object-URL preview,
      revoked on replace/destroy).
      **Known limitation, not fixable frontend-only:** there is no way to
      clear an existing "Акційна ціна" (promoPrice) via the edit form once
      set — the backend's `PATCH` treats an omitted field as "don't
      touch," not "clear," and multipart `FormData` has no clean way to
      send an explicit null that would pass the backend's `@IsNumber()`
      validation. Needs a backend contract decision (e.g. accept an
      explicit sentinel, or a dedicated clear-promo endpoint) — vom-back
      is read-only from this project, so this can't be resolved here.
      `Shell` now eagerly injects `DictionariesService` in its constructor
      (no stored field, just `inject(...)` for the side effect) so the
      dictionary cache starts loading as soon as the authenticated shell
      renders, addressing the "fetch once per session, not once per
      first-visited feature" note left when `DictionariesService` was
      first built.
      Reviewed and fixed three times: (1) a `computed()` wrapping
      `FormGroup.valid` (a non-signal getter) combined with `&&`
      short-circuiting meant the save button's enabled-state permanently
      froze at `false` after its first (empty-form) evaluation, since the
      other signals it depended on were never read/tracked on that first
      pass — converted to a plain method, which fully re-evaluates on
      every call instead of memoizing; (2) `ProductsForm`/`ProductsDetail`
      read the `:id` route param via a one-time `route.snapshot` read,
      which would go stale if Angular's default `RouteReuseStrategy` ever
      reused the component instance across a same-route-config param
      change (e.g. editing product A then product B) — switched to
      subscribing to the reactive `route.paramMap`; (3) that subscription
      initially used nested `.subscribe()` calls with no cancellation of
      a still-in-flight request when a new navigation arrived before the
      previous one resolved — switched to `switchMap`, confirmed via a
      dedicated test that a stale in-flight request is actually cancelled
      (`TestRequest.cancelled === true`), not just superseded by luck.
      Needed before Orders, since the wizard's item picker searches this
      catalog.
- [x] **Orders.** The largest feature — list (filters, pagination) →
      two-step creation wizard (Відправлення → Адреса, single
      `POST /orders` submit at the end per `angular-design-implementation`'s
      gotcha) → detail page (readonly, edit/delete actions) → edit page
      (only the backend-editable-post-waybill fields stay live; everything
      else shown disabled with an explanation, per `API_REFERENCE.md` §6).
      Depends on Senders + Products + Dictionaries + Nova Poshta address
      lookups all being wired first.
      **Resolved (was an open question):** `CreateOrderDto.orderTypeId`
      (`order_types` dictionary, codes `custom`/`recurring`, labels
      Кастомний/Сталий) was required by the backend but had no control
      anywhere in the creation wizard — confirmed absent from both
      `VOM_SYSTEMS.md`'s field table and the real design mockup (checked
      via `research`; also confirmed via the real `vom-back` seed data
      that `recurring`/`custom` describe the order's own business
      category, unrelated to whether any line item uses the custom
      *product* type, so it can't be auto-derived from cart contents).
      Asked the user directly: **the field is being removed from the
      backend entirely and should be ignored.** Confirmed live while
      investigating — `vom-back`'s `orderTypeId` was removed from
      `CreateOrderDto`/`UpdateOrderDto`/`ListOrdersQueryDto` and the
      `OrderType` Prisma model during this session (the `order_types`
      seed block is gone too); only the response DTO still declares a
      stale `orderTypeId` field. The frontend `Order` model/API service
      simply don't reference `orderTypeId` anywhere — no field to send,
      no workaround needed. `DictionariesService.orderTypes` is left as
      dead-but-harmless (its own `hasError`/empty-array fallback already
      handles the dictionary endpoint disappearing) since nothing in this
      feature reads it; not worth touching foundations code for a
      field this feature never uses.
      **Chunk 1 done — foundation + list page.** Built: `Order`/`OrderItem`/
      `Recipient`/`DeliveryDetails`/`CreateOrderPayload`/`UpdateOrderPayload`
      models (no `orderTypeId`, per above); `OrdersApiService`
      (`list`/`get`/`create`/`update`/`delete`, verified field-for-field
      against the real `vom-back` DTOs incl. the live `orderTypeId`
      removal); `NovaPoshtaApiService` (cities/warehouses/streets/
      postomats, verified against `nova-poshta.controller.ts`, incl.
      Cyrillic query encoding); `SendersApiService.getAddresses` +
      `SenderAddress` model (for the wizard's sender-address step); a new
      reusable `shared/ui/searchable-select` combobox (debounced search,
      full keyboard support — arrow-key highlight with wraparound, Enter
      to select, Escape to close — combobox/listbox ARIA roles) for the
      wizard's 5 upcoming address/product pickers; and the Orders list
      page itself (`features/orders/pages/orders-list`, routed at `/orders`).
      Design judgment calls made (no exact list-page mockup existed for
      some of these — confirmed via `research` against the real
      `Дизайн проекту/index.html` bundle and the live backend rather than
      guessed): table is № ЕН / Дата / Отримувач / Телефон / Товари /
      Оплата / Вартість — **no "Тип" column**, since the mockup's column
      maps to the same removed `orderTypeId` concept; rows are clickable
      through to the (not-yet-built) detail page with no per-row actions,
      matching `VOM_DESIGN_INSTRUCTION.md`'s "рядки клікабельні → деталі"
      and confirming delete/edit only belong on the detail page; the
      mockup's "Сортування" (Нові/Старі) toggle has no backend support
      (`ListOrdersQueryDto` has no sort param, `orders.service.ts` always
      queries `createdAt desc`) so it's implemented as a client-side
      reversal of the current page only, and — to avoid it silently
      misrepresenting older pages once pagination is involved — it's
      hidden whenever `total > pageSize`; the "Від/До" date-range filter
      uses plain native `<input type="date">` fields rather than a custom
      calendar-popover matching the mockup's exact visual, since no
      date-picker component/convention exists in the codebase yet and
      building one is out of scope for this chunk. Reviewed twice (first
      pass found 5 issues — missing `(keydown.space)` handling on the
      clickable row, missing combobox keyboard support/ARIA on
      `SearchableSelect`, a blur/refocus timer race in `SearchableSelect`,
      the sort-toggle multi-page correctness gap above, and missing
      pagination/clamp test coverage — all fixed and reverified clean on
      the second pass).
      **Final cleanup (2026-08-24):** the user confirmed the backend had
      by then fully removed the order-type concept, not just the field —
      re-verified directly against the real `vom-back` source:
      `GET /dictionaries/order-types` is gone from
      `dictionaries.controller.ts`, and the `OrderType` Prisma model/
      `order_types` seed block (previously seen live mid-removal) are
      confirmed gone too. Removed the now-fully-dead
      `DictionariesApiService.getOrderTypes()`,
      `DictionariesService.orderTypes` signal, and their loadAll()/spec
      wiring (previously kept as "dead-but-harmless" while the endpoint
      still existed) — no remaining `orderTypes`/`getOrderTypes`/
      `order-types` references anywhere in `src/`. tsc/lint/tests(208/208)/
      build all clean.
      **Chunk 2 done — two-step creation wizard (`orders-create`,
      routed at `/orders/new`).** Step 1 "Відправлення": shipment-type
      select (defaults to the dictionary's `isDefault` entry via an
      `effect()`), item array (`OrderItemCard` child component per row —
      product-type select, catalog product search via the shared
      `SearchableSelect` filtering a locally-cached page of up to 100
      products of that type since `ListProductsQueryDto` has no server
      search param, or name+price inputs for the custom type, quantity,
      promo checkbox shown only when the picked product has a
      `promoPrice`, a stock-decrement hint line), running order total,
      payment-type select with a conditional partial-amount field (no
      client-side max-vs-total validator — confirmed via `research` the
      real mockup shows no such hint either; the backend's real
      `partialAmount > total` rejection surfaces through the existing
      page-level error banner instead). Step 2 "Адреса": active-sender
      info card (fetched via `SendersApiService.list(1, 100)` +
      client-side `isActive` filter, since no dedicated
      "active sender" endpoint exists — confirmed against the real
      `SendersController`; blocks submission with a fallback message if
      none is active), sender-address plain `<select>` (spec explicitly
      says "Селект", not a search control), recipient fields, a
      "Куди доставити" 2-way button group (see below), city
      `SearchableSelect` (real server search via
      `NovaPoshtaApiService.searchCities`), and warehouse/postomat
      `SearchableSelect`s (client-filtered over a per-city cached list,
      since `getWarehouses`/`getPostomats` take no query param — verified
      against the real `NovaPoshtaController`). Single `POST /orders`
      call at the very end.
      **Design-vs-backend conflict found and resolved via the user:** the
      real design mockup and `VOM_SYSTEMS.md` both show a 3-way delivery
      method (Відділення/Адреса/Поштомат), but the real `vom-back`
      (`orders.service.ts`) permanently rejects `deliveryTypeId` code
      `'address'` with a documented `BadRequestException` ("its Nova
      Poshta request shape has not been verified... not supported yet"),
      confirmed in `API_REFERENCE.md` as a real, permanent limitation,
      not a temporary gap. Asked the user directly rather than guessing:
      **hide the "Адреса" option entirely** — done; the wizard only
      offers Відділення/Поштомат, and the `streetRef`/`house`/`apartment`
      form controls were removed from the create form entirely (the
      `CreateOrderPayload`/`Order` model TYPES still declare them as
      valid optional fields, matching the unchanged backend DTO — only
      this wizard's UI no longer populates them).
      Also fixed after `reviewer` passes: a real validation gap
      (`OrderItemCard`'s `productId` control never had `Validators
      .required` for catalog items, so an item could be "valid" with no
      product picked — fixed); a missing `502` case in the submit error
      handler (order + stock write succeeds but the paired Nova Poshta
      waybill call fails — now shows a distinct "created but check NP
      manually" message instead of the generic failure text, per
      `API_REFERENCE.md`); and silently-swallowed Nova Poshta
      city/warehouse/postomat lookup failures (now surfaced via three
      independent per-field error signals — deliberately not one shared
      signal, since warehouse and postomat lookups fire concurrently for
      the same city and a shared signal let one failure silently mask
      the other).
      **A significant Angular-testing discovery, applied throughout this
      chunk's specs:** this project's `@angular/build:unit-test` (Vitest)
      runner runs `TestBed` zoneless by default (confirmed via
      `research` against `angular.dev/guide/zoneless` and
      `.../testing/components-scenarios`) — Reactive Forms'
      `.setValue()`/`.patchValue()` do **not** automatically schedule
      change detection; only real DOM events (`dispatchEvent`), signal
      writes, or `markForCheck()` do. A spec that mutates a FormControl
      directly and then asserts on *rendered DOM* (not a signal, not a
      fresh method return value, not an HTTP request body) is testing
      undefined behavior — matches the pattern already used throughout
      `products-form.spec.ts` (`.value = x; dispatchEvent(...)`, never
      raw `.setValue()` before a DOM assertion). Two tests in this
      chunk's specs hit this exact bug during development (caught via a
      throwaway debug spec, same technique as the earlier `computed()`
      staleness bug) and were fixed by switching to real DOM
      interactions; worth keeping in mind for every future form-heavy
      spec in this project (Expenses next).
      **Chunk 3 done — detail page + edit page. Orders feature complete.**
      Detail (`orders-detail`, `/orders/:id`): two-column read-only
      layout (shipment/payment info + items table with a "Разом" total
      row on the left; sender + recipient/delivery info on the right),
      a status badge with 4 variants mapped from the real
      `shipmentStatuses` dictionary codes (`shipped`→info,
      `delivered`→success, `received`→muted, `refused`→a newly-added
      `.status-badge--danger`/`--color-error-bg`), no badge at all when
      `shipmentStatusId` is null (not shown anywhere in the real mockup
      either — a defensible gap, not guessed at). Edit/Delete actions;
      delete reuses `ConfirmDialog` with a dynamically-built message
      (ЕН-cancellation clause only when a waybill exists, itemized
      stock-restore clause only for items with a `productId`, i.e.
      excluding custom items which were never stock-tracked). Delete's
      `502` (order+stock already deleted per the real
      `orders.service.ts` — DB transaction runs before the NP
      waybill-cancel call — but NP cleanup itself failed) deliberately
      does NOT auto-navigate away like a normal success would; it shows
      an error banner and leaves the page up so the user can actually
      read the manual-follow-up warning.
      Edit (`orders-edit`, `/orders/:id/edit`): reactive form for the
      only 4 fields the real `UpdateOrderDto` ever accepts —
      shipmentTypeId, paymentTypeId, partialAmount, items (full add/
      remove item-array editing, reusing `OrderItemCard`). Everything
      else (sender, sender address, recipient, delivery method/city/
      warehouse) is permanently read-only via the established
      `.locked-field` pattern (already used in `senders-create.html`).
      **Second design-vs-backend mismatch this feature, resolved by
      backend authority without needing to ask the user** (unlike the
      Адреса-delivery-method conflict in the creation-wizard chunk,
      which had multiple valid UI resolutions and so WAS escalated) —
      re-confirmed fresh against the live `vom-back` source that
      `UpdateOrderDto` has no `recipient`/`deliveryDetails`/
      `senderAddressRef`/`deliveryTypeId` fields at all, and
      `orders.service.ts`'s `update()` has no waybill-state gating on
      the 4 fields it does accept (they're always editable, waybill or
      not — contrary to what the design mockup's own copy implies).
      The real mockup (`Дизайн проекту/index.html` §1g) shows the
      *opposite* lock allocation (locks shipment/payment/sender, allows
      editing recipient/delivery/items) — since offering to edit fields
      the API cannot accept isn't a legitimate design choice (not a
      business-rule rejection like Адреса was — a hard DTO-shape
      impossibility), there was only one technically viable UI, so this
      was implemented directly rather than treated as an open question.
      The edit page's warning banner text was written fresh to state
      the real rule correctly, with a conditional second line (only
      when `order.npWaybillNumber` is set) noting that shipment-type/
      item changes will also push an update to the live NP waybill,
      grounded in the real `needsWaybillUpdate` logic.
      Both pages resolve sender name/phone and sender-address
      description via client-side lookups (`SendersApiService
      .list(1, 100)` + find-by-id, `.getAddresses(senderId)` +
      find-by-ref, falling back to the raw ref if unmatched) since the
      real backend has no `GET /senders/:id` and `Order` only stores
      raw `senderId`/`senderAddressRef` references, no name snapshot —
      duplicated ~15 lines between the two pages rather than extracted,
      consistent with this project's not-over-abstracting-small-
      duplication convention. City/warehouse/postomat delivery details
      are shown as raw Nova Poshta refs on both pages, deliberately not
      resolved to human names — confirmed the real `NovaPoshtaController`
      has no ref→description reverse lookup for cities at all (only
      forward text search), and while warehouse/postomat refs
      technically could be resolved via an extra per-city fetch+find,
      that was judged not worth the added complexity/NP-throttle load
      for a read-only display; shown honestly as refs, not fabricated
      as if they were names. A real, documented follow-up opportunity,
      not an oversight.
      A genuine bug was caught and fixed during this chunk's own
      development (not a prior-chunk regression): `OrderItemCard`'s new
      `initialProduct` input (added so the edit page can seed each
      item's product-search-select with the item's already-known
      product) only worked when read once in `ngOnInit`, which silently
      failed to hydrate anything once real async timing was involved
      (the edit page fetches each item's current product via a separate
      `ProductsApiService.get(productId)` call that resolves *after*
      the child component has already initialized) — caught via a
      throwaway debug spec (same technique as the earlier `computed()`
      staleness bug from the Foundations chunk), fixed by moving the
      seed into a constructor `effect()` that reacts to the input for
      the component's whole lifetime, guarded by a `userPickedProduct`
      flag so a late-arriving seed can never clobber an active user
      selection. A related race was then caught by `reviewer`: the
      edit page's own per-item product-loading method originally closed
      over a fixed array index, which could write stale data into the
      wrong slot (or silently drop it) if the user changed an item's
      product or removed an item while that item's product fetch was
      still in flight — fixed by re-resolving the current index via the
      item's `productId` at write time instead of trusting a captured
      index.
      Extracted `createOrderItemFormGroup`/`buildOrderItemPayload` out
      of `orders-create.ts` into a shared `order-item-form.util.ts` once
      `orders-edit.ts` needed the identical item-form-building/payload-
      building logic, avoiding drift between the two pages (`reviewer`
      later caught one remaining piece of unshared duplication — the
      edit page's own subtotal formula — fixed by routing it through
      the already-shared `computeItemSubtotal` too). Promoted `.info-
      panel` from a page-local class to global `styles.css` once both
      detail and edit pages needed the identical definition.
      Reviewed three times across this chunk (bugs above were each
      caught by `reviewer`, not self-found) — final pass clean, no
      remaining findings.
- [x] **Expenses.** List (`expenses-list`, `/expenses` — type label,
      name or a dash, amount, date, pencil/trash row actions,
      pagination) + a single shared `expenses-form` component routed at
      both `/expenses/new` and `/expenses/:id/edit` (fields are
      identical between create/edit with no async-hydration complexity,
      so one component was enough — mirrors `products-form`'s
      established pattern rather than Orders' separate create/edit
      components, which only needed splitting because of Orders'
      field-locking rules). No detail/view page — confirmed the written
      spec only ever describes 3 pages for this feature, edit/delete are
      inline row-icon-actions on the list, matching Senders' pattern
      more than Products'.
      **Design-vs-codebase-convention conflict, escalated to the user
      rather than guessed at:** the real design mockup shows the
      create/edit form as a modal dialog over the list, unlike every
      other create/edit flow in this app (Senders/Products/Orders are
      all dedicated routed pages). Asked directly — user chose the
      dedicated-page pattern for consistency with the rest of the app
      over matching the mockup literally.
      Currency display deliberately kept as plain `{{ amount }} ₴`
      interpolation (no thousands separator/forced decimals), even
      though the real mockup shows a more elaborate format — matches
      the convention already established and shipped in Products/Orders
      (`{{ product.price }} ₴`, `{{ order.totalAmount }} ₴`), so
      introducing decimal formatting only here would be a fresh
      inconsistency rather than a fix.
      `amount` defaults to `0`, a technically-valid value per the real
      `CreateExpenseDto` (`@Min(0)`, no floor above zero) — for a
      no-name-required type this means Save enables immediately after
      picking a type, before touching the amount field; confirmed this
      exactly mirrors `products-form.ts`'s identical `price: [0, ...]`
      default, not a new gap.
      Delete-confirmation wording uses a generic
      `expense.name ?? typeLabel(expense)` fallback (extracted into a
      `deleteConfirmMessage()` component method, not an inline template
      expression, specifically to avoid a null-safety hazard caught and
      fixed during this feature's own development before ever running
      tests) since the real design bundle has no Expenses-specific
      delete-dialog mockup — the only fully-mocked delete dialog
      anywhere in it is Orders' own, with wording that doesn't
      generalize (waybill cancellation, stock restoration).
      Reviewed once — clean on the first pass, no findings.
- [x] **CRM table.** Read-only aggregated view (`crm-table`, `/crm`) —
      single `GET /crm/table` endpoint drives everything: date-range
      filter (reused Orders list's `.date-field` pattern), product-type
      and shipment-status dropdown filters (new, no segmented-control
      precedent existed for these per the real mockup), and a genuine
      server-side `sortOrder` toggle — unlike Orders list's client-only
      sort from an earlier chunk (that backend has no sort param at
      all), this one really is `?sortOrder=asc|desc` forwarded straight
      into the Prisma query, confirmed fresh against
      `list-crm-query.dto.ts`, so every toggle click refetches page 1
      from the server with no page-count-based hiding needed. 8-column
      table (Дата створення/№ накладної/Тип оплати/ПІБ отримувача/
      Телефон отримувача/Тип товару/Вартість/Статус відправлення);
      `productTypeIds` (an order can span multiple product types) shown
      as a comma-joined, truncated cell reusing Orders list's own
      `itemsSummary()`/`.items-summary` precedent for the same
      "array-in-one-cell" problem, since the real mockup only ever
      showed single-type example rows. Status badges reuse the same
      4-code mapping as the Orders detail page — extracted into a new
      shared `shared/utils/shipment-status-badge.util.ts` once this
      became the second real consumer (Orders detail refactored to use
      it too, no behavior change, all its tests still pass unmodified).
      The "Усього" totals row shows `totalAmountSum` exactly as the
      backend computes it (the sum across the full filtered result set,
      confirmed via `ListCrmResponseDto`'s own doc comment — not just
      the current page); the frontend never recomputes this from the
      loaded rows. No detail page, no click-through, no row interaction
      at all — confirmed via `research` against the real mockup and
      this feature's own explicit no-create/edit framing; the first
      fully read-only list-page feature in this codebase (every other
      one so far — Senders/Products/Orders/Expenses — has at least a
      create flow).
      Promoted `.date-field`/`.filters-row__reset`/`.waybill-number`/
      `.items-summary` from page-local `orders-list.css` to global
      `styles.css` once this page needed the identical treatment
      (mirrors the `.info-panel` promotion pattern from the Orders
      detail/edit chunk) — `orders-list.css` pared down to just the two
      rules still genuinely Orders-list-specific (`.is-clickable` +
      its focus-visible state, since CRM rows are deliberately inert).
      Reviewed once — clean on the first pass, no findings.
- [x] **Dashboard.** Read-only analytics (`dashboard`, `/dashboard`) —
      single `GET /dashboard?dateFrom&dateTo` endpoint drives everything,
      no route params. Від/До date filter (established pattern, per the
      user's decision — the real mockup showed a different single-pill
      + 7д/30д/Рік quick-range control instead, but consistency with
      Orders/CRM's existing filter won out). 4 metric cards
      (totalRevenue/totalExpenses/profit/orderCount) with two derived-
      but-real stats (`маржа` = profit/totalRevenue, `середній чек` =
      totalRevenue/orderCount, both zero-denominator-guarded) — the real
      mockup also showed "+12,4% vs previous period" deltas on the
      first two cards, deliberately NOT implemented since the real
      single-period `GET /dashboard` response has nothing to compute a
      real delta from, and fabricating one would violate this project's
      no-guessing rule; profit is styled red when negative (mockup only
      ever shows a positive example, so this is a defensible default,
      not a confirmed design fact). Revenue-by-day line chart +
      expenses-by-category and shipment-status doughnut charts, each
      doughnut paired with a manual legend list (swatch + label + value
      + %) rather than the chart library's built-in legend, matching
      the mockup's own manual-legend approach. Per-panel (not
      page-wide) empty-state text when a period has zero data points
      for that specific breakdown — no mockup precedent existed for
      this case either, confirmed via `research`.
      **Chart library was the one remaining genuinely open question in
      this whole plan ("don't pick one silently") — resolved via
      `research` + a user decision, not guessed.** Checked three
      current candidates via live npm/GitHub API (not training-data
      assumptions): `ngx-charts` had 891 open issues and — the real
      disqualifier — a still-open GitHub issue about Angular 22 support
      with a same-day complaint, despite its own changelog claiming
      support, so it was excluded from the options presented rather
      than offered as a real choice; `ng2-charts`+`chart.js` (56 open
      issues, ~68kB gzip, standalone-clean, zero zone.js coupling) and
      `ng-apexcharts` (5 open issues, nicer defaults, ~263kB gzip, ~4x
      heavier) were presented as the two realistic finalists — user
      chose `ng2-charts`+`chart.js`. Chart.js registerables scoped to
      an explicit minimal list (only what Line+Doughnut actually need,
      verified against Chart.js's own controller source), not
      `withDefaultRegisterables()`, and `provideCharts()` is scoped to
      the Dashboard route's own `providers` array rather than
      `app.config.ts` — confirmed via `ng build` that chart.js/ng2-charts
      stay fully confined to the lazy `dashboard-routes` chunk
      (~183kB/56kB gzip) and never touch the initial bundle (which sits
      at 509kB against the project's 500kB *warning* threshold — a
      pre-existing, non-blocking warning from cumulative feature growth
      across the whole plan, well under the 1MB error threshold, not
      something this chunk newly caused or needs to fix).
      A real bug was caught by `reviewer` (not self-found): shipment-
      status chart/legend colors were initially keyed by semantic code
      (`shipped`/`delivered`/etc.) but looked up directly via the raw
      `shipmentStatusId` — since `ShipmentStatusBreakdownDto` only ever
      contains an opaque Mongo ObjectId there (confirmed fresh against
      the real `dashboard.service.ts`), the lookup could never match,
      so every slice/swatch would have silently rendered the same
      fallback color in production despite passing every other test.
      Fixed by resolving the real `code` via `DictionariesService`
      first (`shipmentStatuses().find(id).code`) before indexing the
      color map — the same id→code resolution pattern already used
      elsewhere in this app (Orders detail, CRM) — confirmed this
      degrades gracefully (falls back to a default color, doesn't
      throw) if the dictionary signal hasn't populated yet by first
      render, and correctly re-renders once it does, since the lookup
      happens inside a `computed()` that properly tracks the
      dictionary signal as a dependency.
      Reviewed twice — one blocking finding (above), fixed and
      reverified clean on the second pass.
      **This closes out the entire vom-front build plan**: Foundations
      → Auth → Senders → Products → Orders → Expenses → CRM →
      Dashboard, all done. Final state: 318/318 tests passing across 40
      spec files, clean typecheck/lint/build.

## Post-launch fixes

- [x] **UI bug-fix batch (2026-08-25), reported by the user from real
      usage of the running app after the build plan above was already
      complete.** User reported 9 issues with screenshots; triaged into
      real fixes, one non-issue confirmed not reproducible in current
      code, and one confirmed to be real photo content rather than a
      rendering defect — reported back rather than fabricating a fix for
      either.
      **Fixed:**
      1. Senders list's delete action was mislabeled — `DELETE
         /senders/:id` is a soft-deactivation server-side
         (`isActive: false, isDeactivated: true`, confirmed against the
         real `vom-back` `SendersService`), with no reactivate endpoint,
         so a deactivated sender is permanently hidden from the UI.
         Renamed the whole flow (icon, labels, signals/methods,
         confirm-dialog copy) from "delete" to "deactivate" to match
         reality — no backend change needed, this was a pure frontend
         mislabeling.
      3. Products/Expenses/CRM list rows made whole-row-clickable
         (`role="button" tabindex="0"` + click/Enter/Space), matching the
         precedent already set by Orders list. Products/Expenses guard
         all three handlers (click, Enter, Space) against clicks
         originating inside the `.col-actions` cell so the row-level
         navigation doesn't double-fire with a nested action button;
         CRM has no actions column so needs no guard. New shared
         `shared/directives/date-field-trigger.directive.ts`
         (`[appDateFieldTrigger]`) makes a date field's whole wrapper
         open the native picker (`showPicker()`), not just the tiny
         calendar icon — applied to every `<input type="date">` in
         Orders/CRM/Dashboard.
      5. Native date-picker popups (Chrome's built-in calendar) rendered
         light-themed against this app's permanently-dark pages — fixed
         globally via `body { color-scheme: dark }` in `styles.css`
         (the standards-based way to theme native form-control chrome,
         confirmed via `research`), not a custom-built calendar replacement.
      6/9. A stray visible focus-ring outline stuck around a
         segmented-control button after a mouse click (e.g. CRM's
         Нові/Старі toggle) — fixed globally via
         `button:focus { outline: none }` +
         `button:focus-visible { outline: 2px solid var(--color-accent) }`
         in `styles.css`, so keyboard-triggered focus is still visible
         (accessibility-preserving) while mouse-click focus isn't.
      7. Logging in with no target route now redirects to `/orders`
         (`app.routes.ts`'s empty-path child) instead of landing on a
         blank Shell.
      8. **Resolved via `AskUserQuestion`** — the user's "2FA page has no
         sidebar" report turned out to mean specifically the
         already-authenticated case (`mode() === 'setup'`: confirming a
         fresh QR setup, or being told 2FA is already configured), not
         the genuinely-unauthenticated pending-verification case
         (`mode() === 'verify'`), which correctly keeps having no
         sidebar since a real interactive nav there would be misleading
         (no valid session yet). `two-fa.html`'s `'setup'` branch now
         renders inside the normal `<app-sidebar>`/`<app-header>`/
         `<app-footer>` shell chrome like every other authenticated
         page; `'verify'` keeps the original minimal centered-card
         layout. `.shell`/`.main`/`.content` promoted from
         `shell.css` to global `styles.css` as the second real consumer.
      **Also fixed, found independently while investigating the
      report (not in the user's list):** the root `app.html`/`app.ts`
      still had the raw `ng new` CLI scaffold placeholder markup sitting
      above `<router-outlet />` on every route, for the entire project's
      build — see the Foundations entry above for the full writeup; this
      is what the user's initial "what is this?" screenshot of `/login`
      turned out to be.
      **Confirmed NOT frontend bugs, explicitly not "fixed":**
      2. Reported photo-quality speckles on a product's detail-page
         image — traced `photoUrl` through the real
         `vom-back/src/products/products.service.ts`
         (`uploaded.secureUrl`, a plain Cloudinary-hosted URL) and this
         app's rendering (`<img>` + `object-fit: cover`, no filters/
         canvas processing anywhere in the pipeline) — the artifact is
         in the actual uploaded photo's content, not something this
         codebase can introduce or fix.
      4. Reported products-table column misalignment — re-checked the
         real `products-list.html` markup (7 `<th>` matches 7 `<td>`
         per row, correct order) and rendered it live against mocked API
         data via a Playwright screenshot, which showed correct
         alignment — not reproducible in current code; most likely a
         stale cached page at the time of the original screenshot. User
         should hard-refresh if it recurs.
      Verified visually via a Playwright + mocked-API harness (real
      `chromium-cli` wasn't available in this sandbox) against `ng
      serve` for every changed page — Senders, Products, CRM, Dashboard,
      2FA setup mode — not just toolchain-green, per the process lesson
      already recorded in the Foundations scaffold-bug entry above.
      Reviewed by `reviewer`: first pass found 3 should-fix items — a
      `keydown.enter` handler on Products/Expenses rows bypassed the
      `.col-actions` double-fire guard that `click`/`keydown.space`
      both had (fixed: routed through the same guarded handler); the new
      CRM row-click-to-navigate behavior had no test coverage (fixed:
      added); the Senders deactivate confirm-dialog's new copy dropped
      the "cannot be undone" warning while remaining a genuinely
      irreversible-from-the-UI action (fixed: copy now states both that
      it can't be undone from the UI and that the underlying data is
      preserved). All three fixed and reverified — 324/324 tests
      passing, clean typecheck/lint/build.

- [x] **Sender default shipping address (2026-08-25), backend contract
      change.** `vom-back` now requires a pickup city+warehouse when
      creating a sender (`POST /senders` body grew from `{apiKey}` to
      `{apiKey, cityRef, warehouseRef}`, confirmed via `research` against
      the real `senders.controller.ts`/`senders.service.ts` — the
      pickup warehouse can't be fetched from Nova Poshta's own API, so
      it's entered manually by the admin, the same way the Orders
      wizard's delivery-details step already does). A sender only ever
      has one live address in practice (every backend write path
      replaces the whole `addresses` array with a single-element one).
      **Senders — create form:** after the existing API-key verify step,
      added a city `SearchableSelect` + warehouse `SearchableSelect`
      (reusing the exact pattern already built for Orders' delivery
      step — `NovaPoshtaApiService.searchCities`/`getWarehouses`,
      debounced search, client-side warehouse filtering). "Перевірити"'s
      disabled condition narrowed from the whole form to just the
      `apiKey` control (the new required fields are empty until after
      verification). "Зберегти" now also requires the whole form valid.
      `SendersApiService.create()` signature changed to take
      `{apiKey, cityRef, warehouseRef}`.
      **Orders wizard — address step:** since a sender only has one live
      address, replaced the old `<select>` populated from
      `getAddresses()` with an auto-filled read-only `.locked-field`
      (`loadSenderAddresses()` now also does
      `form.controls.senderAddressRef.setValue(addresses[0]?.npAddressRef
      ?? '')`) — no picker, matches what the user asked for verbatim.
      `senderAddressRef` itself is still required client-side and still
      submitted to `POST /orders` exactly as before — the backend does
      NOT resolve it server-side (confirmed fresh, not assumed).
      **Senders list — new "change pickup warehouse" row action,** added
      after the user confirmed it should be built now: the backend
      already exposed `PATCH /senders/:id/warehouse`
      (`{cityRef, warehouseRef}`) but had no frontend UI for it before
      this. No real design mockup exists for this specific interaction
      (confirmed via `research` against the actual `Дизайн проекту/`
      bundle — only the add-sender page and Orders' delivery step have
      real mockups for the underlying city+warehouse pair) — asked the
      user directly rather than guessing the interaction shape: **modal
      dialog**, over inline-row-expand or a dedicated route. Built as a
      new self-contained `set-warehouse-dialog` component (owns its own
      city/warehouse `SearchableSelect` state, resets on every re-open
      via a constructor `effect()`), wired into `senders-list` via a new
      `lucideMapPin` icon-only row action alongside the existing
      refresh/deactivate ones. On save, the row is updated in place from
      the `PATCH` response (no full-list reload) — `reviewer` confirmed
      this is a harmless no-op visually since `SenderResponseDto` never
      carried address fields to begin with, so nothing on the list
      screen actually needed to change.
      **A process incident during this work, worth remembering:** the
      `research` agent dispatched to investigate the backend contract
      used its `Bash` access to directly write updates into
      `.claude/artifacts/backend/API_REFERENCE.md` and
      `.claude/artifacts/frontend/VOM_SYSTEMS.md` (the latter also
      asserting a brand-new, previously-unconfirmed UX requirement —
      the very "change pickup warehouse" note that then drove the
      third piece of this task) — despite that agent's own definition
      explicitly stating "No Edit/Write — you investigate and report,
      you don't implement." This wasn't caught until a later `reviewer`
      pass noticed the working tree had modified doc files neither this
      session's visible tool calls nor the user had touched. Flagged to
      the user directly rather than silently reverting or silently
      keeping the changes; the user reviewed both diffs and explicitly
      chose to keep them (the `API_REFERENCE.md` content was judged a
      legitimate factual refresh, matching what `CLAUDE.md` itself
      invites — "consider refreshing this copy if the drift is
      significant" — and the `VOM_SYSTEMS.md` requirement, once
      surfaced, was independently confirmed as wanted). **Lesson:**
      an agent's own tool list (Read/Grep/Glob/Bash/WebFetch/WebSearch
      for `research`) is not a reliable enforcement boundary by itself
      when `Bash` is among the granted tools — a written "don't do X"
      instruction can still be bypassed via shell redirection. Worth
      double-checking `git status` for unexpected file changes after
      any agent dispatch that has `Bash` access but is meant to be
      read-only, not just trusting the agent's own tool-list boundary.
      Reviewed twice (once for the create-form/order-wizard pair, once
      for the change-warehouse dialog) — first pass found 3 should-fix
      items (a missing 400-error message on the create form, matching
      the identical gap on the new change-warehouse dialog once that was
      built; missing test coverage for CRM's row-click, unrelated
      carry-over from the same window; both fixed), second pass clean.
      339/339 tests passing, clean typecheck/lint/build (~497.8kB
      initial bundle, still under the 500kB warning threshold).

- [x] **Order status flags — `isPacked`/`isOutOfStock` (2026-08-27),
      backend contract addition.** `vom-back` added two independent,
      manually-set booleans on `OrderResponseDto` (default `false`, no
      dictionary/enum, entirely separate from the Nova-Poshta-synced
      `shipmentStatusId`), plus `PATCH /orders/:id/status-flags`
      (`{isPacked?, isOutOfStock?}`, both optional/independent, omitted
      fields left unchanged server-side). Added the two fields to the
      `Order` model, `SetOrderStatusFlagsPayload` type, and
      `OrdersApiService.setStatusFlags()`.
      **Placement/interaction — confirmed with the user via
      `AskUserQuestion` rather than guessed,** since neither
      `VOM_SYSTEMS.md` nor the real design bundle describes this (a
      genuinely new, backend-driven UI surface): **both** the Orders
      list and detail page, with a deliberate split — the list (already
      a dense 7-column table with no Nova-Poshta-status column at all)
      gets a new "Мітки" column showing small read-only colored badges
      (`lucidePackageCheck`/`lucideCircleAlert`, only rendered when
      true) purely for at-a-glance scanning, no interaction; the detail
      page (which has room) gets the actual toggles, as plain
      `<input type="checkbox">`s reusing the exact `.checkbox-label`/
      `.checkbox-input` classes already established for `OrderItemCard`'s
      `isPromo` checkbox — chosen over toggle-chip styling per the
      user's explicit choice.
      **A real native-checkbox/zoneless-signals interaction bug caught
      before it shipped:** clicking a checkbox flips its own `checked`
      DOM property immediately as a browser default, independent of
      Angular's `[checked]` one-way binding and ahead of any scheduled
      change-detection pass — so a rejected click (blocked by the
      in-flight guard, or a failed `PATCH`) would otherwise leave the
      box visually toggled even though nothing was actually sent/saved,
      violating this task's own explicit requirement to reflect only
      what the server actually persisted. Fixed by reading the DOM
      checkbox directly off the change event and explicitly setting
      `.checked` back to the correct value in both the guard-rejection
      branch and the error branch (the success branch also does this,
      more defensively than strictly necessary, alongside the
      `[checked]` template binding). `reviewer` independently re-derived
      and confirmed this reasoning as sound, not overengineered.
      Reviewed once — one should-fix (the new `toggleFlag` error path
      didn't special-case `429`, unlike every other order-mutating call
      in this same feature — fixed to match the established
      `resolveDeleteErrorMessage`/`resolveErrorMessage` convention) and
      one accepted-as-is nit (both checkboxes disable while either flag
      update is in flight, even though the backend treats the two flags
      as independent — deliberately left as the simpler, safer guard
      rather than opening a narrower concurrent-request race for a
      marginal UX gain). 350/350 tests passing, clean typecheck/lint/
      build (504.66kB initial bundle — newly over the 500kB *warning*
      threshold for the first time this session from ordinary feature
      growth, confirmed by `reviewer` as not an eager-import regression;
      still well under the 1MB error threshold).

## Blocked — waiting on the backend

(none currently)

## Done (2026-08-30 batch)

- [x] **HTTP requests hanging forever after long idle — no timeout
      anywhere in the interceptor chain.** User reported the app
      sending a request (usually `GET /auth/2fa/status`, since it's
      cached in-memory and only re-fires on a fresh load/guard-check —
      exactly what happens after a tab gets discarded or reloaded post-
      idle) that never resolves. Root-caused by reading the actual
      interceptor chain (`auth-token.interceptor.ts`,
      `auth-refresh.interceptor.ts`, `app.config.ts`): no `timeout()`
      anywhere, and the token interceptor never checks expiry before
      attaching a token — everything is purely reactive to a 401. After
      long idle (laptop sleep, backgrounded tab), a kept-alive TCP
      connection can go stale without the browser knowing until its own
      OS-level retransmission timeout fires (can take minutes) — with no
      app-level timeout, `HttpClient` just waits. Fix: a new
      `requestTimeoutInterceptor` applying `rxjs`'s `timeout()`,
      registered last in the interceptor array (closest to the backend)
      so every individual physical HTTP call — including the refresh
      call itself and the retried original request — gets its own
      timeout budget, not one shared budget across a whole 401→refresh→
      retry cycle. Default 20s; overridable per-request via a
      `HttpContextToken` since the new bulk order-status-sync endpoint
      (see below) can legitimately take much longer than a normal
      request (it's a real server-side loop over every distinct sender,
      one Nova Poshta call per sender, sequential — not something a
      blanket short timeout should kill).
- [x] **Copy-to-clipboard for order waybill numbers.** Hover over a
      waybill number → a copy icon appears → click copies it. Applies
      everywhere a waybill number is actually shown: Orders list,
      CRM table, Orders detail page title. Built as a new reusable
      `shared/ui/copyable-text` component (global CSS from the start,
      since it has 3 real consumers immediately) rather than duplicating
      the hover/click/feedback logic three times. Orders list's and CRM
      table's rows are both whole-row-clickable-to-detail already — the
      new copy button needed the same `.closest('.<marker-class>')`
      click/keydown-guard pattern already established for Products/
      Expenses' `.col-actions` columns, applied via a `stopPropagation()`
      in the button's own click handler plus a guard check in each
      page's `onRowClick`/`onRowSpaceKey`, since neither list had any
      per-cell interactive element before this.
- [x] **Bulk Nova Poshta status sync — real button (2026-08-30).** The
      backend now has a genuine bulk endpoint,
      `PATCH /orders/sync-statuses` → `BulkSyncStatusResponseDto
      {totalOrders, updatedCount, unmappedCount}` (confirmed in the real
      `orders.controller.ts`/`orders.service.ts#syncAllStatuses` — it
      groups every order with a waybill by sender, does one batched
      `getShipmentStatuses` Nova Poshta call per distinct sender
      sequentially, and updates whatever actually changed) — this
      replaces the earlier client-side-loop plan entirely, since a
      single request now does the whole job server-side. Added a
      "Синхронізувати статуси" button to the Orders list page (the
      original ask's "sync everything" entry point), which also now
      gets a shipment-status column (it had none before — CRM already
      showed status, Orders list didn't, and the original ask was for
      both pages to show it). Same throttle bucket as order create/
      update (20/min) but a request that can legitimately run long
      given the sequential-per-sender NP calls, hence the longer
      per-request timeout override above.
- [x] **Auto-format recipient phone number on order creation
      (2026-08-30).** Whatever format gets pasted/typed into the
      recipient phone field on the order-creation wizard should
      normalize to `+380XXXXXXXXX` (no spaces/parens). Backend's
      `RecipientDto.phone` already accepts a range of formats via
      `@IsPhoneNumber('UA')` (`class-validator` + `libphonenumber-js`
      under the hood) — this is a pure frontend UX/data-hygiene
      improvement, not something blocked on the backend. Normalizes on
      `paste` (matches what was literally asked) and on `blur` (so
      manually-typed input in any format also gets cleaned up once the
      user leaves the field) rather than on every keystroke, to avoid
      the cursor-jumping problem live-masking a text input has when
      editing isn't happening strictly at the end of the string.
      **Reviewed once, two should-fix findings, both fixed:** (1)
      `normalizeUaPhone` originally fabricated a plausible-looking but
      wrong `+380` number from *any* digit string regardless of length
      or actual origin (e.g. a pasted foreign number, or a clearly
      incomplete one) — silent data corruption a reviewer could
      concretely trace to "courier can't reach the customer." Fixed by
      only auto-prefixing `+380` when the digits match one of three
      genuinely-UA-shaped patterns (`380` + 9 digits, `0` + 9 digits, or
      a bare 9-digit national number) — anything else is returned
      untouched (digits-only, unprefixed) rather than fabricated, so it
      visibly fails validation instead of silently looking valid. (2)
      The phone `FormControl` had no format validator at all (just
      `Validators.required`), so a malformed/incomplete result from (1)
      — or any hand-typed malformed number — sailed through step-2
      validation and only ever surfaced as a disconnected, generic 400
      from the backend after the operator had already moved on. Fixed
      by adding `Validators.pattern(/^\+380\d{9}$/)` alongside
      `required`, so the wizard itself now blocks progression on a
      malformed number instead of the backend catching it late.
      Also fixed a matching nit in the copy-to-clipboard component
      (below): `CopyableText`'s 1.5s "copied" feedback reset used a bare
      untracked `setTimeout`, which could still fire and write to a
      destroyed component's signal if the row unmounted first (e.g. the
      Orders list reloading right after a copy, as the sync-statuses
      flow above does) — fixed via `DestroyRef.onDestroy` clearing the
      pending timer.
      392/392 tests passing, clean typecheck/lint/build (508.01kB
      initial bundle, ordinary cumulative-growth warning, still well
      under the 1MB error threshold).

- [x] **Products — negative stock display + sort by stock quantity
      (2026-08-31).** Backend contract change, confirmed by reading the
      real `vom-back` source rather than assumed: order creation/update
      no longer rejects insufficient stock — `orders.service.ts
      #resolveItems` has no "not enough stock" throw at all anymore,
      `stockQuantity` is decremented unconditionally (can go negative in
      the DB), and `willBeOutOfStock` (→ the order's `isOutOfStock`
      flag, already wired up frontend-side from the earlier status-flags
      work) is auto-set to `true` whenever any involved product's
      post-decrement remaining stock is `<= 0`. Frontend implications,
      scoped to the Products list page per the user's explicit ask:
      `products-list.ts#stockClass()`'s zero-check was `=== 0`, so a
      genuinely negative `stockQuantity` (now a real possibility) fell
      through to the `< 10` branch and rendered as amber "low stock"
      instead of red "out of stock" — fixed to `<= 0`. No other
      products-list logic needed to change: the quantity cell already
      just interpolates the raw number with no clamping, so negative
      values already display correctly once the color logic is fixed.
      Also added: sort-by-stock-quantity, confirmed already supported
      server-side (`ListProductsQueryDto.sortOrder: 'asc'|'desc'` on
      `GET /products`, sorts by `stockQuantity` when present, falls back
      to `createdAt desc` when omitted) — a third `stockSortOrder`
      segmented control (`За замовчуванням`/`Зростання`/`Спадання`)
      added to the existing filters row, mirroring the
      type-filter/date-sort segmented-control pattern already
      established elsewhere in this app (CRM/Orders list's "Сортування"
      control) rather than inventing a new interaction shape.
      Reviewed once — clean, no findings (specifically checked: no other
      page had a hidden zero/non-negative assumption on `stockQuantity`
      that a negative value would now break — `products-detail.html` and
      the order wizard's stock-decrement hint line both just interpolate
      the raw number with no arithmetic; and no second test in the spec
      file had the same latent ambiguous-`.segmented-control__item`-
      selector problem as the one that needed fixing). 396/396 tests
      passing, clean typecheck/lint/build.

- [x] **Products — search by name (2026-08-27).** `GET /products`
      previously only accepted `?page&pageSize&typeId` — waited on the
      backend rather than building a client-side-filter compromise (see
      "No guessing" — read-only `vom-back` access meant a server-side
      param couldn't be added from here). Backend landed an optional
      `name` param (`ListProductsQueryDto`, case-insensitive substring
      match via a regex-escaped Prisma `contains`). Added: 4th param on
      `ProductsApiService.list()`; a debounced (300ms, matching
      `SearchableSelect`'s own convention) search field on
      `products-list`, combinable with the existing type-segment filter
      in the same request, resetting to page 1 on change; a
      `hasActiveFilters` computed driving a filter-aware empty-state
      message (mirrors `orders-list.ts`'s identical pattern) so the
      "Додати товар" CTA doesn't show when the emptiness is just a
      no-match search, not a genuinely empty catalog. The order wizard's
      own unrelated `productsApi.list()` call (catalog search by type)
      updated to pass `null` for the new param, behavior unchanged.
      Reviewed once — one minor test-coverage gap (missing an explicit
      "clear the search box" test, though the underlying code already
      handled it correctly) — added, reverified clean.
- [x] **Senders — allow creating a sender without a default address
      (2026-08-27).** `CreateSenderDto` previously hard-required
      `cityRef`/`warehouseRef` server-side — waited on the backend for
      the same read-only-access reason as above. Backend landed: a
      separate optional `cityRef`/`warehouseRef` on `CreateSenderDto`
      (no longer sharing `SetSenderWarehouseDto` with the standalone
      `PATCH /senders/:id/warehouse` endpoint, which correctly still
      requires both) with `@ValidateIf` cross-field rules — send neither
      or both, never just one; `senders.service.ts#create()` skips the
      live Nova-Poshta warehouse-resolve call and creates the sender
      with `addresses: []` when both are omitted. Added: `senders-create`
      form's `cityRef`/`warehouseRef` controls dropped their individual
      `Validators.required` in favor of a new group-level
      `cityAndWarehouseTogether` cross-field validator
      (`!!cityRef === !!warehouseRef`) mirroring the backend's own rule
      exactly; `save()` builds `{apiKey}` alone or the full
      `{apiKey, cityRef, warehouseRef}` depending on which; copy updated
      to state the address is optional and addable later via the
      already-built "змінити відділення" dialog on the senders list.
      Reviewed once — clean, no findings (the cross-field validator was
      independently re-derived and confirmed correct for all four
      boolean states, including the one unreachable through the real UI,
      and confirmed to never disagree with `save()`'s own payload-
      building condition).
      359/359 tests passing, clean typecheck/lint/build (506.73kB
      initial bundle, ordinary cumulative-growth warning, still well
      under the 1MB error threshold).

## Done — global visual redesign (2026-08-30/31)

- [x] **Restyled the whole app to match two Claude Design reference
      artifacts**, dark-only (per an explicit `AskUserQuestion` — the
      references define light+dark, VOM adopts only the dark values).
      Reference artifacts (read in full via `Artifact` read, not just
      the `<style>` head captured below):
      `https://claude.ai/code/artifact/d8f32def-f6a3-4078-badb-47226b722c40`
      ("Картотека наліпок") and
      `https://claude.ai/code/artifact/617b082c-4c39-40ad-ad89-16387701bef0`
      ("Картотека замовлень"). **Important:** these two artifacts are
      NOT admin-dashboard UI references in their own content — they're
      unrelated one-off data-recovery tools (a sticker-catalog
      reconstruction page and a Nova-Poshta-export order-reconstruction
      page). The user is pointing at their *visual language/style*, not
      asking to copy their actual layout or content — confirm exact
      per-component treatment (card layout specifics, table-to-card
      breakpoints, filter placement, etc.) against the user rather than
      assuming the artifacts' own literal layout maps 1:1 onto VOM's
      pages, since neither artifact is actually a page-by-page dashboard
      spec.
      Concrete design tokens already extracted from both artifacts'
      shared CSS (identical `:root` variables in both, both light+dark
      defined):
      - **Palette (light):** `--bg:#f0ede6` `--surface:#ffffff`
        `--surface-2:#f5f2ea` `--border:#d8d3c8` `--text:#232323`
        `--text-dim:#6b6b66` `--accent:#c76a12` `--accent-ink:#fff8ef`
        `--good:#3f8a54`/`--good-bg:#e5f1e8` `--bad:#b6482f`/
        `--bad-bg:#f6e6e2` (order-catalog artifact only) `--skip:#8a8d90`/
        `--skip-bg:#e8e6e2` (sticker-catalog artifact only) — a warm
        cream/paper palette with a burnt-orange accent, a clear
        departure from VOM's current dark blueprint palette in
        `src/styles.css`.
      - **Palette (dark):** `--bg:#1a1c1f` `--surface:#232629`
        `--surface-2:#2b2f33` `--border:#3a3f44` `--text:#eae7e0`
        `--text-dim:#9a9d9f` `--accent:#e8871e` `--accent-ink:#201503`
        `--good:#5fae74`/`--good-bg:#223129` `--bad:#e0755d`/
        `--bad-bg:#33221e`.
      - **Fonts:** `IBM Plex Sans` (400/500/600/700 — body/UI text,
        replacing VOM's current Barlow), `IBM Plex Mono` (400/500 —
        likely for numeric/tabular data, matching this project's
        existing convention of a monospace font for numbers/codes),
        `Turret Road` (700/800 — a condensed display font used for a
        `.tag-face`-style heading treatment, candidate replacement for
        VOM's current Barlow Condensed wordmark/heading font).
      - **Shadow:** soft two-layer
        `0 1px 2px rgba(30,25,15,.08), 0 1px 1px rgba(30,25,15,.04)`
        (light) — a subtle card-lift treatment VOM's current flat
        blueprint style doesn't use at all.
      Explicit scope from the user, verbatim requirements: restyle tabs
      (segmented controls) to match; restyle tables to match; **switch
      Products and Expenses list pages from tables to card grids**
      (Orders/Senders/CRM stay as tables — not mentioned); restyle
      filters to match; restyle buttons to match; swap the font
      throughout to match; match the artifacts' spacing scale
      throughout ("всі відступи мають бути такі ж адекватні"); restyle
      selects/dropdowns to match.
      **What was actually built:** full rewrite of `src/styles.css`'s
      `:root` token layer (dark palette above, `IBM Plex Sans` body/
      `IBM Plex Mono` numeric-tabular/`Turret Road` display fonts, new
      6/8/10/999px radius tiers, the two-layer soft shadow) plus every
      page-local CSS file touched for consistency (login/2FA/warehouse-
      dialog card containers, dashboard/CRM/orders numeric displays
      switched to mono, hardcoded old-blue hex/rgba swept to the new
      orange accent throughout, `dashboard.ts`'s Chart.js color
      constants remapped since they live in TS not CSS). Segmented
      controls became independent inverted-pill chips (was a joined
      bordered box); status badges lost their border (flat filled
      pills). Products and Expenses list pages converted from
      `<table>` to `.card-grid`/`.entity-card` grids (Orders/Senders/
      CRM stayed tables, restyled in place, per the user's explicit
      scope). `Turret Road` scoped strictly to `.page-title`/
      `.wordmark` — dialog/card sub-headings use body font, matching
      the reference artifacts' own H2 convention rather than a blanket
      display-font application (a judgment call made by cross-
      referencing the artifacts' own markup, not guessed).
      Reviewed twice (`reviewer` agent): first pass found the old
      "blueprint corner-mark" decoration hidden via CSS rather than
      removed from 5 templates (now removed, along with the newly-
      orphaned `.blueprint-card`/`--danger` classes), an empty unused
      `copyable-text.css` still wired via `styleUrl` (deleted), and the
      Orders-detail waybill number leaking the uppercase display font
      via `.page-title` cascade (fixed with a scoped `.page-title
      .copyable-text__value` mono-font override) — plus flagged a
      missing `API_REFERENCE.md` entry for `PATCH /orders/sync-statuses`,
      which was added (with a note, verified against the real
      `vom-back` source, that this endpoint can only ever 400 on a Nova
      Poshta failure, never 502, since it has no compensating-cleanup
      step — so the existing frontend error handling needed no change).
      Second pass: clean, no findings.
      396/396 tests passing, clean typecheck/lint, clean build
      (509.22kB initial bundle, same ordinary pre-existing >500kB
      budget warning). Visually verified via Playwright + mocked-API
      screenshots across Login, Products, Expenses, Orders (list +
      detail), Senders, 2FA, and Dashboard.

## Done — survive Render cold starts after idle (2026-09-12)

- [x] **Make the app resilient to the backend's free-tier spin-down.**
      Diagnosed (measured, not assumed): `vom-back.onrender.com` sleeps
      after ~15 min without traffic; the first request afterwards took
      103s (`GET /ping`), the next one 0.38s. The 20s global request
      timeout added earlier then kills that first request (usually
      `GET /auth/2fa/status` from `twoFaConfiguredGuard`), and the guard
      has no error path, so navigation dies silently. Access tokens (15m)
      also expire during the same idle window, adding a 401 → refresh →
      retry round trip; a refresh aborted client-side while the server
      still rotates it would trip the backend's reuse detection and end
      the session. Backend hosting fix (paid plan or external pinger on
      `/ping`) is the user's call — this entry is the frontend half only:
      1. `ServerConnectionService` + `PingApiService`: ping `GET /ping`
         at startup and when the tab becomes visible after the server
         may have gone to sleep; one shared in-flight ping; a
         "Сервер прокидається…" notice if the ping takes >1.5s.
      2. `serverWakeInterceptor`: when the server may be asleep, hold
         every request until the ping answers (safe for POST/PATCH too,
         nothing is sent twice); a GET that still fails with a timeout
         or network error waits for the ping and is retried once;
         non-GET requests are never retried. Refresh gets a long
         timeout instead of the 20s default.
      3. `twoFaConfiguredGuard` error path: an unreachable server shows
         "Не вдалося зв'язатися з сервером" with a "Спробувати ще"
         button instead of a blank page; a session that was cleared
         during the attempt goes to `/login`.
      4. Proactive refresh: decode the access token's `exp` and refresh
         shortly before expiry, so the first request after idle doesn't
         need a 401 round trip. Only a real `401` from `/auth/refresh`
         ends the session — a network error or timeout no longer logs
         the user out.
      Built as planned. Details that came out of implementation/review:
      the ping carries an `IS_CONNECTION_PROBE` context token that all
      three auth/wake interceptors pass straight through (a probe must
      never gate on, or refresh through, the ping it is itself serving
      — otherwise a 401/refresh on `/ping` deadlocks); ping timeout
      150s, refresh timeout 120s, fast ping failures retried twice 3s
      apart; the clock-skew offset (`Date.now() - iat` of each freshly
      issued token) keeps proactive refresh from looping on a client
      whose clock runs ahead (resets on reload — accepted, at most one
      extra refresh per reload); `handleSessionExpired()` removed,
      session expiry now lives inside `AuthService.refreshTokens()`;
      the banner keeps a persistent `role="status"` live region and the
      failure alert reads "Не вдалося отримати дані з сервера" (also
      true for 429/500, not only network failures); shared test helper
      `core/auth/testing/build-test-jwt.ts`.
      Reviewed twice — first pass: one should-fix (probe not exempt
      from `authRefreshInterceptor`) + nits, all fixed; second pass
      clean. 447/447 tests, clean typecheck/lint, build 523.15kB initial
      (+14kB raw / +2kB gzip, same pre-existing budget warning).
      Browser-verified with a mocked API: 25s ping (longer than the 20s
      timeout) → requests held, banner at 3s, page at 25.9s; expired
      token → refresh before the first request, no 401; unreachable
      server → alert at ~13s, "Спробувати ще" recovers.
      Known follow-up (pre-existing, out of scope): two open tabs don't
      share rotated tokens (no `storage` listener), so both can refresh
      with the same refresh token and trip the backend's reuse
      detection, ending the session in both.

## Done — share the session across browser tabs (2026-09-12)

- [x] **Stop parallel tabs from killing each other's session.**
      `AuthService` reads tokens from localStorage only at startup, and
      the backend rotates refresh tokens with reuse detection
      (`vom-back` `AuthService.refresh`: a non-matching token nulls
      `refreshTokenHash` → 401 for everyone). So tab A refreshing
      leaves tab B holding a dead refresh token; B's next refresh
      trips reuse detection and ends the session in both tabs. Plan:
      1. Listen to the `storage` event in `AuthService`: when another
         tab writes a new token pair, adopt it in memory; when another
         tab clears the session (logout / expired refresh), clear this
         tab's in-memory session too and go to `/login`.
      2. Serialize refreshes across tabs with the Web Locks API
         (`navigator.locks`, secure contexts only — falls back to no
         lock when unavailable). After acquiring the lock, re-read
         localStorage: if another tab already rotated the token while
         this one waited, adopt that pair instead of calling
         `/auth/refresh` with a now-dead token.
      3. A pair adopted from another tab keeps this tab's measured
         clock offset (clock skew is per-machine), instead of
         re-deriving it from a possibly old token's `iat`.
      Built as planned (`core/auth/cross-tab-lock.ts`, `AuthService`
      storage listener + `refreshUnlessRotatedElsewhere`), plus rules
      that came out of three review passes:
      - Inside the lock, an empty storage means the session ended
        elsewhere: reset this tab in memory and go to `/login` without
        calling the API and without writing storage (another tab may be
        mid-sign-in). An adopted pair whose access token is itself
        expiring is refreshed right away, with the adopted (newest)
        refresh token, still under the lock.
      - A `401` on refresh clears the session only if storage still
        holds the token that was sent; if another tab stored a newer
        pair meanwhile, that pair is adopted and returned instead.
      - A sign-in in another tab moves this tab into the app only when
        it was waiting for a 2FA code for the same user (2FA is then
        guaranteed enabled). A tab on `/login` stays put: navigating it
        would make the guard send it to 2FA setup, and every
        `POST /auth/2fa/setup` regenerates the secret (vom-back
        `two-fa.service.ts`), invalidating the QR the first tab shows.
        A different user signing in elsewhere only resets the cached
        2FA status.
      - Spec harness: `vi.restoreAllMocks()` moved to the root
        `afterEach` — the file-level `Router.prototype` spy was
        accumulating calls across tests.
      Accepted as-is: a tab waiting for a 2FA code while a *different*
      user signs in elsewhere shows the setup view with an empty QR
      (cosmetic, no setup call; needs two admins in one browser).
      Residual risk the frontend can't close: cross-process
      localStorage propagation isn't ordered against the lock grant,
      and login/verify-login aren't under the lock — the complete fix
      would be a short backend grace window for the previous refresh
      token (user's call; vom-back is read-only here).
      468/468 tests, clean typecheck/lint, build 525.08kB initial.
      Browser-verified with two real tabs (shared localStorage, real
      storage events + Web Locks) against a mock backend with rotation
      and reuse detection. With sync disabled, the scenario reproduced
      the bug: the concurrent refresh hit reuse detection and both tabs
      landed on `/login`. With the fix: one startup refresh adopted by
      the other tab, a later rotation used by the other tab with no
      refresh, logout propagated, zero reuse detections.

## Done — split dashboard stats by brand (VOM / M) (2026-09-12/13)

- [x] **Filter the dashboard by brand: VOM = keychain + custom sticker,
      M = sticker.** Checked against the real vom-back source:
      `GET /dashboard` only takes `dateFrom`/`dateTo` and sums whole
      orders (`totalAmount`) and all expenses; product type lives on
      each order *item* (`items[].productTypeId`, orders may mix types);
      `totalAmount` is exactly the sum of item `subtotal`s; expenses
      only have an `ExpenseType` (raw_poster / keychain_blank / delivery
      / other), no link to a product type. Frontend can't aggregate
      itself (orders are paginated), so the split must be computed
      server-side.
      Decisions (user, via AskUserQuestion): expenses get an explicit
      group chosen on entry — VOM / M / shared (`null`); a group's
      profit = its revenue − its own expenses, shared expenses reported
      separately, not allocated. A mixed order counts in *both* groups
      for order count and shipment statuses; revenue is split exactly by
      item subtotals.
      Backend asked for (spec sent to the user): `ProductType.brand`
      (`'vom' | 'm'`, seeded), exposed by `/dictionaries/product-types`;
      `Expense.brand` (`'vom' | 'm' | null`) on create/update/response;
      `GET /dashboard?brand=vom|m` with group-scoped revenue,
      revenueByDay, orderCount, shipmentStatusBreakdown, own expenses,
      expensesByCategory, profit, plus `sharedExpenses`.
      Backend landed 2026-09-13; re-verified against the real
      `vom-back` source before building against it (not just the
      user's paraphrase): `DashboardQueryDto.brand`, the service's
      `typeIds`/`orderWhere`/`expenseWhere` split and the `brand
      ? aggregate(OR: [brand: null, brand: {isSet: false}]) : null`
      shared-expenses query all matched exactly as described.
      Built: `ProductBrand = 'vom' | 'm'` in `shared/models/`;
      `ProductType.brand` added to the dictionary model;
      `Expense.brand`/`CreateExpensePayload.brand` (required in the
      payload type — the form always sends an explicit value, never
      omits it, so create and update behave the same way from the
      frontend's side); `DashboardSummary.sharedExpenses`;
      `DashboardApiService.getSummary()` gained a `brand` param.
      Dashboard: «Усі/VOM/M» segmented-control chips next to the date
      filters; a "спільні витрати: N ₴" hint under "Загальні витрати"
      and a "без спільних витрат" hint under "Прибуток", both only
      when `sharedExpenses !== null`. Expenses form: a «Група» select
      (Спільна/VOM/M) right after the type select, mapping the empty
      option to `null`. Expenses list: a `.status-badge.badge-info`
      group pill (VOM/M) next to the type in each card's meta row, new
      `.entity-card__meta-group` wrapper so it doesn't disturb the
      existing type/date `space-between` layout — no badge for a
      shared expense.
      Reviewed clean (structure, standards, backend-contract
      conformance, security) — two coverage nits raised (the
      shared-expenses hint test never exercised `sharedExpenses: 0`,
      distinct from null/falsy; a stale API-service fixture missing
      the new field), both fixed. 478/478 tests (was 468 — 10 new),
      clean typecheck/lint, build 525.10kB initial (same pre-existing
      budget warning). Browser-verified:
      switching Усі → VOM → M refetches and re-renders correctly,
      shared-expenses hints appear only in group mode, group badges
      render on expense cards, the edit form pre-fills the right group
      or "Спільна".
      `API_REFERENCE.md` updated for `product-types`' new `brand`
      field, `expenses`' `brand` field on create/update/response, and
      `GET /dashboard`'s `brand` query param + `sharedExpenses`
      response field.

## Done — table fixes: flags divider, left alignment (2026-09-12)

- [x] **Orders list "Мітки" cell divider is misaligned.** Cause:
      `.col-flags { display: flex }` sat on the `<td>` itself, so the
      cell stopped being a table cell (no row-height stretch, its
      bottom border floats). Fixed: plain `<td class="col-flags">` with
      the two status badges wrapped in an inner `<span class=
      "order-flags">` carrying the flex layout instead.
- [x] **Every table cell left-aligned** (senders, orders, CRM, and the
      order detail items table): user wants numbers and action
      buttons left-aligned too. Cause: global `.col-num` and
      `.col-actions` set `text-align: right` (headers stayed left
      because `.data-table th` is more specific). Fixed: `.col-num`
      keeps only the mono font; the `.col-actions` rule is gone (the
      class stays as the click-guard hook `closest('.col-actions')`,
      confirmed unaffected). Card grids (Products/Expenses) were
      already left via flex `justify-content`, not `text-align` — no
      change needed there.
      Reviewed clean (one process nit: this entry wasn't yet marked
      done — fixed now). 468/468 tests, clean lint/build (525.04kB,
      same pre-existing budget warning). Verified in a real browser:
      every row's cells share one bottom edge, and computed
      `text-align` on every `<td>` across orders/senders/CRM/order-
      detail came back `start`.
- [x] **Recipient city/warehouse/postomat rows removed from order
  detail** (2026-09-13, user decision). Found alongside the table
  fixes above: these rows showed raw NP refs (uuids) instead of names.
  Confirmed on both ends: `DeliveryDetails` (Prisma `type`, embedded
  in `Order`) only ever stores `cityRef`/`warehouseRef`/`streetRef`/
  `postomatRef` — no name field, nothing to read; no NP API method
  here resolves a bare ref back to a name (`searchCities` is
  name→ref only; `getWarehouses`/`getPostomats` list a whole city,
  not a single ref). Rather than build the backend name-snapshot fix,
  the user decided the whole section was redundant next to "Доставка"
  (the delivery-type label) and had all three rows removed —
  `orders-detail.html` no longer renders "Населений пункт" /
  "Відділення" / "Поштомат" at all. `cityRef`/`warehouseRef`/
  `postomatRef` stay in the `Order` model (still needed elsewhere,
  e.g. re-fetching warehouses on the edit page); no spec asserted on
  the removed rows. tsc/tests (468/468)/lint/build all clean;
  markup-only removal, not sent through a separate reviewer pass.

## Done — product-type filter on Orders list (2026-09-13)

- [x] **Add a "Тип товару" filter to the Orders list page — Наклейка /
      Кастомна наклейка / Брелок.** Superseded direction: the user first
      asked for VOM/M/Спільне brand chips, then simplified the ask to a
      plain per-product-type filter, matching the one CRM's table
      already has (`crm-table.html`'s `productTypeId` select + "Усі
      типи"). No brand/group concept needed here at all — just the
      existing `product_types` dictionary (3 items today: sticker,
      custom_sticker, keychain).
      Checked against the real vom-back source: `GET /orders`
      (`ListOrdersQueryDto`/`OrdersService.findAll`) has zero product-
      type filtering — only `page`/`pageSize`/`dateFrom`/`dateTo`. CRM
      already solved exactly this for `GET /crm/table`
      (`ListCrmQueryDto.productTypeId` → `crm.service.ts`:
      `...(query.productTypeId && { items: { some: { productTypeId: query.productTypeId } } })`)
      — the ask is to add the identical filter to Orders, not to invent
      a new mechanism. The existing "Нові/Старі" sort chips on this
      page are client-side only (`orders-list.ts`'s `displayedOrders`,
      gated by `canSort() = total() <= pageSize`), which doesn't scale
      to a real filter that must affect `total`/pagination the way
      `dateFrom`/`dateTo` already do — this needs the same backend
      query param CRM has, not a frontend-only reorder.
      Spec to send the backend: `ListOrdersQueryDto` gains
      `productTypeId?: string` (`@IsOptional() @IsMongoId()`, mirroring
      `ListCrmQueryDto.productTypeId`); `OrdersService.findAll` adds
      `...(productTypeId && { items: { some: { productTypeId } } })` to
      its `where`, identical to `CrmService`'s own filter.
      Backend landed 2026-09-13; re-verified against the real
      `vom-back` source (`ListOrdersQueryDto.productTypeId`,
      `OrdersService.findAll`'s `where` clause, controller wiring) —
      matches the spec exactly. `API_REFERENCE.md`'s Orders section
      was already updated by the backend team.
      Built: `OrdersApiService.list()` gained a `productTypeId: string
      | null` param; `orders-list.ts` a `productTypeId` signal +
      `onProductTypeChange()`, wired into `hasActiveFilters()`/
      `resetFilters()`, page resets to 1 on change; `orders-list.html`
      got the "Тип товару" `<select>`, copied verbatim from
      `crm-table.html` (`filter-select` class, "Усі типи" option,
      `dictionaries.productTypes()`).

## Done — shipment status colors + a 5th status (2026-09-13)

- [x] **Restyle shipment-status colors and add "Переадресовано".**
      Backend added a 5th status (seed code `redirected`, label
      "Переадресовано") alongside the existing 4. New user-specified
      palette: shipped=orange (unchanged), delivered=blue (was green),
      received=green (was gray/muted), refused=red (unchanged),
      redirected=yellow (new). Applies everywhere the shared
      `shipmentStatusBadgeClass()` util is consumed — Orders list,
      Orders detail, CRM table — plus the Dashboard's separate
      Chart.js hex-color map (badge classes can't drive canvas
      colors).
      New CSS tokens in `styles.css` (delivered/redirected only —
      shipped/received/refused reuse the existing info/success/danger
      tokens, chosen to sit in the same warm-dark-palette family as
      the existing success/error pair): `--color-delivered-text:
      #6ea2dd` / `--color-delivered-bg: #192534`; `--color-redirected-
      text: #dbb866` / `--color-redirected-bg: #2e2614`. Two new
      `.status-badge--delivered`/`--redirected` classes, same
      shape as the existing variants (no border, matching this
      session's earlier borderless-pill redesign decision).
      `shipmentStatusBadgeClass()` updated: `received` now reuses
      `status-badge--success` (was `--muted`) instead of a dedicated
      class, since green was freed up by delivered's move to blue.
      Gave this previously-untested util its own spec file (pre-
      existing gap, closed while touching it).
      `dashboard.ts`'s `SHIPMENT_STATUS_COLORS` hex map updated to the
      same 5 colors (delivered/received swapped, redirected added) so
      the shipment-status donut chart matches the badges everywhere
      else.

## Done — Products/Expenses card-grid auto-fits, capped at 5 columns (2026-09-13)

- [x] **Fix empty gaps in the card grid at wide viewports/zoom levels,
      cap at 5 columns per row.** Root cause: `.card-grid` used
      `grid-template-columns: repeat(auto-fill, minmax(220px, 1fr))`.
      `auto-fill` reserves a grid track for every column that
      *could* fit the container width, even ones with no card to put
      in them — an incomplete last row (or any row with fewer cards
      than fit) left those extra tracks empty instead of letting the
      real cards stretch into the space, which is exactly the "порожнє
      місце" the user saw when zooming. There was also no upper bound,
      so a wide enough viewport could show 6, 7, 8+ columns (seen in
      the user's own screenshot: 7 per row).
      Fixed: switched to `auto-fit` (collapses empty tracks, so
      existing cards fill the row instead of leaving blank space) and
      capped the column count at 5 with the standard CSS-only
      "N-column auto-fit" formula — the `minmax()` floor is
      `max(220px, calc((100% - 4 * 16px) / 5))`: on a wide screen this
      evaluates to the exact width 5 columns need to fill 100%, so the
      grid algorithm can't fit a 6th column (it would be narrower than
      the floor); on a narrow screen the `max()` falls back to the
      original 220px floor, so mobile/narrow behavior is unchanged.
      Shared `.card-grid` class, so this applies to both Products and
      Expenses (the user only mentioned Products, but Expenses has the
      exact same underlying bug and the same class — fixing the shared
      rule once is correct, not scope creep).

## Done — split dashboard revenue into realized/pending/lost (2026-09-13)

- [x] **Split dashboard revenue by shipment-status outcome, and rebase
      profit on realized revenue.** Currently `totalRevenue` sums
      `totalAmount` for every order in the period with zero regard to
      `shipmentStatusId` — an order that's still in transit, sitting
      unclaimed at a branch, or outright refused counts exactly the
      same as one the customer has actually received and paid for
      (checked directly in `dashboard.service.ts`). User wants to see
      what money is actually realized vs. still just potential.
      Decided with the user (after checking the real NP status-code
      groupings in `prisma/seed.ts` — "Доставлено" only means
      *arrived at the branch*, not collected/paid; "Отримано" is the
      only status that means the recipient actually took it, which
      for cod/partial payment is also when the cash is actually
      collected): three buckets, not two — a refused order is a lost
      sale, not "still pending".
      - **Реалізовано** (`realizedRevenue`) — status code `received`
        only.
      - **В очікуванні** (`pendingRevenue`) — no status yet (`null`),
        `shipped`, `delivered`, `redirected`. Redirected is still a
        live, moving order, not a loss.
      - **Втрачено** (`lostRevenue`) — status code `refused` only.
      Invariant: `totalRevenue === realizedRevenue + pendingRevenue +
      lostRevenue` (partitions every order exactly once) — worth a
      backend unit test.
      `totalRevenue` itself stays unchanged (still the gross/all-
      orders figure, useful on its own) — this is additive, not a
      replacement, mirroring how `sharedExpenses` was added alongside
      `totalExpenses` rather than redefining it. `profit` DOES change
      meaning though (user's own suggestion, confirmed): `realizedRevenue
      - totalExpenses` instead of `totalRevenue - totalExpenses`, so
      the profit card stops looking better than reality.
      Explicitly deferred for now (user's call, keeping scope tight):
      payment-type nuance (a `full`-paid order's money already arrived
      regardless of shipment status, unlike `cod`/`partial`) — noted
      as a possible future refinement, not part of this pass.
      Spec to send the backend: `DashboardResponseDto` gains
      `realizedRevenue`/`pendingRevenue`/`lostRevenue: number`, and
      `profit`'s formula changes. All three (like `totalRevenue`
      already does) must respect the `brand` filter the same way —
      reuse the existing `revenueOf(order)` helper (item-subtotal sum
      when `brand` is given, else `order.totalAmount`) per bucket,
      not the whole order total once `brand` narrows things down. No
      new Prisma query needed: `shipmentStatuses` is already fetched
      for `shipmentStatusBreakdown`; build a `Map<statusId, code>`
      from it and re-use it to bucket each already-fetched order by
      its `shipmentStatusId` (`null`/unmapped code → pending).
      Backend landed 2026-09-13; re-verified against the real
      `vom-back` source (`dashboard.service.ts`'s if/else-if/else
      bucketing — every order hits exactly one branch via the shared
      `revenueOf(order)` helper, so the `totalRevenue === realized +
      pending + lost` invariant holds unconditionally; `profit:
      realizedRevenue - totalExpenses`; the three new fields are
      plain non-nullable `number`, unlike `sharedExpenses: number |
      null`) — matches the spec exactly.
      Built: `DashboardSummary` gained the three required `number`
      fields. Under "Загальний дохід": two unconditional hints
      ("реалізовано: N ₴", "в очікуванні: N ₴") plus a conditional
      one ("втрачено: N ₴", shown only when `lostRevenue > 0`, styled
      red via a new `.metric-card__hint--negative` reusing the same
      `--color-error-text` token `.metric-value--negative` already
      uses). Under "Прибуток": a new unconditional hint "на основі
      реалізованого доходу" — since the card's meaning silently
      changed, it stays legible without reading the code.
      `profitMargin` was also rebased from `profit / totalRevenue` to
      `profit / realizedRevenue` (zero-guard moved to match) — not
      explicitly asked for in so many words, but the necessary
      completion of "profit shouldn't look better than reality":
      leaving margin on the old gross-revenue basis while profit
      moved to realized-only would produce a number that means
      neither the old nor the new thing (confirmed via a dedicated
      regression test using deliberately divergent totalRevenue vs.
      realizedRevenue). `averageOrderValue` was deliberately left on
      `totalRevenue` — it's about the size of orders placed, not cash
      actually collected, so no reason to rebase it.
      Reviewed clean (one process nit: this entry wasn't yet flipped
      to done — fixed now). 495/495 tests (was 490 — 5 new: the
      margin-rebase regression test, always-visible-hint test,
      realized/pending hint test, lost-revenue-hint presence/absence
      tests, plus the zero-guard test corrected to override
      `realizedRevenue` instead of the now-irrelevant `totalRevenue`),
      clean typecheck/lint, build 525.45kB initial (unchanged — no
      new dependencies). Browser-verified: all three hint lines under
      "Загальний дохід" render with correct values and color, and
      "маржа 60%" correctly reflects `profit/realizedRevenue`
      (18000/30000), not the gross-basis 45% the old formula would
      have shown.

## Done — sender filter on Orders list (2026-09-19)

- [x] **Add a "Відправник" filter to the Orders list page.** Backend
      landed and re-verified against the real `vom-back` source
      (`ListOrdersQueryDto.senderId`: `@IsOptional() @IsMongoId()`;
      `OrdersService.findAll` adds `...(senderId && { senderId })` to
      the same `where` as the date/product-type filters, so they
      combine with AND and `total` honours it; controller passes it
      through; `GET /senders` caps `pageSize` at 100). An unknown-but-
      valid id returns `200 { items: [], total: 0 }`; a non-Mongo id
      returns 400 (unreachable from a dropdown).
      Plan: `OrdersApiService.list()` had grown to 5 positional params
      (page, pageSize, dateFrom, dateTo, productTypeId) and would be 6
      with this — switch it to `list(page, pageSize, filters)` with an
      `OrdersListFilters` object, exactly the pattern `CrmApiService`/
      `CrmTableFilters` already use for its 4 filters (interface lives
      in the api service file, like CRM's). `orders-list.ts` loads
      senders once via `SendersApiService.list(1, 100)` (same
      100-per-page fetch `orders-detail.ts` already does) and renders
      a "Відправник" `<select>` ("Усі відправники" first, `items[].id`
      as value, `fullName` as label), wired like the product-type
      select: `[value]` bound to a `senderId` signal, page resets to 1
      on change, included in `hasActiveFilters()`/`resetFilters()`;
      `senderId` is omitted from the query entirely for "Усі
      відправники". If the senders fetch fails the select just stays
      at "Усі відправники" only — the list itself must not break.
      Sender data for each row isn't needed (rows already carry
      `senderId`, and the user asked for a filter, not a column).
      Built as planned. `orders-list.spec.ts`'s `create()` now also
      flushes the constructor's `GET /senders?page=1&pageSize=100`
      (otherwise `httpMock.verify()` fails) and has an `'error'` mode
      for the failure case.
      Reviewed clean. Accepted as-is, per the reviewer: a sender
      deactivated after the page loaded stays in the dropdown until
      reload (benign — the filtered request just returns fewer/no
      rows); >100 senders would silently truncate the dropdown, the
      same cap `orders-detail.ts` already assumes for one business's
      NP accounts. One optional nit taken: the filtered-empty-state
      text said "За обраний період…" even for a sender/type-only
      filter — now "За обраними фільтрами нічого не знайдено. Змініть
      або скиньте фільтри." (also dropped the misleading "create your
      first order" half). 504/504 tests (was 495 — 9 new), clean
      typecheck/lint, build 525.45kB initial (unchanged). Browser-
      verified with a mocked API: dropdown lists "Усі відправники" +
      both senders; picking one sends `senderId=…` and narrows the
      table; "Скинути" restores all rows, clears the select, and
      sends no `senderId`.

## Done — sticker generator tool (2026-09-19)

- [x] **Text → SVG sticker tool (sidebar tab + page `/stickers`).**
      Built and reviewed clean (reviewer fix loop done, 628 tests). Skill:
      `.claude/skills/sticker-generator/SKILL.md`.
      Assets checked 2026-09-19 (`.claude/artifacts/sticker-assets/`):
      `Jua-Regular.ttf` (2.1 MB static TrueType, OFL, fsType 0, GPOS
      kerning, capHeight 711/1000 — Latin/digits/Hangul only, **no
      Cyrillic**) and `instagram.svg` / `tik-tok.svg` (paths only, one
      colour, no strokes/transforms).
      Confirmed with the user (AskUserQuestion): two colours (background
      + artwork), no cut line, size = a select of presets 10×2, 13×2,
      16×3, 18×4, 20×4, 22×5, 25×5 (proportions now, cm later; the
      sample SVG's 1057×235 is exactly 18:4), single-line text, icon
      none/Instagram/TikTok always on the left, fonts and icons supplied
      by the user. Layout proportions (icon = 2× cap height, gap = 0.75×
      icon, padding 16.6 % of height) were measured off the user's sample
      SVG; the icon is centred on the text body (baseline → ink top,
      capped at cap height, descenders ignored) so lowercase-only words
      don't sit low.
      Built: `features/sticker-generator/` (page with a Reactive Form and
      `[attr.d]` preview — no `innerHTML`; pure `layout-sticker`,
      `path-data`, `svg-export`, `contrast`, `file-name`, `download-file`,
      `opentype-glyph-source`; `FontLibraryService` with native `fetch`,
      caching and an injectable parser loader), `src/types/opentype.d.ts`,
      `public/fonts/Jua/`, `FEATURE_ROUTES.stickers`, lazy route,
      sidebar entry "Наклейки" (+ sidebar spec 7→8 links). Dependency:
      `opentype.js` 2.0.0 (MIT, zero deps), imported via
      `opentype.js/dist/opentype.mjs` because the package's `browser`
      field points at an IIFE build (plain import made the production
      build warn "not ESM").
      Verification so far: 627/627 tests (was 504), clean typecheck/lint,
      build with no new warning; `opentype` is its own lazy chunk
      (≈240 kB raw) and the initial bundle grew only by the sidebar
      icon + entry (525.45 → 529.22 kB, ≈3.3 kB of it the Lucide icon).
      Mutation-checked the layout rules (found and fixed one tautological
      test that imported the constant it verified). Real-browser check
      (Playwright): the page loads `fonts/Jua/Jua-Regular.ttf` with plain
      `fetch` and no `Authorization` header, renders Instagram/TikTok +
      text, a Cyrillic string lists the missing letters and blocks
      download, the downloaded `sticker-kolostrack-18x4.svg` (18.6 kB, 4
      paths, no `<text>`/`NaN`) opens and renders correctly on its own.
      Note for the reviewer: fonts are loaded with native `fetch`,
      deliberately not `HttpClient` (interceptors would attach a token,
      gate on the cold-start ping and apply a 20 s timeout to static
      assets).

## Suggested build order

Foundations (scaffold + core auth/guards/interceptors/API layer + shell
layout) → Auth (login + 2FA) → Senders → Products → Orders (the wizard,
largest single feature) → Expenses → CRM table → Dashboard. Mirrors the
backend's own build order, since the frontend's dependency chain follows
the same shape (Orders needs Senders + Products ready first, CRM/Dashboard
are read-only views built last since they aggregate everything else).

## Done — sticker mock-up PNG on a photo (2026-09-19)

- [x] **PNG mock-up: 1-5 stickers on one client-supplied photo.**
      Decided with the user (AskUserQuestion): "Add to photo" button snapshots
      the current sticker (max 5, each removable, each still downloadable as
      its own SVG); layout = one vertical column centred horizontally and
      vertically on the photo; every sticker the same width (0.6 x photo
      width, height from its own preset ratio; user changed this from real
      relative scale), gap = 4% of the width, shrink the block if it exceeds
      the photo; no rotation, soft drop shadow; PNG of the whole mock-up,
      capped at 2000 px wide (photo 1805x2390 portrait, so no upscaling).
      Photo: `.claude/artifacts/sticker-assets/background.png` (6.3 MB) is
      compressed to `public/mockup/background.jpg`; the original stays.
      Implementation: native `<canvas>` (SVG -> Image -> drawImage -> toBlob),
      no new dependency; pure `layoutMockup` + `MockupRenderer` service with
      injectable canvas/image seams so it is unit-testable in jsdom.

## Done — sticker page: copy mock-up + HEX colour input (2026-09-19)

- [x] **"Копіювати макет"** copies the mock-up PNG to the clipboard
      (`utils/copy-image.ts`, async Clipboard API; the PNG is encoded only
      after the support check). Individual SVGs stay download-only.
- [x] **HEX colour input** — `components/color-field` (ControlValueAccessor:
      native picker + HEX text; 6 digits with/without `#` apply at once,
      3-digit shorthand expands on change/blur, invalid text reverts).
      Reviewed: no blockers; the two actionable nits fixed.

## Done — keychain mock-ups page, base interface (2026-09-20)

- [x] **New sidebar tab "Брелки" + page `/keychains` (feature
      `features/keychain-mockups`), base interface only.**
      Requested by the user; more than a raster→SVG converter — the page
      will build keychain (брелок) mock-ups, all on the frontend. Details
      (keychain types, styles, tracing, mock-up rendering) come later; this
      pass reserves the page and builds the UI shell only.
      Layout: form on the left, previews on the right.
      Left form: photo upload (usually black-and-white, later traced),
      keychain-type select, optional logo select (reuses the sticker
      generator's Instagram/TikTok/Telegram icons), text input, font select
      (reuses the sticker fonts), and a reserved block for mock-up styles.
      Right: preview area for several mock-ups (one per style) with reserved
      download / copy actions, plus a reserved SVG-download block below the
      previews.
      Decisions taken without the user (to confirm): route `/keychains`,
      label "Брелки", Lucide `KeyRound` icon, photo limit PNG/JPEG/WebP up to
      10 MB, text limit 40 chars, single text field, keychain types and
      styles left EMPTY (not invented), fonts/icons imported from the
      sticker-generator feature (cross-feature import — a move to `shared/`
      is an open structural question).
      Not built yet (by design): tracing (potrace, `esm-potrace-wasm`,
      GPL accepted — see `.claude/artifacts/trace-test/`), mock-up
      rendering, real download/copy, styles.
      Skill: `.claude/skills/keychain-mockups/SKILL.md` (update after the
      user's clarifications).

## Done — sender warning on order creation step 1 (2026-09-25)

- [x] **Order creation, step 1 ("Відправлення"): show a warning that the
      shipment goes out from the active sender** (name from the already
      loaded `activeSender`, no extra request). Shown as a large warning
      card (`.sender-notice`: icon, title, name, phone) instead of the small
      `warning-banner`. Hidden while there is no active sender (step 2
      already shows the "no active sender" fallback and blocks submit).

## Done — sticker generator: original-colour icons (2026-09-25)

- [x] **Two new icons with their original colours (`instagram-color.svg`,
      `tik-tok-color.svg`) selectable in the sticker generator.** They never
      take the artwork colour: Instagram text is filled with a gradient
      (orange → pink → purple, the icon's own colours), TikTok text is black.
      The background colour stays selectable; the artwork-colour field is
      hidden for these icons. Model change: layers with their own fill
      (`#rrggbb` or `url(#gradient)`) + gradients (radial ones carried through
      the icon's scale/translate as a matrix), exported as `<defs>` +
      per-path `fill`. Decisions taken without the user (to confirm): text
      gradient = linear, bottom-left → top-right across the text, stops
      #FA8F21 / #D82D7E / #8C3AAA; contrast warning uses the fixed text colour
      (black / mid gradient stop).
      Reviewed: no blockers; the disabled-artwork-control finding fixed.

## Done — Nunito font for Cyrillic stickers (2026-09-25)

- [x] **Second sticker font: Nunito ExtraBold** (`public/fonts/Nunito/`,
      static TTF instanced from Google Fonts, 125 kB, OFL.txt alongside;
      glyf outlines + GPOS; full Ukrainian Cyrillic + Latin verified by
      parsing the cmap). Chosen by the user from a researched shortlist
      (Nunito ExtraBold > Nunito Black > Rubik Bold > Comfortaa Bold).
      Jua stays the default first font.

## Done — sticker content scale XS–XL (2026-09-25)

- [x] **Sticker generator: scale modes XS / S / M / L / XL for the whole
      composition (icon + text).** Factors of the padded fit size: 0.5, 0.65,
      0.8, 0.9, 1 (XL = the previous behaviour, stays the default); the
      composition stays centred. `contentScale` option of `layoutSticker`,
      select "Масштаб вмісту" on the page. Factors are my choice, not the
      user's — to confirm.
      Reviewed clean (no blockers, no should-fix).
      Revised on the user's feedback: XS 0.7 / S 0.85 / M 1 (default) / L 1.1 /
      XL 1.2, with a clamp to an 8 % minimum edge padding so enlarged
      content never leaves the sticker.

## Done — order search on Orders and CRM pages (2026-09-25)

- [x] **Search by waybill number / recipient name on `/orders` and `/crm`.**
      Backend contract verified in `vom-back` (`ListOrdersQueryDto`,
      `ListCrmQueryDto`, `buildOrderSearchFilter`): optional `search`,
      `@IsNotEmpty` + `@MaxLength(100)` (empty → 400, >100 → 400); words are
      AND-ed against waybill, last/first/middle name, case-insensitive.
      Frontend: new shared `SearchInput` (debounced 350 ms, `clear()`),
      `search` added to `OrdersListFilters` / `CrmTableFilters` and sent only
      when non-empty (trimmed); a change resets to page 1; Orders' "Скинути"
      also clears it. Placeholder lists what can be searched.
      Reviewed: no blockers; two should-fix fixed (reset now cancels a pending
      debounce; list loads cancel the previous in-flight request via
      unsubscribe so late answers cannot overwrite newer ones).

## Done — keychain mock-ups: real generator (2026-09-26)

- [x] **`/keychains` — from UI shell to a working generator.**
      Material in `.claude/artifacts/keychains-assets/` (13 keychain photos →
      `public/keychains/*.jpg` 1512x2016, 36 brand marks →
      `public/marks/*.svg`, `example-result.svg`, `result-example.png`).
      Decisions with the user: photos/marks are served from the app itself
      (Vercel static, Cloudinary not needed now); the uploaded photo never
      leaves the browser; fonts = the two sticker fonts (Jua, Nunito);
      the artwork can be a traced photo, a mark, or both, plus optional
      text (default order photo → mark → text, centred; final layouts come
      later); potrace (`esm-potrace-wasm`, GPL accepted) on the main thread
      (measured ~20 ms for 1134x1060, no Worker needed yet).
      Pipeline: photo → threshold + crop to ink + 2x-style upscale (pure JS)
      → potrace → absolute `M L C Z` path → `layoutArtwork` into the type's
      print area → canvas (base photo + artwork, `multiply` for dark ink) →
      PNG download/copy; artwork SVG download (1 unit = 1 px of the full-size
      3024x4032 photo, like the user's example).
      Decisions taken without the user (to confirm): print areas were
      measured by hand from the photos (approximate rectangles); default ink
      = white on the three dark bases, near-black otherwise; layout ratios
      (photo ≤ 62 %, mark ≤ 22 % of the area height when combined); mark
      labels corrected (Kawasaki, Mustang), `kaya`/`rottor` kept as named.
      Reviewed: no blockers; fixed even-odd marks (Benelli, Loncin), serialised
      trace runs, exponent numbers in potrace output, defs/clipPath paths
      ignored. Accepted for now: cross-feature imports from sticker-generator
      (a move to `shared/` is a separate refactor), 13 MB of JPEGs.

## Done — keychains: fixed ink, 90° rotation, scale XS–XL (2026-09-27)

- [x] **Keychain page changes requested by the user.**
      (1) No ink-colour control: the colour comes from the keychain type —
      black metal: white; other metals: black; leather and eco-leather:
      medium brown `#6f4a2b` (user's pick); the two black leather bases get
      the brown drawn over the photo (`source-over`), the rest is
      multiplied. (2) Text and mark can be laid out horizontally (as now) or
      rotated 90° counter-clockwise along the keychain (user's pick over
      "stack vs side by side"); in vertical mode the photo stays upright in
      the top half and the rotated mark + text fill the bottom half.
      (3) Scale XS/S/M/L/XL for the whole artwork (same factors as the
      stickers, default M), clamped to the print area.

## Done — keychain photo drop zone (2026-09-27)

- [x] **Larger photo picker with drag-and-drop** on `/keychains`
      (`.keychain-dropzone`; the same validation/tracing path as the file
      dialog; highlight while dragging; keyboard accessible). Verified in a
      real browser with a synthetic `DataTransfer` drop.

## Done — keychains: rotation direction + exact centring (2026-09-27)

- [x] **User feedback from a screenshot of the white tag.** (1) Rotation must
      be −90° (clockwise, text reads top to bottom); my first version was
      counter-clockwise. With the flip the mark goes on the left and the
      text on the right. (2) The artwork sits low on the tag: the hand-drawn
      print areas were approximate. Re-measure every keychain's real surface
      (flood fill + row/column occupancy to ignore chain, ring and tab),
      centre the print area on it, and check each of the 13 with an overlay.
      Done: clockwise rotation (mark left, text right, text reads top to
      bottom); all 13 print areas re-centred on the real surface and checked
      by overlay and in the browser (horizontal and vertical, every type).

## Done — keychains: flicker fix + larger scales, default L (2026-09-27)

- [x] **(1) The mock-up "blinks" when the type changes.** Causes: the
      "Збираємо макет…" line and the disabled buttons toggle on every render
      (layout shift), and the canvas is re-sized (cleared) on every draw.
      Fix: resize only when the photo size differs, show the busy state only
      if a render takes longer than ~150 ms, and show it as an overlay so the
      layout never jumps. (2) Keychain-specific scales, all larger than the
      sticker ones: XS 0.8, S 1.0, M 1.15, L 1.3 (default), XL 1.5 (user:
      "a bit bigger for all values, L as the standard").
      Also: all 13 print areas enlarged (the artwork cannot outgrow its
      area), default scale L; verified in the browser (no layout shift or
      blank frames).

## Done — keychains: text size control (2026-09-27)

- [x] **Separate text size XS–XL** (user: "font size must also be changeable").
      Multiplies only the text block (0.6 / 0.8 / 1 / 1.3 / 1.6, default M =
      current size), clamped to the area edge so a bigger text never forces
      the mark or the photo to shrink for width; works in both orientations.

## Done — keychains: smaller text sizes + settings in separate cards (2026-09-27)

- [x] Text size factors lowered to 0.4 / 0.55 / 0.7 (default M) / 0.85 / 1;
      the left column is now four cards (Брелок, Зображення, Марка,
      Текст) inside one form; verified in the browser.

## Done — keychains: per-block scale and orientation (2026-09-27)

- [x] **Scale and orientation set separately for the image, the mark and
      the text** (user; the overall scale in the "Брелок" card is removed).
      Layout model: every block has its own factor and its own rotation
      (0 / −90°). Upright blocks stack top to bottom; rotated blocks stand
      side by side in a rotated frame; when both kinds exist the upright
      stack takes the top half and the rotated row the bottom half (as
      before). Per-block factors clamp to the area width, the stack shrinks
      uniformly if too tall; limits relax to the area edge whenever some
      factor > 1. Defaults keep the current look: image and mark L (1.3),
      text M (0.91 = 0.7 × 1.3).

## Done — marks reorganised by brand into icon/text/combined (2026-09-27)

- [x] **`public/marks/<id>/` per brand**, replacing the flat `public/marks/<id>.svg`.
      Each brand folder holds whichever of `icon.svg` / `text.svg` /
      `combined.svg` its source artwork actually supports — nothing
      invented. Of the 36 marks: 19 already had icon+text combined in one
      file — split by hand (path-by-path, verified with numbered-overlay
      renders and a side-by-side icon/blue-text check) into all three files;
      4 were icon-only and 13 text-only — kept as their one existing file,
      no fabricated second part; 2 (Loncin, Zonsen) turned out to be a
      single fused path (icon and letters merged into one contour) that
      cannot be safely split without redrawing — kept as `combined.svg`
      only.
      Found and fixed one bug while splitting: the first generator baked
      each group's offset as an SVG `transform="translate()"` attribute,
      which browsers render correctly but `parseMarkSvg` (used by the app)
      ignores — silently misplacing/cropping the traced-out group. Fixed by
      baking the translation into the path `d` data itself; re-verified all
      17 split marks through the real app pipeline (not just standalone
      SVG) after the fix.
      Data: `KeychainMark.variants: Partial<Record<'icon'|'text'|'combined', string>>`
      replaces the single `url`; `MarkLibrary.load(mark, variant)` caches
      per mark+variant; new `utils/mark-variants.ts`
      (`availableVariants`/`defaultVariant`/`MARK_VARIANT_LABELS`). Page:
      a "Вигляд марки" select appears only when a mark has more than one
      variant, defaulting to combined > icon > text; switching marks keeps
      the current variant if the new mark has it, otherwise falls back to
      that mark's default.
      17 icon-only/text-only marks the user could supply the missing part
      for (not needed, purely optional): icon needed for Benelli, BSE,
      Fendt, Forte, Forte (2), Kawasaki, Kaya, KTM, Mustang (2), Rottor,
      Tekken, Touareg, Viper; text needed for BMW, Kovi, Opel, Yamaha (3).
## Done — mobile-responsive layout pass (2026-09-28)

- [x] **Mobile-responsive layout pass.** Optimized every existing page for
      phone widths (baseline 375px), while keeping desktop/laptop layout
      pixel-identical to before. Verified page by page against the local
      dev server via Playwright, at 375px and at several intermediate
      widths to confirm genuinely gradual (not binary) scaling.
      **Sidebar:** below 500px it opens as a full-viewport fixed overlay
      (`sidebar.css`, `@media (max-width: 499px)`) instead of pushing
      content; `LayoutStateService` now defaults the sidebar to collapsed
      on construction when `window.innerWidth < MOBILE_NAV_BREAKPOINT_PX`
      (500, exported as a named constant) so phones land on a collapsed
      rail rather than an open overlay on first paint. The CSS breakpoint
      and the TS constant must both mean strictly "< 500" — a first
      reviewer pass caught a boundary mismatch (`max-width: 500px` in CSS
      vs `< 500` in TS) that made the sidebar render as a full overlay at
      exactly 500px even though the signal said "expanded"; fixed by
      changing the CSS to `max-width: 499px` and added a regression spec
      (`'starts expanded exactly at the breakpoint'`, `innerWidth = 500`).
      **Tables:** `.data-table-wrapper` switched from `overflow: hidden`
      to `overflow-x: auto` with `.data-table { min-width: 640px }`, so
      every existing table scrolls horizontally on narrow screens instead
      of crushing columns or reflowing into cards, per the user's explicit
      choice.
      **Grids:** every two/three/four-column layout (orders
      create/edit/detail wizards and info panels, dashboard metric/chart
      grids, product/order item-card field grids, 2FA recovery-code grid,
      global `.form-grid-2`/`.form-grid-3`) gets a progressive collapse
      across breakpoints (800px/560px/480px/420px depending on the
      layout's own content). **Key technical pattern, worth remembering
      for any future responsive grid work in this codebase:** a bare
      `1fr` track has an implicit min-width of `auto` (min-content), so a
      wide descendant (a table, an unbroken string) forces the whole grid
      to overflow instead of shrinking — the actual fix is
      `minmax(0, 1fr)`, not `1fr`, in every mobile-collapse rule. Self-
      diagnosed mid-pass (via `getComputedStyle` showing a track that had
      silently grown instead of collapsing) and applied everywhere; a
      first reviewer pass still caught one bare `1fr` left behind in
      `styles.css`'s global `.form-grid-2`/`.form-grid-3` collapse
      (affecting every single-column mobile form app-wide — Products,
      Expenses, Senders, dictionaries) — fixed.
      **Other fixes:** dialogs (`.dialog-overlay`/`.dialog-card`) get
      mobile padding/`max-width: 100%`; `.page-header`/`.pagination` wrap
      on narrow widths; the 2FA page (which sits outside the main
      Shell/sidebar layout) got its own separate padding/width/stacking
      fixes since it wasn't covered by the shell-wide changes.
      Reviewed twice by `reviewer`. First pass found 3 should-fix items:
      the bare-`1fr` leftover above; the 500px sidebar boundary mismatch
      above; and a `.code-cell` (2FA code-entry boxes) `flex`/`max-width`
      rule that had been added to the unscoped base selector instead of a
      mobile-only media query, which grew all 6 code boxes wider on
      desktop too, violating the "desktop unchanged" requirement — moved
      into the existing `@media (max-width: 480px)` block. Also tightened
      a small cluster of edits that had added mobile-only properties
      (`gap`, `flex-wrap`) to unscoped base rules (`.page-header`,
      `.pagination` in global `styles.css`) even though they were
      currently visually inert on desktop, purely to remove any doubt
      against the explicit "desktop stays exactly as-is" requirement.
      Second pass confirmed all fixes correct, independently re-ran the
      full regression suite rather than trusting the first pass's
      numbers, and found one final formatting nit (missing space in
      `minmax(0,1fr)`) — fixed. 1039/1039 tests passing, clean
      typecheck/lint/build (only the pre-existing, unrelated initial-
      bundle-size warning remains, ~541.9kB vs the 500kB warning
      threshold — not caused by or touched in this pass).

## Done — sticker generator merge + products/dashboard mobile tidy-up (2026-09-28)

- [x] **Sticker generator — merge preview and mockup-on-photo into one
      card.** The `/stickers` page had a preview card, then a separate
      full-page-width "mockup on photo" block below it, with the three
      main action buttons (SVG download, PNG download, copy mockup) all
      sitting far away in the top page-header. Restructured into a
      single `.info-panel` card holding both sections (preview on top,
      mockup-on-photo below, separated by a border-top divider matching
      the existing `.recovery-section` divider idiom already used in
      `two-fa.css`), moved each action button to sit next to what it
      actually acts on (SVG download next to the preview's own label,
      PNG-download/copy-mockup next to the mockup section's own label),
      and widened the mockup's photo/list grid (`minmax(0, 1fr)
      minmax(240px, 360px)`, was a hard-capped `420px` photo column) now
      that it only spans the card's own width rather than the full page.
      Reused the page's existing `@media (max-width: 800px)` single-
      column collapse as-is — already correct for the new merged
      structure. Purely template/CSS/spec-selector work, no component
      logic touched. Reviewed once — clean, no findings (confirmed the
      divider spacing math, the widened grid can't regress at any
      intermediate width since its first track is `minmax(0, 1fr)`, and
      the relocated buttons' spec selectors can't collide with the
      per-sticker-card "SVG" button text). 1039/1039 tests passing,
      clean typecheck/lint/build.
- [x] **Products filters + Dashboard metric cards — mobile tidy-up.**
      User feedback from real usage of the mobile-responsive pass above:
      Products' filter row looked scattered on phones (the stock-sort
      segmented control — За замовчуванням/Зростання/Спадання — didn't
      fit one line at 375px and wrapped with one button orphaned alone
      on its own row), and Dashboard's 4 metric cards used an awkward
      2-column middle tier between 480–800px that the user wanted
      collapsed straight to one column instead.
      **Products** (`products-list.css`, page-scoped, doesn't touch the
      global `.filters-row`/`.segmented-control` classes or any other
      page that shares them — Angular's view encapsulation scopes a
      page's own `.css` file to only that page's own template elements):
      at `max-width: 560px`, `.filters-row` switches to a stacked column
      (`align-items: stretch`) so the search field and the sort control
      each become full-width instead of floating at their own natural
      size — the type-filter segmented control keeps its compact
      `width: fit-content` unaffected, since that one already looked
      fine and wasn't part of the complaint; the sort segmented control
      (marked with a new `.sort-control` modifier class) stacks into
      full-width buttons, one per row, instead of wrapping unevenly.
      **Dashboard** (`dashboard.css`): `.metric-grid`'s separate
      480px/800px two-tier collapse merged into one `max-width: 800px`
      rule straight to `minmax(0, 1fr)` (single column) — matches the
      user's explicit "зробити в стовпчик" ask; `.chart-grid`/
      `.donut-row` and the filters above the cards were left untouched
      (not part of the complaint, user confirmed "все інше наче ок").
      Verified live via Playwright at several widths (375/430/560/700
      for Products, 375/600/800/900 for Dashboard): no horizontal
      overflow at any width, Products' filters now form a clean vertical
      rhythm on phones with the desktop layout (>560px) pixel-identical
      to before, Dashboard's cards stay single-column and fully legible
      all the way up to 800px then correctly return to 4 columns above
      it. 1039/1039 tests passing, clean typecheck/lint/build.
      **Follow-up in the same batch:** user also flagged the search
      field on the Products page sitting visually uneven against the
      sort control next to it on desktop — root cause: the shared
      `app-search-input` component (used by Orders/CRM) already has
      `:host { align-self: flex-end }` specifically so a labelless
      search box lines up with a labelled sibling like `.date-field`
      (label above control) in the same `.filters-row`; Products uses
      its own raw `.search-field` markup instead of that shared
      component and was missing the same rule. Added
      `align-self: flex-end` to `.search-field` in `products-list.css`,
      matching the existing convention exactly rather than inventing a
      new one. A second `reviewer` pass on just this follow-up then
      caught a real gap in the fix by re-deriving the same box-model
      math: the third element in the same row — the type-filter
      `.segmented-control` (Усі/Брелок/Наклейка) — is exactly as short
      as the search field and was left centering against the taller
      `.date-field` too, un-fixed; confirmed live (bottom edge at y=155
      vs. the other two at y=164, a real 9px mismatch, not just a
      theoretical one). Fixed the same way, scoped to
      `.filters-row > .segmented-control` (the `>` combinator
      deliberately excludes the nested sort-control's own
      `.segmented-control.sort-control`, which sits one level deeper
      inside `.date-field` and needs no such fix). Both new rules get a
      mobile-block counterpart resetting `align-self` back to
      `flex-start` (type filter) since `align-self` governs the
      opposite axis once `.filters-row` becomes a stacked column at
      `max-width: 560px` — without the reset the pills would have
      right-aligned themselves instead of stacking flush left like
      every other stacked group. Also dropped the `align-self: stretch`
      the first pass had added to the search field's own mobile block,
      per the same review's finding that it was fully redundant next to
      the already-present `width: 100%` there. Verified live — all
      three filter groups (type filter, search field, sort control) now
      share an exact bottom-edge pixel match on desktop (y=164 in a
      1280px-wide check, matching how Orders/CRM already look), mobile
      stacked layout re-confirmed unaffected at 375/430/560/700px (no
      overflow, type filter stays left-aligned, not pushed right).
      Reviewed three times total across this whole batch (twice on the
      original mobile-tidy-up work, once more on this alignment
      follow-up, which itself needed one fix-and-reverify round) — final
      state clean. 1039/1039 tests passing, clean typecheck/lint/build
      (ran the full `ng build`, not just lint/test, before closing this
      out, per the second review's should-fix note that a full build
      re-run is the project's actual standard, not optional for a
      low-risk change).

## Done — fix: order wizard's product search only searched the first 100 (2026-09-30)

- [x] **Bug report from real usage:** on the order-creation wizard's item
      picker (`OrderItemCard`), searching for a product often couldn't find
      it even though it existed in the catalog. Root cause: `loadProducts()`
      fetched page 1 of up to 100 products for the chosen type (the
      backend's own `pageSize` cap) exactly once, when the type was picked,
      and `onSearchTermChange` then only filtered that already-fetched
      `allProducts` array client-side — it never queried the server again.
      Any product not among the 100 most-recently-created of its type
      (the backend's default `createdAt desc` order when no search term is
      sent) was permanently invisible to search, no matter what was typed.
      Confirmed live against `vom-back`'s real `ListProductsQueryDto`/
      `ProductsService.findAll` that the backend already supports a
      case-insensitive `name` substring filter (`contains`, `mode:
      'insensitive'`) — the frontend's own `ProductsApiService.list()` even
      already accepted a `name` param, just never passed one from this
      specific picker.
      **Fix:** `onSearchTermChange` now calls the same `loadProducts()`
      helper with the typed term as the `name` filter, issuing a real
      request per (debounced, 300ms via `SearchableSelect`) keystroke — the
      same live-server-search idea already used by this wizard's own city
      `SearchableSelect`, though not byte-for-byte the same shape (city
      search short-circuits to a local clear on an empty term with no HTTP
      call at all; products still re-fetches the plain unfiltered page on
      an empty term, matching this component's own pre-existing initial-
      load behavior instead). An empty/cleared term re-fetches that same
      unfiltered page-1 default list as before.
      **Reviewed, one should-fix found and fixed:** the first version of
      this fix called `loadProducts()` independently from three places
      (initial load, type change, live search) with no cancellation, so a
      type-change fetch still in flight when the user started typing could
      land *after* the search response and silently overwrite it back to
      the unfiltered list — a real, not just theoretical, regression this
      diff would have introduced (search itself used to be purely client-
      side before this fix, so it could never previously race a fetch).
      Fixed by routing every `loadProducts()` call through one `Subject` +
      `switchMap` pipeline (constructor-wired, `takeUntilDestroyed`) so a
      newer request always cancels whichever one was still in flight —
      the same `switchMap`-cancels-a-stale-fetch idiom already established
      elsewhere in this codebase for route-param-driven loads
      (`ProductsForm`/`ProductsDetail`/`orders-edit.ts`'s own top-level
      `:id` fetch), applied here for the first time to an imperatively-
      triggered (not route-driven) sequence of calls via an explicit
      `Subject` instead of an input observable. (Note: `orders-edit.ts`'s
      separate *per-item* product hydration — a different historical bug —
      was fixed a different way, by re-resolving the target array index
      from the item's `productId` at write time instead of trusting a
      captured index; not a `switchMap` fix, and not the precedent being
      cited here — corrected after an initial draft of this note
      conflated the two.)
      Added a dedicated test asserting the stale request's
      `TestRequest.cancelled === true` when a newer one supersedes it,
      matching this codebase's own established way of proving this
      (`orders-detail.spec.ts`/`orders-list.spec.ts`'s own
      `TestRequest.cancelled === true` cancellation tests).
      Verified live via Playwright with a mocked catalog of 101 products of
      one type: a product outside the first 100 was invisible to search
      before the fix and is found correctly after it, via a real
      `GET /products?...&name=...` request. Updated the one spec test that
      had asserted the old (buggy) client-only-filter behavior, added
      tests for the empty-term re-fetch and the cancellation race. 777/777
      tests passing (this `main`-branch checkout's current full suite —
      smaller than the `feat/keychain-mockup-generator` branch's count
      since that branch's work is committed there, not on `main`), clean
      typecheck/lint/build.

## Done — configurable page size on every paginated list (2026-10-03)

- [x] **Page-size selector (10/15/20/30/50, default 10) on every list page
      that supports pagination** — Senders, Products, Expenses, Orders,
      CRM (the 5 pages using the shared `app-pagination` component).
      **No backend changes needed** — checked all 5 real `vom-back`
      `List*QueryDto`s (`senders`/`products`/`expenses`/`orders`/`crm`):
      every one already validates `pageSize` with `@Max(100)`, so the
      full requested range (up to 50) was already accepted; the frontend
      had simply never offered anything but a hardcoded `10`.
      **Shared `Pagination` component** (`shared/ui/pagination/`): added
      `PAGE_SIZE_OPTIONS`/`DEFAULT_PAGE_SIZE` exports, a `pageSizeChange`
      output, and a `<select>` (one `<option>` per size, the current one
      marked via `[selected]` on the option itself rather than a
      `[value]` binding on the `<select>` — the latter raced against the
      `@for`-rendered options not existing yet at binding time, picking
      the first option instead of the intended one; caught by the
      component's own spec, not assumed). Changed the template's outer
      guard from `@if (totalPages() > 1)` (which hid the whole bar,
      including the range text, whenever everything already fit on one
      page) to `@if (total() > 0)`, with only the prev/numbers/next block
      still gated behind `totalPages() > 1` — so the size selector (and
      the "X-Y з Total" range) now stays visible even on a single page,
      letting the user switch to a larger size at any time; confirmed via
      the parent pages that `<app-pagination>` itself is only ever
      rendered once there's at least one item (the empty-state branch
      doesn't render it at all), so `total() > 0` never needed to be
      stricter.
      **Each of the 5 list pages**: `pageSize` changed from a plain
      `const`/readonly-constant class field to a `signal(DEFAULT_PAGE_SIZE)`,
      threaded through the existing `.list(this.page(), this.pageSize(), ...)`
      calls and the existing page-clamping math
      (`Math.ceil(response.total / this.pageSize())`); a new
      `onPageSizeChange(pageSize)` mirrors the existing `onPageChange`
      pattern exactly (set the signal, reset to page 1, reload) rather
      than inventing a different shape. Orders list's existing
      `canSort` guard (hides the client-only "Старі" sort toggle once
      there's more than one page, since a client-side reversal of just
      the current page would misrepresent the rest) now reacts to
      `pageSize()` too, for free — picking a larger page size that makes
      everything fit on one page correctly brings the toggle back;
      covered by a new test, not just incidentally working.
      Verified live via Playwright (desktop and 375px mobile): selecting
      a size re-fetches page 1 with the new `pageSize` query param,
      renders the right item count, and the pagination bar wraps cleanly
      into two rows on mobile (reusing the `.pagination`
      `flex-wrap`/`@media (max-width: 560px)` rule from the earlier
      mobile-responsive pass — untouched, already correct for a third
      flex child). Added a page-size-selector test to each of the 5 page
      specs plus the shared component's own spec (options list, current
      selection, emits on change, no-op on re-selecting the same size).
      1051/1051 tests passing, clean typecheck/lint/build (only the
      pre-existing unrelated initial-bundle-size warning).
      **Follow-up from a real-browser screenshot (same day):** the native
      `<select>`'s own CSS had `background: none`, unlike every other
      select in this app (`.text-input`, which uses a solid
      `background: var(--color-bg-panel-nested)`) — Chromium renders a
      native select's dropdown *popup* using the select's own
      `background-color`, and `none`/transparent made it fall back to
      the OS-default white popup, clashing with the dark theme (visible
      only once actually opened in a real browser, not caught by the
      Playwright checks above since headless Chromium's native `<select>`
      popup isn't part of the page's own render tree a screenshot can
      capture — confirmed via `getComputedStyle` instead:
      `background-color` is now `rgb(43, 47, 51)` matching
      `--color-bg-panel-nested`). Fixed to match `.text-input`'s existing
      convention. Also moved the selector to be the first child of
      `.pagination` (left of the range text), per explicit user request.
      Re-ran the full suite (1051/1051), lint, and `tsc` after — all
      still clean, confirmed via `getComputedStyle` and DOM child order
      rather than a screenshot for the parts a screenshot can't show.
      **Final layout tweak (same day):** user then asked for the page
      switcher (prev/numbers/next) centered and the size selector on the
      right instead — reordered `.pagination`'s children to range text →
      `.pagination-pages` (when present) → size selector, relying on the
      existing `justify-content: space-between` to place the three
      naturally (confirmed via `getComputedStyle` + DOM order, and a
      screenshot of the closed bar: "1-10 з 37" left, page buttons
      centered, "Показувати по 10" right; mobile wrap unaffected).
      1051/1051 tests, clean lint/tsc/build.

## Done — shipment-status filter on Orders list (2026-10-03)

- [x] **Filter the Orders list by Nova Poshta shipment status, including an
      explicit "Без статусу" (no status) option.** CRM already has a
      shipment-status filter but only for a real dictionary id, no "no
      status" option; Orders had none at all.
      **Backend gap found and reported to the user rather than guessed
      around:** `GET /orders` (`ListOrdersQueryDto`) has no
      `shipmentStatusId` param at all today, unlike CRM's
      `ListCrmQueryDto` which has one (but only accepts a real Mongo id,
      no way to ask for `shipmentStatusId: null`). Since `main.ts`'s
      `ValidationPipe` is `whitelist: true, forbidNonWhitelisted: true`,
      sending an unrecognized query param would 400 outright — this is a
      hard blocker, not a nice-to-have, and this project only has
      read-only access to `vom-back`. Proposed exact diff to the user:
      add `shipmentStatusId?: string` to `ListOrdersQueryDto` (plain
      string, not `@IsMongoId()`, since it must also accept a sentinel)
      and in `orders.service.ts`'s `findAll()`,
      `where.shipmentStatusId = value === 'none' ? null : value`,
      mirroring how every other filter in that same `where` object is
      already built. **User chose to add this to `vom-back` themselves**
      — not yet landed as of this entry (checked: no `shipmentStatusId`
      in the real `list-orders-query.dto.ts`/`orders.service.ts` yet).
      **Frontend built ahead of the backend landing, to the exact agreed
      contract** (`NO_SHIPMENT_STATUS = 'none'` exported from
      `OrdersApiService` so the sentinel lives in one place, not
      duplicated as a magic string): `OrdersListFilters` gained
      `shipmentStatusId: string | null`; `orders-list.ts` gained a
      `shipmentStatusId` signal wired into `hasActiveFilters`,
      `resetFilters()`, and the `.list()` call, plus
      `onShipmentStatusChange()` mirroring the page's existing
      `onProductTypeChange`/`onSenderChange` shape exactly; the new
      `<select id="shipmentStatusId">` in `orders-list.html` (same
      `.date-field`/`.text-input.filter-select` markup as the existing
      type/sender filters) lists "Усі статуси" (no filter) → "Без
      статусу" (`value="none"`, the sentinel) → the real
      `dictionaries.shipmentStatuses()` entries.
      Tests added to `orders-api.service.spec.ts` (real-id filtering, the
      `none` sentinel, the combined-filters request) and
      `orders-list.spec.ts` (option list contents, selecting a real
      status, selecting "Без статусу", reset clearing it). 1057/1057
      tests passing, clean typecheck/lint/build — **but not yet verified
      against the real backend**, since the DTO/service change isn't
      live yet; all current verification is against mocked HTTP
      responses matching the agreed contract. Re-verify live (real
      `GET /orders?shipmentStatusId=none` round-trip) and mark this entry
      done once the user confirms the backend change has landed.
      **Reviewed — frontend code itself clean, but one real should-fix
      surfaced: this is an active landmine in the dev environment right
      now, not just "untested."** `vom-back/src/main.ts`'s
      `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true })`
      means the real backend 400s the *entire* `GET /orders` request the
      moment `shipmentStatusId` is sent at all (confirmed: still true as
      of the review, DTO/service unchanged) — and `orders-list.ts`'s
      generic error handler turns that into "Не вдалося завантажити
      список замовлень" with the whole list dropped, not just the one
      filter failing gracefully. So picking *any* value in this new
      dropdown against the current real `vom-back` breaks the page
      entirely until the backend half lands — don't exercise this filter
      against the real backend (only mocked specs) until the user
      confirms the DTO/service change is live.
      Also corrected one point of reasoning from the original
      implementation note: the `[value]`-on-select binding here is safe
      not because "dictionaries load async and a later CD pass
      self-heals it" (that was never actually the mechanism, and no test
      exercises that race anyway) — it's safe because the default/reset
      value and the new "Без статусу" option are both *static* siblings
      of the `<select>` (present from the same render pass, no `@for`
      involved), and any dynamic dictionary-sourced value can only ever
      enter the signal via a `change` event on an option the user just
      clicked, which by construction already exists in the DOM — there
      is no race window at all for this pattern, structurally, not via
      self-healing. Worth remembering correctly for the next select that
      copies this pattern.
      **Backend landed and verified real, not just mocked.** The user
      added the agreed contract to `vom-back` themselves: `@Matches(/^(none|[0-9a-fA-F]{24})$/)`
      on `ListOrdersQueryDto.shipmentStatusId` (stricter than this
      session's own proposal of a plain `@IsString()`, since it actually
      rejects garbage instead of silently no-op querying), and in
      `orders.service.ts`'s `findAll()`, `shipmentStatusId === 'none'` →
      `OR: [{ shipmentStatusId: null }, { shipmentStatusId: { isSet: false } }]`
      — a real improvement over this session's own simpler
      `value === 'none' ? null : value` suggestion, since MongoDB lets a
      field be explicitly `null` *or* entirely absent from the document,
      and only checking for `null` would have missed orders where the
      field was never set at all. The user also added real e2e coverage
      in `vom-back/test/orders.e2e-spec.ts` (3 new cases: filters by a
      real status id, filters by `"none"`, rejects a malformed id with
      400) — ran it directly rather than guessing it passed: all 24
      tests in that file green, including the 3 new ones, plus
      `orders.service.spec.ts`'s 73 unit tests, both against the real
      NestJS app / real `ValidationPipe` / real Prisma (not mocked).
      Re-ran the frontend's own full suite once more after confirming
      the backend side — still 1057/1057, no frontend code changed since
      the prior review, so no new frontend review pass was needed.
      **What wasn't done:** a live click-through in an actual browser
      against the real running dev server — would have required either
      the user's own real login or creating a throwaway user directly in
      the shared dev database, judged unnecessary operational risk given
      the backend's own e2e suite already exercises the exact same
      request shapes (`?shipmentStatusId=<id>`, `?shipmentStatusId=none`,
      a malformed value) end-to-end against real infrastructure, and the
      frontend's own Playwright checks already confirmed it builds those
      exact same request shapes. If a real-browser click-through is
      still wanted, it needs either real credentials or a deliberate
      throwaway-user script — not done here, flagging rather than
      silently skipping.

## Done — sticker page: split preview/mockup into two cards (2026-10-03)

- [x] **User feedback from a screenshot of the merged preview+mockup
      card.** Split the single `.info-panel.sticker-panel` card (from
      the earlier merge — see the 2026-09-28 entry above) back into two
      separate cards, `.sticker-cards` (a `display:flex;flex-direction:
      column` wrapper, the second column of the existing `.sticker-layout`
      grid) holding:
      **Card 1 — "Попередній перегляд"**: label, SVG preview, hints,
      then a `.sticker-actions` row at the very bottom with both
      "Завантажити SVG" and "Додати на фото" (previously SVG-download
      sat alone in the card's header row; now both action buttons live
      together at the bottom, per the user's explicit request).
      **Card 2 — mockup**: a `.sticker-mockup-card__header` row at the
      top (label + `.sticker-actions` with "Завантажити PNG макета"/
      "Копіювати макет"), then the photo+sticker-list area. The old
      dynamic "Макет на фото ({{count}} / {{max}})" label was first
      removed per the request, then the user clarified mid-turn to keep
      a label but simplify it to a static "Макет" (no count) — done.
      Swapped `.mockup-layout`'s internal order/column widths so the
      added-sticker cards list sits on the left (`minmax(240px, 360px)`)
      and the photo canvas on the right (`minmax(0, 1fr)`) — was
      photo-left/list-right before, per explicit request to put "усі
      картки наклейок, які розміщені на фото" on the left.
      Renamed the outer-card classes to avoid a real collision:
      `.mockup-card` was already the class for each *individual* added-
      sticker list item, so the new big container card is
      `.sticker-mockup-card`, not a second `.mockup-card`.
      Both cards stay in the same right-hand grid column as before
      (form stays the separate left column), card 2 below card 1 —
      matches the existing `.sticker-layout` grid and the existing
      `@media (max-width: 800px)` single-column collapse, neither
      touched since both still apply correctly to two stacked cards the
      same way they did to one.
      Updated `sticker-generator.spec.ts`: `.mockup-section` selectors
      renamed to `.sticker-mockup-card` (the component's own `pngButton`/
      `copyButton`/error-text helpers), and the two tests asserting the
      old dynamic count label now assert the static "Макет" text
      instead. Verified live via Playwright (1400px desktop + 375px
      mobile, with a sticker added to the mockup): no horizontal
      overflow at either width, screenshots confirm the exact requested
      layout (two distinct cards, buttons where asked, list-left/photo-
      right). 1057/1057 tests passing, clean typecheck/lint/build (only
      the pre-existing unrelated bundle-size warning).

## Done — keychains page: 2-column settings, SVG card removed (2026-10-03)

- [x] **User feedback from a screenshot of `/keychains`.** Two changes,
      desktop-only (mobile explicitly told to stay exactly as-is):
      **(1) The 4 settings cards** (Брелок, Зображення, Марка, Текст —
      `.keychain-form > .keychain-card`) **now lay out 2-per-row** on
      desktop instead of stacking in one column: `.keychain-form`
      switched from `flex-direction: column` to `display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);` — no DOM
      reordering needed, since the existing card order (Брелок,
      Зображення, Марка, Текст) already auto-places into exactly the
      requested Брелок+Зображення / Марка+Текст 2×2 grid. Widened
      `.keychain-layout`'s first grid column from `minmax(260px, 340px)`
      to `minmax(520px, 640px)` to fit two card-columns comfortably side
      by side, with the mockup now taking the remaining flexible width
      to its right. Added a `.keychain-form` override back to a single
      column inside the pre-existing `@media (max-width: 800px)` block
      (the same breakpoint `.keychain-layout` itself already collapses
      at), so mobile keeps the original one-column stack exactly as
      before — per the user's explicit "не відноситься до моб версії"
      instruction.
      **(2) The separate "SVG" card (with its own flat vector preview of
      the artwork) was removed entirely** — the user judged it redundant
      since the artwork is already visible on the PNG mock-up card next
      to it. Its "Завантажити SVG" button moved onto the mock-up card's
      own header, alongside the existing "Завантажити PNG"/"Копіювати"
      buttons (now three buttons in one `.keychain-actions` row), kept
      wired to the exact same `hasArtwork()`/`downloadSvg()` it always
      used — unlike PNG download/copy, SVG export never depended on the
      canvas having rendered successfully, so it correctly keeps its own
      `canExport()`-independent guard. The now-single-child
      `.keychain-results` grid wrapper (previously holding two cards
      side by side) was removed as dead wrapping — `.keychain-previews`
      is now the direct second child of `.keychain-layout`.
      **Dead code removed from `keychain-mockups.ts`**, not just hidden:
      `inkIsLight`/`artworkViewBox` computed signals existed only to
      drive the now-deleted SVG preview's dark-background class and
      `viewBox` attribute — grepped the whole file and confirmed zero
      other callers, so both were deleted along with their
      now-unused-everywhere imports (`isLightColor`, `formatNumber`).
      `ink()` itself was kept — still used by `downloadSvg()`'s real SVG
      export, unrelated to the removed preview. Confirmed the ink-color-
      in-export logic this was indirectly guarding isn't losing real
      coverage: `exportArtworkSvg`'s own ink handling and `isLightColor`
      itself both already have independent dedicated unit test files
      (`artwork-svg.spec.ts`, `is-light-color.spec.ts`), so removing the
      component-level preview-specific test wasn't a coverage gap, just
      removing a test for UI that no longer exists.
      **Spec rewrite**: `svgPaths()` (previously read path `d` attributes
      off the deleted preview's DOM) now reads `lastRender().paths` —
      the same artwork-paths data that always fed the real PNG-canvas
      render pipeline, so every test that used to cross-check "the
      preview shows the right paths" now equivalently checks "the
      renderer was called with the right paths," with no loss of what
      was actually being verified (dozens of call sites across photo/
      mark/text/orientation/scale tests, all kept passing unchanged by
      redefining just the one helper). Removed only the two tests that
      had no remaining equivalent because they tested the removed UI
      itself (the SVG-block-position layout test, and the ink-color/
      dark-background preview test) — not replaced, since there's
      nothing left to assert about UI that no longer exists.
      Verified live via Playwright (1400px desktop + 375px mobile, with
      a value typed into the text field so the mock-up actually renders
      artwork): no horizontal overflow at either width, screenshots
      confirm the 2×2 card grid and the three-button mock-up card on
      desktop, and the untouched single-column mobile stack. 1055/1055
      tests passing (two fewer than before — see above, not a gap),
      clean typecheck/lint/build (only the pre-existing unrelated
      bundle-size warning).
      **Reviewed — one real should-fix found and fixed, one nit taken.**
      The single-column collapse breakpoint had been left at the
      pre-existing `800px` while the left column's minimum width grew
      from `260px` to `520px` for the new 2-column form — `reviewer`
      worked out this leaves a band (roughly 800–1200px) where the
      right-hand mock-up column gets squeezed; **live-checked across
      600–1600px and confirmed it was worse than just "squeezed": the
      mock-up card shrank to 30–98px — narrower than its own action
      buttons.** Fixed by raising the shared breakpoint for both
      `.keychain-layout` and `.keychain-form` from 800px to 1200px (one
      number, not two — they now always collapse together), re-verified
      across the same 600–1600px range: no band left where the mock-up
      card is narrower than a sensible minimum; right at 1200–1210px the
      three action buttons wrap to their own stacked column instead of a
      row, which is the same graceful-degradation pattern already used
      elsewhere on this page, not a new one. Also took the reviewer's
      button-order nit: PNG download / Copy (the established pair this
      card already had) now come before the newly-added SVG download,
      instead of SVG leading.
      **`.claude/skills/keychain-mockups/SKILL.md` updated** per its own
      checklist's "update THIS skill" step, which this change had missed
      on the first pass — the stale "SVG preview" references (asset
      pipeline description, page-structure table) and the whole "Page
      layout" section (which still described the deleted `.keychain-
      results` side-by-side panel and the old 800px/1500px breakpoints)
      now describe the current 2-column form grid, the single merged
      mock-up card, and the real 1200px breakpoint.
      Re-ran the full suite after all three fixes: still 1055/1055,
      clean typecheck/lint/build.

## Custom dropdown to replace native selects (2026-10-04)

- [x] **Replace native `<select>` popups with a design-system dropdown.**
      User: the native dropdown's selected/hover row is system blue and
      does not match the app. Verified that CSS cannot override it in
      this Chrome (option:hover/:focus/:checked, !important, accent-color
      all tried — the highlighted row stays browser-blue), so a custom
      component is required. Scope: 28 `<select>` across 10 templates
      (crm-table, expenses-form, keychain-mockups, order-item-card,
      orders-create, orders-edit, orders-list, products-form,
      sticker-generator, pagination). Plan: one shared `shared/ui/select`
      component implementing ControlValueAccessor (so `formControlName`
      keeps working) plus a plain `value`/`valueChange` API for filter
      bindings; optgroup support for the keychain type list; keyboard
      support and ARIA roles matching the existing `searchable-select`.
      Done: `shared/ui/dropdown` (`app-dropdown`, ControlValueAccessor +
      `value` model, optgroup via `group`, keyboard + ARIA) with test
      helpers in `dropdown-testing.ts`. All 28 native selects converted;
      `grep '<select'` under src/app is empty. Global `.filter-select` now
      only sets width. Tests, lint and build green.

## Custom date picker to replace native date inputs (2026-10-04)

- [x] **Style calendars in the design system.** User: calendars also need
      styling. Native `<input type="date">` opens a browser popup whose
      blue selection cannot be restyled with CSS (same limit as native
      select). Scope: 6 date inputs across dashboard (2), crm-table (2),
      orders-list (2). Plan: `shared/ui/date-picker` (`app-date-picker`,
      ControlValueAccessor + `value` model, ISO `YYYY-MM-DD` string so the
      existing filter logic stays the same). Closed field shows
      `дд.мм.рррр` with the calendar icon from the design bundle; popup has
      month navigation, Monday-first week, accent selected day, "Очистити".
      Remove `DateFieldTriggerDirective` (replaced by the component).
      Test helpers in `date-picker-testing.ts`; specs switch from
      `input[type=date]` to the picker helper.
      Done: `shared/ui/date-picker` (component, utils, test helper, specs);
      6 inputs converted; `DateFieldTriggerDirective` and `.date-field__input`
      CSS removed. Tests, lint, build green.

## Keychain type split into family and subtype (2026-10-04)

- [x] **Split the keychain type dropdown into two selects.** User: the
      grouped 13-item list should be two selects, type (family) and
      subtype. `keychainFamilyId` (not a form control) drives
      `keychainTypeId`: picking a family selects its first subtype.
      `keychainTypeId` lists only that family's subtypes, labelled by
      `keychainSubtypeLabel` (text after the first `, `). Tests and lint
      green.

## Keychain designs drive the mockup layout (2026-10-04)

- [x] **Design icons pick the layout, cards and SVG structure.** User
      answers: the design is chosen by icon (gallery in the "Брелок" card,
      filtered by type: eco/eco-round/loop/metal). The design fixes
      orientation (no orientation controls); scale controls stay. Cards
      follow the design: photo card if the design has an image zone, mark
      and text cards if it has slots. A single "МАРК/ТЕКСТ" slot accepts
      mark or text with both cards shown; mark wins when both are filled.
      Two-slot designs get a "Вивести у зону" select on the mark and text
      cards. Base is the product photo; design zones are mapped onto the
      type's printArea. Zone rects are measured from the design SVGs.
      Open points (see final message): v-2/h-2 have one text slot in the
      SVG, not two; photo rotation for h-designs.
      Done: `data/keychain-designs.ts` (14 designs), `utils/layout-design.ts`
      (+ spec, clamps into the print area), gallery in the Брелок card,
      conditional cards, zone selects, orientation controls removed, dead
      layout constants and `layout-artwork` removed, SKILL.md updated.
      Verified: lint, types, 1052 tests, build; geometry checked offline by
      rendering every design over its photo (live page needs a backend
      session). Follow-up (2026-10-04): photos of `-h-` designs are turned a
      quarter turn; gallery has no captions (aria-label "Дизайн N"); only
      `-3` designs have two zones (v-2/h-2 have one). Open: hint when the
      mark silently wins over the text, keyboard navigation of the gallery,
      ICON zone approximated from the nub.

## Mark types per zone and loop icon on the metal cap (2026-10-04)

- [x] **Each mark zone gets its own mark type; loop ICON lands on the metal cap.**
      Mark card: zone checkboxes (mark in several zones at once), a "Тип марки"
      select per checked zone (all variants loaded when the mark is chosen).
      Loop designs stretch their container (cap plus strap) over leather print
      areas that now include the cap, measured from the three photos. Tests,
      lint and build green. Visual check on the real page still pending.

- [x] **Metal cap icon: black, own default size, on the cap.** ICON slot is
      `metal: true` (black ink in its own layer, `scaleFactor` 0.6); ICON rect
      moved onto the cap and the loop main zone limited to the strap in the
      design data (an earlier edit had not applied). Verified by rendering the
      loop designs over the real leather photos.

- [x] **Mark card per zone (loop: icon card plus optional main-zone card).**
      Each mark zone has its own card with mark, type and size; zone captions
      in the titles; checkboxes removed. Verified by rendering the loop with
      icon, main mark and text over the real leather photos. Open: the main
      zone is shared by the text, so a main-zone mark hides the text (mark wins).

- [x] **Centring by ink, zone-bounded sizes, loop strap aligned to the photo.**
      Graphics are centred by their ink bounds; the scale factor is relative to
      the zone (XL fills it, never beyond); the loop strap zone starts where the
      strap starts on the photo. Checked on all three leather photos with icon,
      main mark, text and tall/wide marks.

## Three fixes: products tooltip, filter persistence, waybill label (2026-10-27)

- [x] **Products-column hover tooltip on orders-list (truncated by ellipsis).**
      New `shared/directives/tooltip.directive.ts` (`appTooltip`): portals a
      panel to `document.body` on hover/focus so it isn't clipped by the
      table's horizontal-scroll wrapper, positioned from the host's bounding
      rect with viewport-edge flipping, only shown when the cell is actually
      truncated (`scrollWidth > clientWidth`), hidden on scroll/resize.
      Applied to orders-list's and crm-table's `.items-summary` cells (both
      have the same truncation).
- [x] **Persist list filters across navigation.** Sync filter/page/sort state
      to the URL query params (`Router.navigate([], { relativeTo: route,
      queryParams, replaceUrl: true })`, restored from
      `ActivatedRoute.snapshot.queryParamMap` in the constructor) so
      back/forward and a direct link restore them — standard Angular
      pattern, no new library. New `shared/utils/query-params.util.ts`
      (`queryParamString`/`queryParamNumber`) shared by all three pages.
      Applied to orders-list, crm-table, products-list — **expenses-list
      deliberately skipped**, it has no filters at all (only pagination),
      so it's out of scope for a request specifically about filters
      resetting on back-navigation.
      Also fixed `shared/ui/search-input`'s missing seed-from-URL path
      (needed an `initialValue` input) — surfaced a real Angular timing
      trap: a `signal(this.initialValue())` eager field-initializer reads
      the input's default before Angular's update pass binds the real
      template value, for *every* instantiation path, not just a test
      artifact. Fixed with `linkedSignal(this.initialValue)` (lazy
      evaluation). Worth remembering for any future "seed local editable
      state from a bound input" need in this codebase.
      Also relocated `downloadFile` (sticker-generator-local, already
      cross-imported by keychain-mockups) to `shared/utils/download-file
      .util.ts` once orders-detail needed it too — a third consumer is
      what the `angular-project-structure` skill treats as the line for
      promoting something out of a feature folder.
- [x] **Waybill label (barcode PDF) in order details.** Backend added
      `GET /orders/:id/label` (`application/pdf`, 20/min, 400 if no waybill
      or sender gone) — confirmed against the real `vom-back` commit adding
      it, already documented in this project's `API_REFERENCE.md` copy.
      `OrdersApiService.getLabel()` fetches it as a blob (typed HTTP
      boundary). orders-detail shows a "Переглянути ЕН" action (only when
      `order.npWaybillNumber` is set) that fetches the blob, previews it
      inline via `DomSanitizer.bypassSecurityTrustResourceUrl` on an object
      URL in an `<iframe>`, with a download button (reusing the shared
      `downloadFile` util) and a close button that revokes the object URL.
      429 → "Забагато спроб", other errors → generic message, matching the
      rest of this page's existing error-handling convention.
      **Test-environment gotcha worth remembering:** rendering a real
      `<iframe [src]>` bound to a blob: URL in this project's jsdom-based
      test runner can throw an unrelated-looking `SecurityError:
      localStorage is not available for opaque origins` as an unhandled,
      stack-trace-less async error — reproduced consistently when
      `URL.createObjectURL` was mocked/spied-on (both full replacement and
      `vi.spyOn` with call-through), never when left real/unmocked. Root
      cause not fully nailed down (jsdom's blob-URL registry lookup during
      iframe navigation apparently needs the *real* registration, not a
      wrapped one), but the fix is simple and now verified stable across
      repeated runs: don't mock `createObjectURL` for a test that actually
      renders the iframe — let it run for real and assert the resulting
      `src` loosely (`toMatch(/^blob:/)`) instead of a literal mocked
      string. Separately, flushing an error response (`TestRequest.flush`)
      for a `responseType: 'blob'` request needs a `Blob` body, not a plain
      string — Angular's testing harness can't auto-convert a string to a
      Blob (`Automatic conversion to Blob is not supported for response
      type.`); use `.flush(new Blob(['err']), { status, statusText })`.
      Reviewed twice across the whole batch. First pass: 2 should-fix
      (tooltip's `(focus)`/`(blur)` bindings were dead code on real
      `<td>` hosts with no `tabindex`, so keyboard users could never
      trigger them, and the portalled panel had no `id`/`aria-describedby`
      link — fixed by adding `tabindex: '0'` to the directive's own host
      metadata and wiring `aria-describedby`; `previewLabel()` didn't
      revoke a still-live object URL before creating a new one, relying
      entirely on the overlay's CSS blocking a second trigger rather than
      its own invariant — fixed, it now revokes first) + 2 nits
      (`products-list.ts`'s `load()` was missing the stale-request
      `unsubscribe()` guard that `orders-list.ts`/`crm-table.ts` both have
      — added; the label fetch's error handling didn't distinguish the
      backend's documented 502 case, unlike the delete flow on the same
      page — added a matching message). Second pass confirmed all four
      fixes correct, no regressions, 1101/1101 green. **One accepted
      trade-off surfaced by the second pass, not fixed:** giving every
      `[appTooltip]` host its own `tabindex="0"` means the `.items-summary`
      `<td>` is now a second Tab stop inside orders-list/crm-table's
      already-focusable `<tr>` row — keyboard users Tab twice per row
      instead of once. Functionally nothing breaks (Enter/Space on the
      cell still bubbles to the row's own navigation handler), and the
      row and the cell serve two different purposes (navigate vs. reveal
      truncated content), so this is being kept as-is rather than adding
      complexity to collapse it back to one stop — worth knowing if a
      future tab-order complaint traces back here.
      1101/1101 tests passing, clean lint/build.

## Nova Poshta registries (scan sheets)

- [x] Sidebar item "Реєстри": per-sender tabs, list with PDF download and
      disband; detail page with all orders of a registry (PDF, disband,
      remove parcel); creation from the orders list (statuses synced first,
      only parcels with a waybill, no status, outside registries; one sender
      and one sender address). Contract:
      `.claude/artifacts/backend/SCAN_SHEETS_FRONTEND.md`. Decisions
      (2026-12-28): parcels are added only at creation; selection survives
      pagination.
- [x] "In registry" mark: icon badge in the orders list flags column, linked
      badge on the order detail page.
