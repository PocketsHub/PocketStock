# PocketStock — multi-hub stock tracking (design)

Date: 2026-12-13
Status: draft, awaiting approval

## 1. Intent

Turn this PocketBase fork into **PocketStock**, a stock tracker for one business that
runs a **main hub** and several **secondary hubs**. Products (with size/color variants)
enter at the main hub, rotate between hubs, and are sold by hub staff — a hub can only
sell what it actually holds. An admin manages hubs, staff, and settings. Everyone works
inside the existing PocketBase dashboard (`/_/`), customized, in Arabic or English.

## 2. Goals

- Track stock **per variant, per hub**, always matching a full movement history.
- Product/variant **codes**: account-wide optional prefix + incremental number, no separator.
- **Roles**: admin, stock keeper, seller — staff assigned to one hub.
- **Sales** with prices and a capped discount, and an optional client name, phone and receipt photo.
- **Instant transfers** between any two hubs.
- The built-in dashboard, customized (option **B**, chosen by the user), used by staff
  and admins, in **Arabic (RTL) and English**, usable on phones.

## 3. Non-goals (not in this version)

- Multiple businesses / accounts (one installation = one business).
- Per-hub prices, per-item discounts, multi-currency.
- Two-step (send → receive) transfers.
- Suppliers, purchase orders, cost price / profit.
- A customer database (client name/phone live on the sale only).
- Offline mode, low-stock alerts. (Barcode scanning and label printing were added later, in the UI only.)
- Translating PocketBase's technical pages (collections, logs, settings, SQL) — they stay English.

## 4. Anti-goals (failure even if it "works")

- Stock at any hub going below zero.
- A staff member reading or changing anything outside their hub/role.
- A code changing after it is given, or two items sharing a code.
- A half-saved sale or transfer (some items moved, others not).
- History that can be edited or deleted to hide a change.

## 5. Approaches considered

| | Approach | Trade-off |
|---|---|---|
| A | New custom app for everyone on top of untouched PocketBase | Cleanest upgrades; a second app to build |
| **B** | **Customize the built-in dashboard (`ui/`) and open it to staff** | One app; merge conflicts in `ui/` on PocketBase updates |
| C | Custom staff app + unmodified dashboard for admins | Least work; admin side English-only and raw tables |

**Chosen: B** (user's decision). Mitigation for upgrade pain: stock UI lives in its own
folder (`ui/src/stock/`), and edits to existing PocketBase files are kept to a small,
listed set (§9.1).

## 6. Who does what

| Action | Admin | Stock keeper | Seller |
|---|---|---|---|
| Hubs, staff, settings | ✅ | – | – |
| Create/edit products, variants, prices | ✅ | ✅ | – |
| Stock in (new stock) | ✅ | ✅ only if assigned to the main hub | – |
| Transfer | ✅ any hub → any hub | ✅ out of own hub only | – |
| Sale | ✅ at any hub | – | ✅ at own hub only |
| Cancel a sale | ✅ | – | – |
| Adjustment (lost/damaged/count fix) | ✅ | – | – |
| See stock | all hubs | own hub | own hub |
| See sales | all | – | own hub |
| Reports | ✅ | – | – |

- **Admin is a staff role** (user's decision), not a PocketBase superuser. Admins see
  only PocketStock pages — never the technical pages (collections, logs, settings, SQL,
  backups). An admin's `hub` is optional; when selling they pick the hub.
- **Superusers** are the technical owner(s) of the server. They can do everything an admin
  can (rules bypass) plus the technical pages. They are not expected to run daily work.
- Other staff have **one hub** and one or both of: stock keeper, seller.
- Inactive staff cannot log in. The last active admin cannot be deactivated or demoted.

## 7. Data model (PocketBase collections, created by Go migrations)

All money stored as **integer minor units** (e.g. cents) to avoid float errors *(my call)*;
the UI shows it with 2 decimals and the currency label from settings.

**`stock_settings`** — single record, seeded by migration.
- `code_prefix` text, optional, `^[A-Z0-9]{0,10}$` (uppercased on save).
- `product_digits` number, default 4. `variant_digits` number, default 2.
  Both **locked once the first product exists** *(my call: changing widths later could
  make codes ambiguous, since there is no separator)*.
- `next_product_number` number, internal, starts at 1. Not writable from the UI.
- `max_discount_percent` number 0–100, default 20.
- `currency` text, e.g. "MAD" (label only).

**`hubs`** — `name` (required, unique), `type` select `main|secondary`, `active` bool.
- Exactly one `main` hub; migration seeds one named "Main hub". Changing/removing the
  main hub's type is refused. Hubs with stock or history can be deactivated, not deleted.

**`staff`** — auth collection (the default `users` collection is removed or left unused).
- `name`, `username` (login identity), optional `email`, `hub` (relation; required unless
  `admin` is in roles), `roles` multi-select `admin|stock_keeper|seller` (≥ 1),
  `language` select `ar|en`, `active` bool.
- Only admins (and superusers) can create/update staff; staff cannot change their own
  `roles`, `hub` or `active`. The first admin is created by a superuser in the technical
  panel, or by a `pocketstock admin create` CLI command *(my call)*.
- Login by **username + password**, passwords set by the admin *(my call: hub staff may
  not have email)*. Auth rule: `active = true`.

**`products`** — `code` (unique, server-assigned, read-only), `name` (required),
`description`, `image` (optional), `active`, `next_variant_number` (internal).

**`variants`** — `product` (relation, required), `code` (unique, server-assigned),
`name` (e.g. "Red / M"; empty for a default variant), `size`, `color` (optional text),
`price` (integer ≥ 0), `active`.
- Every product has ≥ 1 variant. A product "without sizes/colors" gets one default
  variant; the UI hides it and shows the product as a single item.

**`stock`** — `hub`, `variant`, `quantity` (integer ≥ 0). Unique index `(hub, variant)`.
Written **only** by server code (§8); API create/update/delete rules = superuser only.

**`stock_movements`** — the ledger; append-only.
- `hub`, `variant`, `change` (signed integer), `kind` select
  `stock_in|transfer_out|transfer_in|sale|sale_cancel|adjustment`,
  `ref_sale` / `ref_transfer` / `ref_stock_in` / `ref_adjustment` (relations, one set),
  `by_staff` / `by_superuser` (who), `created`.
- **Invariant:** for every `(hub, variant)`, `stock.quantity = SUM(change)`.

**`stock_ins`** + **`stock_in_items`** — header (`hub` = main hub, `note`, who, created)
and lines (`variant`, `quantity` > 0).

**`transfers`** + **`transfer_items`** — header (`from_hub`, `to_hub` ≠ `from_hub`,
`note`, who, created) and lines (`variant`, `quantity` > 0).

**`sales`** + **`sale_items`**
- Header: `hub`, `seller` (who), `client_name` (optional), `client_phone` (optional,
  digits/`+`/spaces when given), `receipt` (image, optional, max 5 MB), `subtotal`,
  `discount_type` `none|amount|percent`, `discount_value`, `discount_amount`, `total`,
  `status` `completed|cancelled`, `cancel_reason`, `cancelled_by`, `cancelled_at`.
- Lines: `variant`, `quantity` > 0, `unit_price` (**copied from the variant at sale
  time**), `line_total`.

**`adjustments`** — `hub`, `variant`, `change` (signed, ≠ 0), `reason` (required), who.

## 8. Server behavior (Go, in this repo)

### 8.1 Writes go through custom endpoints, each in one DB transaction

Clients never create stock-affecting records directly (their API create/update/delete
rules are superuser-only). "Admin" below means a staff member with the `admin` role;
superusers are allowed everywhere admins are. Instead:

| Endpoint | Who | Does |
|---|---|---|
| `POST /api/stock/in` | admin, stock keeper @ main hub | add quantities at main hub |
| `POST /api/stock/transfers` | admin, stock keeper (from own hub) | move quantities |
| `POST /api/stock/sales` (multipart, with receipt) | admin, seller (own hub) | sell |
| `POST /api/stock/sales/{id}/cancel` | admin | restore stock, mark cancelled |
| `POST /api/stock/adjustments` | admin | +/- with reason |

Each one, inside a single transaction: validates the caller's role and hub, validates
input, checks every line has enough stock (merging duplicate variants in one request),
writes the header + lines, updates `stock` rows, appends `stock_movements`. **Any failure
rolls back everything** and returns a clear, translatable error code (e.g.
`insufficient_stock` with the variant code and available quantity).

SQLite serializes writes, so checks-then-updates inside one transaction cannot race.

### 8.2 Sale math

- `subtotal = Σ unit_price × quantity` using the variant's **current** price.
- Discount `amount`: `discount_amount = value`; `percent`: `round(subtotal × value / 100)`.
- Refused if `discount_amount > subtotal × max_discount_percent / 100` or > subtotal.
  Admins are also bound by the cap *(my call)*.
- `total = subtotal − discount_amount`.

### 8.3 Codes

- On product create (record hook, same transaction): read settings, take
  `next_product_number`, increment it, set `code = prefix + zeroPad(n, product_digits)`.
  Example: `TSH0001`; no prefix → `0001`. Past the width the number just grows (`TSH10000`).
- On variant create: `code = product.code + zeroPad(product.next_variant_number, variant_digits)`,
  increment. Example: `TSH000101`.
- `code` is never writable by clients and never changes. Changing the prefix affects only
  new products; the counter never resets. Unique indexes on both `code` fields.

### 8.4 Read rules (PocketBase API rules)

Rules test the role with `@request.auth.roles ?= 'admin'` (etc.).

- `hubs`, `products`, `variants`: any logged-in staff can list/view; create/update per §6.
- `stock_settings`: any staff can view; only admins update (internal counter fields are
  ignored/refused on update).
- `staff`: admins list/view/create/update all; other staff view only themselves.
- `stock`, `stock_movements`: admins all; other staff `hub = @request.auth.hub` only.
- `sales`, `sale_items`: admins all; sellers their own hub's; stock keepers none.
- `transfers`: admins all; stock keepers ones touching their hub.
- `stock_ins`, `adjustments`: admins all; stock keepers see stock-ins.
- Superusers bypass rules (PocketBase default).

### 8.5 Reports (admin)

Endpoint(s) returning, for a date range and optional hub: sales count, gross, discounts,
net — per hub, per day, per seller; and current stock per hub/variant.

### 8.6 Code layout *(builder's call within these lines)*

- New Go package (e.g. `pocketstock/`) holding migrations, hooks, routes, reports.
- New binary entry point based on `examples/base/main.go` that registers it.
- PocketBase `core/`, `apis/` etc. are **not** modified.

## 9. The dashboard (option B)

### 9.1 Changes to existing `ui/` files (keep this list short)

- `pb.js` / `store.js`: generalize `app.store.superuser` to "current user" + `isSuperuser`;
  auth store key no longer superuser-specific.
- `router.js`: add guards `staffOrSuperuser(roles…)`; superuser-only routes stay guarded,
  staff hitting them go to their home page. Fallback path depends on who is logged in.
- `auth/pageSuperuserLogin.js`: one login form — username/email + password; tries
  `staff` then `_superusers` *(my call)*.
- `base/appHeader.js` / `pageSidebar.js`: stock menu for everyone (filtered by role);
  technical menu (collections, logs, settings) only for superusers — never for staff,
  admins included; language switch; branding.
- `index.html`, `css/`: branding; `dir="rtl"` support (convert left/right CSS to logical
  properties where the shared layout needs it).

**Branding** (user's decision): the app is named **PocketStock** everywhere the user sees
a name (page title, header, login, emails). No logo or colors supplied yet: use a text
wordmark "PocketStock" and keep the current color scheme *(my call)*; a logo can drop in later.
- `main.js`: import the stock module.

**Where the stock pages live (planning-time refinement):** PocketBase v0.40 ships a UI
extension mechanism (`core.ServeEvent.UIExtensions`, served as `/_/extensions.js`; marked
experimental). The stock pages are a **UI extension embedded in the Go package**
(`pocketstock/uiext/`), not files under `ui/src/`. `ui/` only gets the small generic
patches above (non-superuser login, menu hooks, RTL CSS), which keeps upstream merges small.

### 9.2 New stock pages (UI extension)

| Page | For | Content |
|---|---|---|
| Home | all | admin: today's sales per hub; staff: their hub's stock + quick actions |
| Products | admin, stock keeper (others read-only) | search by code/name; create/edit with variants & prices |
| Stock | all (own hub for staff) | variant × hub quantities, search by code |
| Stock in | admin, stock keeper @ main | pick variants + quantities |
| Transfers | admin, stock keeper | new transfer form + history |
| New sale | admin, seller | **phone-first**: search by code/name, quantities, client name & phone, receipt photo (`capture` camera input), discount, live total |
| Sales | admin, seller | history, view receipt; admin cancels with reason |
| Adjustments | admin | form + history |
| Hubs, Staff, Settings | admin | CRUD; settings = prefix, digit widths, max discount, currency |
| Reports | admin | §8.5 tables |

All stock pages are responsive (usable at 360 px wide).

### 9.3 Language

- All PocketStock text (login, header, menus, stock pages, server error codes) in
  **Arabic and English** via a small dictionary module; `dir="rtl"` for Arabic.
- Staff language saved on their `staff.language`; superusers' choice saved per device.
  Default: English *(my call)*.
- Dates/numbers: Western digits in both languages *(my call)*.

### 9.4 Build

`ui/dist` is embedded into the binary; rebuild it (`npm run build` in `ui/`) as part of
every UI change.

## 10. Testing

- Go API tests (`tests.ApiScenario`) for every endpoint: role/hub checks, insufficient
  stock rollback, discount cap, code generation (prefix, no prefix, width growth,
  concurrent creates), sale cancel restoring stock, and the ledger invariant.
- API-rule tests: a seller at hub B cannot read hub A's stock or sales.
- Manual/browser check of the dashboard in both languages and on a phone-size viewport.

## 11. Constraints

- Go 1.27, PocketBase v0.40.x; UI is vanilla JS + Vite (no framework).
- Single SQLite database, single installation.
- Keep upstream PocketBase mergeable: no edits outside `ui/` and the new package/entry point.

## 12. Left to the builder

Package/folder names, exact endpoint payload shapes, dictionary format, page layouts
within §9.2, report query details, migration file split.

## 13. Decisions log

- Approach B (customize built-in dashboard) — user.
- Admin is a separate staff role, not a superuser — user.
- App name "PocketStock" — user.
- Sub-products = variants (size/color); one account-wide prefix, no separator; prices in
  app with seller discount; instant transfers; Arabic + English — user.
