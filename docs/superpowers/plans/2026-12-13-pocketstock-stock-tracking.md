# PocketStock Stock Tracking Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn this PocketBase fork into PocketStock: multi-hub stock tracking (variants, codes, roles, sales, transfers) inside a customized, bilingual (Arabic/English) dashboard.

**Architecture:** A new Go package `pocketstock/` adds collections (Go migrations), record hooks (codes, guards) and custom transactional endpoints (`/api/stock/*`) on top of untouched PocketBase `core/` and `apis/`. The stock screens are a PocketBase **UI extension** embedded in that package (`pocketstock/uiext/files/`, served at `/_/extensions/pocketstock/…`); `ui/` only gets small generic patches (non-superuser login, extension nav, RTL CSS, branding). A new binary `cmd/pocketstock` wires it together.

**Tech Stack:** Go 1.27, PocketBase v0.40.6 (`core`, `apis`, `tests`), SQLite; dashboard: vanilla JS with the `t`/`store`/`watch` globals from `ui/public/libs/shablon`, Vite build for `ui/`; Node 22 `node --test` for pure JS helpers.

**Spec:** `docs/superpowers/specs/2026-12-13-pocketstock-stock-tracking-design.md` (read it; this plan argues from it).

## Global Constraints

- Do not modify PocketBase `core/`, `apis/`, `tools/`, `plugins/`, `migrations/`. Edits outside `pocketstock/` and `cmd/pocketstock/` are limited to the `ui/` files listed in Task 9.
- Money = integer minor units (`NumberField{OnlyInt: true}`), never floats.
- Codes: `prefix + zeroPad(n, product_digits)`; variant `productCode + zeroPad(n, variant_digits)`; no separator; defaults 4 / 2; prefix `^[A-Z0-9]{0,10}$`, uppercased.
- Roles: `admin`, `stock_keeper`, `seller` on auth collection `staff`. Admin is a staff role, **not** a superuser. Superusers may do everything admins may.
- Every stock-changing action runs in one DB transaction and writes `stock_movements`; invariant `stock.quantity == SUM(stock_movements.change)` per (hub, variant); quantity never < 0.
- Error responses from `/api/stock/*` and hooks: `data.code` = one of the codes in `pocketstock/names.go`; UI translates by code.
- Default `max_discount_percent` 20; receipt image required, max 5 MB, `image/jpeg|png|webp|heic`.
- App name shown to users: **PocketStock**. UI text exists in `ar` and `en`; Arabic sets `dir="rtl"`.
- Stock pages usable at 360 px width.
- Commit after each task with the message given in its last step.

## Review Focus

1. **Same variant twice in one request** (two lines of V1 × 6 with 10 in stock) — must be merged to 12 and refused as `insufficient_stock`, not pass line by line. Pinned in Task 5 (`TestMergeLines_Duplicates`) and Task 7 (`TestSale_DuplicateLinesMerged`).
2. **Percent discount exactly at the cap with rounding** (subtotal 999, 20 % with cap 20) — must be accepted; an *amount* discount of 200 on 999 must be refused. Pinned in Task 7 (`TestDiscount_CapEdges`).
3. **Deactivated staff holding a still-valid token** — every `/api/stock/*` endpoint must refuse, not just login. Pinned in Task 2 (`TestActor_InactiveRefused`).
4. **Transfer to the same hub, or to/from an inactive hub** — refused with `same_hub` / `inactive_hub`, no stock change. Pinned in Task 6 (`TestTransfer_SameHubAndInactiveHub`).
5. **Selling or moving an inactive variant** — refused with `inactive_variant`. Pinned in Task 6 (`TestStockIn_InactiveVariant`) and Task 7 (`TestSale_InactiveVariant`).

---

## File Structure

```
cmd/pocketstock/main.go                 binary: examples/base/main.go + pocketstock.Register
pocketstock/
  pocketstock.go                        Bind(app core.App); Register(app *pocketbase.PocketBase)
  names.go                              collection names, roles, kinds, error codes, rule fragments
  actor.go                              Actor resolved from a request
  errors.go                             stockErr(...) *router.ApiError
  codes.go                              FormatProductCode/FormatVariantCode + code hooks + settings guard
  guards.go                             hub + staff hooks (one main hub, hub in use, hub required, last admin)
  ledger.go                             Line, mergeLines, loadActiveVariants, changeStock
  routes.go                             bindRoutes: registers all /api/stock/* routes
  route_stockin.go route_transfers.go route_adjustments.go route_sales.go route_reports.go
  admincmd.go                           `pocketstock admin create` cobra command
  psmigrations/1765584000_init.go       all collections + seeds (settings, main hub, app name)
  fixture_test.go                       test fixture + HTTP helper
  *_test.go
  uiext/embed.go                        //go:embed all:files → var FS fs.FS
  uiext/files/main.js                   extension entry (routes, nav, language)
  uiext/files/lib/{i18n,money,api,nav,lines}.js
  uiext/files/i18n/{en,ar}.js
  uiext/files/pages/*.js                one file per page
  uiext/files/style.css
  uiext/tests/*.test.mjs                node --test for lib/*.js (outside files/ so not embedded)
ui/ (patched, Task 9) + ui/dist (rebuilt)
```

---

# Part 1 — Server

### Task 1: Collections migration, package skeleton, test fixture

**Files:**
- Create: `pocketstock/names.go`, `pocketstock/pocketstock.go`, `pocketstock/psmigrations/1765584000_init.go`, `pocketstock/fixture_test.go`, `pocketstock/migration_test.go`

**Interfaces:**
- Produces:
  - `names.go` constants: `ColSettings="stock_settings"`, `ColHubs="hubs"`, `ColStaff="staff"`, `ColProducts="products"`, `ColVariants="variants"`, `ColStock="stock"`, `ColMovements="stock_movements"`, `ColStockIns="stock_ins"`, `ColStockInItems="stock_in_items"`, `ColTransfers="transfers"`, `ColTransferItems="transfer_items"`, `ColSales="sales"`, `ColSaleItems="sale_items"`, `ColAdjustments="adjustments"`; roles `RoleAdmin="admin"`, `RoleStockKeeper="stock_keeper"`, `RoleSeller="seller"`; kinds `KindStockIn="stock_in"`, `KindTransferOut="transfer_out"`, `KindTransferIn="transfer_in"`, `KindSale="sale"`, `KindSaleCancel="sale_cancel"`, `KindAdjustment="adjustment"`; error codes, each value the snake_case of its name: `ErrInsufficientStock`, `ErrInvalidLines`, `ErrForbiddenRole`, `ErrWrongHub`, `ErrSameHub`, `ErrInactiveHub`, `ErrInactiveVariant`, `ErrDiscountTooHigh`, `ErrReceiptRequired`, `ErrSaleAlreadyCancelled`, `ErrLastAdmin`, `ErrMainHubExists`, `ErrMainHubLocked`, `ErrHubInUse`, `ErrDigitsLocked`, `ErrInvalidPrefix`, `ErrHubRequired`, `ErrInactiveStaff`, `ErrInvalidInput`; and `var ErrorCodes = []string{…all of them…}`.
  - Rule fragments: `ruleStaff = "@request.auth.collectionName = 'staff' && @request.auth.active = true"`, `ruleAdmin = ruleStaff + " && @request.auth.roles ?= 'admin'"`.
  - `func Bind(app core.App)` (later tasks add their binds here) and `func Register(app *pocketbase.PocketBase)` = `Bind(app)` + CLI (Task 8).
  - Test fixture `newFixture(t testing.TB) *fixture` with fields `App *tests.TestApp; Settings, MainHub, HubB, Admin, KeeperMain, KeeperB, SellerB, SellerMain, Product, V1, V2 *core.Record` and helpers `do(t, method, url string, as *core.Record, body any) (int, map[string]any)`, `doMultipart(t, url string, as *core.Record, payload any, files map[string][]byte) (int, map[string]any)`, `stockOf(t, hub, variant *core.Record) int`, `ledgerSum(t, hub, variant *core.Record) int`. `as == nil` → no auth. The HTTP helper replicates `tests.ApiScenario.test` (`apis.NewRouter` → trigger `OnServe` → `BuildMux` → `ServeHTTP`) with `as.NewAuthToken()` in the `Authorization` header. `doMultipart` sends `payload` as the `@jsonPayload` field.

Fields per spec §7. Rules (builder cannot derive these):

| Collection | list/view | create | update | delete |
|---|---|---|---|---|
| stock_settings | ruleStaff | nil | ruleAdmin + ` && @request.body.next_product_number:isset = false` | nil |
| hubs | ruleStaff | ruleAdmin | ruleAdmin | ruleAdmin |
| staff (auth) | ruleAdmin ` \|\| id = @request.auth.id` | ruleAdmin | ruleAdmin ` \|\| (id = @request.auth.id && @request.body.roles:isset = false && @request.body.hub:isset = false && @request.body.active:isset = false)` | ruleAdmin |
| products, variants | ruleStaff | `(`ruleAdmin` \|\| (`ruleStaff` && @request.auth.roles ?= 'stock_keeper')) && @request.body.code:isset = false` | same; products also `&& @request.body.next_variant_number:isset = false` | ruleAdmin |
| stock, stock_movements | ruleAdmin ` \|\| (`ruleStaff` && hub = @request.auth.hub)` | nil | nil | nil |
| sales; sale_items via `sale.hub` | ruleAdmin ` \|\| (`ruleStaff` && @request.auth.roles ?= 'seller' && hub = @request.auth.hub)` | nil | nil | nil |
| transfers; transfer_items via `transfer.` | ruleAdmin ` \|\| (`ruleStaff` && @request.auth.roles ?= 'stock_keeper' && (from_hub = @request.auth.hub \|\| to_hub = @request.auth.hub))` | nil | nil | nil |
| stock_ins, stock_in_items | ruleAdmin ` \|\| (`ruleStaff` && @request.auth.roles ?= 'stock_keeper')` | nil | nil | nil |
| adjustments | ruleAdmin | nil | nil | nil |

`staff` auth options: password auth, identity fields `["username", "email"]`; `authRule = "active = true"`. Hidden fields: `stock_settings.next_product_number`, `products.next_variant_number`. Unique indexes: `hubs.name`, `products.code`, `variants.code`, `stock(hub, variant)`. `sales.receipt`: file field, max 1 file, 5 MB, mime types from Global Constraints, required. Seeds: one `stock_settings` record (`product_digits=4, variant_digits=2, next_product_number=1, max_discount_percent=20, currency=""`), hub `{"name":"Main hub","type":"main","active":true}`, and `app.Settings().Meta.AppName = "PocketStock"`. Down migration deletes the collections.

- [ ] **Step 1: Write the failing tests** — `pocketstock/migration_test.go`

```go
func TestMigration_SeedsAndCollections(t *testing.T) {
    app, _ := tests.NewTestApp(); defer app.Cleanup()
    for _, name := range []string{ColSettings, ColHubs, ColStaff, ColProducts, ColVariants, ColStock, ColMovements,
        ColStockIns, ColStockInItems, ColTransfers, ColTransferItems, ColSales, ColSaleItems, ColAdjustments} {
        if _, err := app.FindCollectionByNameOrId(name); err != nil { t.Fatalf("missing %s", name) }
    }
    s, _ := app.FindFirstRecordByFilter(ColSettings, "")
    assertEq(t, s.GetInt("product_digits"), 4); assertEq(t, s.GetInt("variant_digits"), 2)
    assertEq(t, s.GetInt("max_discount_percent"), 20); assertEq(t, s.GetInt("next_product_number"), 1)
    mains, _ := app.FindRecordsByFilter(ColHubs, "type = 'main'", "", 0, 0)
    assertEq(t, len(mains), 1)
    assertEq(t, app.Settings().Meta.AppName, "PocketStock")
}
func TestFixture_Builds(t *testing.T) { f := newFixture(t); assertEq(t, f.stockOf(t, f.MainHub, f.V1), 10) }
```

`assertEq` is a tiny generic helper in `fixture_test.go`. Fixture contents: settings prefix `TSH`; hub `B` (secondary); staff `admin` (roles `[admin]`, no hub), `keeper_main` (stock_keeper @Main), `keeper_b` (stock_keeper @B), `seller_b` (seller @B), `seller_main` (seller @Main), all password `12345678`, active; product "Classic T-shirt" with variants V1 `Red / M` price 1000 and V2 `Blue / L` price 2500; stock seeded as `stock_in` movements: Main V1=10, V2=5; B V1=2. Until Task 5 exists, seed `stock` rows + matching movements directly; switch to `changeStock` in Task 5.

- [ ] **Step 2: Run** `go test ./pocketstock/ -run 'TestMigration|TestFixture' -v` — Expected: FAIL (package/collections missing).
- [ ] **Step 3: Implement** the migration via `core.AppMigrations.Register(up, down)` in `psmigrations/1765584000_init.go` (blank-imported by `pocketstock.go`), constants in `names.go`, `Bind` stub, fixture.
- [ ] **Step 4: Run** the same command plus `go vet ./pocketstock/...` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(pocketstock): collections, seeds and test fixture`

---

### Task 2: Actor, error helper, API-rule tests

**Files:**
- Create: `pocketstock/actor.go`, `pocketstock/errors.go`, `pocketstock/actor_test.go`, `pocketstock/rules_test.go`

**Interfaces:**
- Consumes: Task 1 names and fixture.
- Produces:
  - `type Actor struct { Record *core.Record; IsSuperuser bool }` with `func (a *Actor) Has(role string) bool` (superuser → true for every role), `func (a *Actor) IsAdmin() bool`, `func (a *Actor) HubId() string` ("" for superuser/hubless admin), `func (a *Actor) StaffId() string`, `func (a *Actor) SuperuserId() string`.
  - `func actorFromRequest(e *core.RequestEvent) (*Actor, error)` — 401 if no auth; superuser → `IsSuperuser`; a `staff` record is re-read from the DB and must have `active = true`, else 403 `inactive_staff`; any other collection → 403 `forbidden_role`.
  - `func stockErr(status int, code string, params map[string]any) *router.ApiError` — `router.NewApiError(status, code, nil)`, then overwrite `.Data = map[string]any{"code": code, "params": params}` (PocketBase sanitizes raw error data, so `Data` is set after construction).

- [ ] **Step 1: Write the failing tests**

```go
// actor_test.go — through a test-only route bound in the test: GET /test/actor → actorFromRequest → JSON {"admin": bool, "hub": string}
func TestActor_AdminSellerSuperuser(t *testing.T)   // admin → {admin:true, hub:""}; seller_b → {admin:false, hub:HubB.Id}; superuser → admin:true
func TestActor_InactiveRefused(t *testing.T)        // mint seller_b token, then save seller_b.active=false → 403, data.code == "inactive_staff"
func TestActor_UsersCollectionRefused(t *testing.T) // token of a `users` record → 403 forbidden_role
// rules_test.go — standard records API
func TestRules_SellerSeesOnlyOwnHubStock(t *testing.T)  // GET /api/collections/stock/records as seller_b → totalItems 1, item.hub == HubB.Id
func TestRules_StaffCannotEscalate(t *testing.T)        // PATCH own staff {"roles":["admin"]} as seller_b → not 200, roles unchanged; {"language":"ar"} → 200
func TestRules_SettingsCounterNotWritable(t *testing.T) // PATCH settings {"next_product_number":99} as admin → not 200; {"max_discount_percent":30} → 200
func TestRules_StockNotWritable(t *testing.T)           // POST /api/collections/stock/records as admin → 403
func TestRules_InactiveStaffCannotLogin(t *testing.T)   // auth-with-password for an inactive staff → 400
```

- [ ] **Step 2: Run** `go test ./pocketstock/ -run 'TestActor|TestRules' -v` — Expected: FAIL.
- [ ] **Step 3: Implement** `actor.go`, `errors.go`; correct Task 1 rules if a rule test exposes a mistake.
- [ ] **Step 4: Run** the same — Expected: PASS.
- [ ] **Step 5: Commit** `feat(pocketstock): request actor, error shape, rule tests`

---

### Task 3: Codes and settings guard

**Files:**
- Create: `pocketstock/codes.go`, `pocketstock/codes_test.go`; Modify: `pocketstock/pocketstock.go` (call `bindCodeHooks(app)`)

**Interfaces:**
- Produces: `func FormatProductCode(prefix string, n, digits int) string`, `func FormatVariantCode(productCode string, n, digits int) string`, `func bindCodeHooks(app core.App)`.

Hook approach: `app.OnRecordCreate(ColProducts)` → `e.App.RunInTransaction(func(tx core.App) error { read settings; n := next_product_number; set code (overwriting any client value); settings.next_product_number = n+1; tx.Save(settings); e.App = tx; return e.Next() })`. Variants do the same with the parent product's `next_variant_number`. `OnRecordUpdate` for products/variants: `code` differing from `Original().GetString("code")` → 400 `invalid_input`. `OnRecordUpdate(ColSettings)`: uppercase `code_prefix`, refuse if not `^[A-Z0-9]{0,10}$` (`invalid_prefix`); refuse digit changes if any product exists (`digits_locked`); `product_digits` ∈ [1,8], `variant_digits` ∈ [1,4], `max_discount_percent` ∈ [0,100] (else `invalid_input`).

- [ ] **Step 1: Write the failing tests**

```go
func TestFormatCodes(t *testing.T) {
    assertEq(t, FormatProductCode("TSH", 1, 4), "TSH0001")
    assertEq(t, FormatProductCode("", 1, 4), "0001")
    assertEq(t, FormatProductCode("TSH", 10000, 4), "TSH10000")
    assertEq(t, FormatVariantCode("TSH0001", 1, 2), "TSH000101")
    assertEq(t, FormatVariantCode("TSH0001", 100, 2), "TSH0001100")
}
func TestCodes_AssignedOnCreate(t *testing.T)         // fixture product "TSH0001", V1 "TSH000101", V2 "TSH000102"; POST product {"code":"HACK"} as keeper_main → refused by rule; without code → "TSH0002"
func TestCodes_PrefixChangeKeepsCounter(t *testing.T) // PATCH prefix "ab" → stored "AB"; next product "AB0002"; fixture product still "TSH0001"
func TestCodes_EmptyPrefix(t *testing.T)              // prefix "" → next product "0002"
func TestCodes_ImmutableOnUpdate(t *testing.T)        // app.Save of a product with a changed code → error invalid_input; stored code unchanged
func TestCodes_ConcurrentCreatesUnique(t *testing.T)  // 20 goroutines app.Save a new product each → 20 distinct codes TSH0002..TSH0021
func TestSettings_DigitsLockedAndPrefixValidated(t *testing.T) // product_digits 5 → 400 digits_locked; prefix "T-1" → 400 invalid_prefix
```

- [ ] **Step 2: Run** `go test ./pocketstock/ -run 'TestFormatCodes|TestCodes|TestSettings' -v` — Expected: FAIL.
- [ ] **Step 3: Implement** `codes.go` as above.
- [ ] **Step 4: Run** the same — Expected: PASS.
- [ ] **Step 5: Commit** `feat(pocketstock): product/variant codes and settings guard`

---

### Task 4: Hub and staff guards

**Files:**
- Create: `pocketstock/guards.go`, `pocketstock/guards_test.go`; Modify: `pocketstock/pocketstock.go` (call `bindGuards(app)`)

**Interfaces:**
- Produces: `func bindGuards(app core.App)`.

Rules: creating/updating a hub to `type=main` while another main exists → `main_hub_exists`; changing the main hub's type or deactivating it → `main_hub_locked`; deleting a hub that has any `stock_movements` or staff → `hub_in_use`. Staff create/update: non-admin without `hub` → `hub_required`; empty `roles` → `invalid_input`; an update/delete leaving zero active admins → `last_admin` (count `staff` where `active = true && roles ~ 'admin' && id != current`). All 400.

- [ ] **Step 1: Write the failing tests**

```go
func TestHubs_OnlyOneMain(t *testing.T)             // POST hub {"name":"X","type":"main"} as admin → 400 main_hub_exists
func TestHubs_MainLocked(t *testing.T)              // PATCH MainHub {"type":"secondary"} → 400 main_hub_locked; {"active":false} → 400 main_hub_locked
func TestHubs_InUseNotDeletable(t *testing.T)       // DELETE HubB → 400 hub_in_use; DELETE a fresh empty hub → 204
func TestStaff_HubRequiredUnlessAdmin(t *testing.T) // create seller without hub → 400 hub_required; admin without hub → 200
func TestStaff_LastAdmin(t *testing.T)              // PATCH admin {"active":false} → 400 last_admin; after creating a 2nd admin → 200
```

- [ ] **Step 2: Run** `go test ./pocketstock/ -run 'TestHubs|TestStaff' -v` — Expected: FAIL.
- [ ] **Step 3: Implement** `guards.go` with `OnRecordCreate/Update/Delete` hooks returning `stockErr(400, …)`.
- [ ] **Step 4: Run** the same — Expected: PASS.
- [ ] **Step 5: Commit** `feat(pocketstock): hub and staff guards`

---

### Task 5: Ledger core

**Files:**
- Create: `pocketstock/ledger.go`, `pocketstock/ledger_test.go`; Modify: `pocketstock/fixture_test.go` (seed via `changeStock`)

**Interfaces:**
- Produces:
  - `type Line struct { Variant string `json:"variant"`; Quantity int `json:"quantity"` }`
  - `func mergeLines(lines []Line) ([]Line, error)` — non-empty, each `Quantity > 0` and `Variant != ""`, duplicates summed, first-appearance order kept; failure → `stockErr(400, ErrInvalidLines, nil)`.
  - `type Movement struct { Kind, RefField, RefId string; Actor *Actor }` (`RefField` ∈ `ref_sale|ref_transfer|ref_stock_in|ref_adjustment`).
  - `func loadActiveVariants(tx core.App, ids []string) (map[string]*core.Record, error)` — missing or `active=false` → `stockErr(400, ErrInactiveVariant, {"variant": id})`.
  - `func changeStock(tx core.App, hubId, variantId string, delta int, mv Movement) error` — finds or creates the `stock` row; `quantity+delta < 0` → `stockErr(400, ErrInsufficientStock, {"variant": <code>, "available": q, "requested": -delta})`; saves the row and appends one `stock_movements` record (`by_staff` / `by_superuser` from `mv.Actor`). Call it only inside a transaction.

- [ ] **Step 1: Write the failing tests**

```go
func TestMergeLines_Duplicates(t *testing.T)          // [{V1,6},{V2,1},{V1,6}] → [{V1,12},{V2,1}]
func TestMergeLines_Invalid(t *testing.T)             // nil, [{V1,0}], [{"",1}], [{V1,-2}] → invalid_lines
func TestChangeStock_RefusesNegative(t *testing.T)    // Main V2=5, delta −6 → insufficient_stock with available 5; stock still 5, ledger unchanged
func TestChangeStock_CreatesRowAndLedger(t *testing.T) // HubB V2 +3 → stockOf == 3, ledgerSum == 3
```

- [ ] **Step 2: Run** `go test ./pocketstock/ -run 'TestMergeLines|TestChangeStock' -v` — Expected: FAIL.
- [ ] **Step 3: Implement** `ledger.go`; switch fixture seeding to `changeStock` with kind `stock_in`.
- [ ] **Step 4: Run** `go test ./pocketstock/ -v` — Expected: PASS (everything so far).
- [ ] **Step 5: Commit** `feat(pocketstock): stock ledger core`

---

### Task 6: Stock in, transfers, adjustments endpoints

**Files:**
- Create: `pocketstock/routes.go`, `pocketstock/route_stockin.go`, `pocketstock/route_transfers.go`, `pocketstock/route_adjustments.go`, `pocketstock/movements_test.go`; Modify: `pocketstock/pocketstock.go` (`bindRoutes(app)` via `app.OnServe().BindFunc`)

**Interfaces:**
- Consumes: `actorFromRequest`, `stockErr`, `mergeLines`, `loadActiveVariants`, `changeStock`.
- Produces routes (JSON; each handler body runs in `e.App.RunInTransaction`; 200 with the created header record):
  - `POST /api/stock/in` `{"lines":[Line],"note":string}` — admin, or stock_keeper whose hub is the main hub; hub is always the main hub. Writes `stock_ins` + `stock_in_items`, movements `stock_in` (+q).
  - `POST /api/stock/transfers` `{"from_hub","to_hub","lines","note"}` — admin any; stock_keeper only when `from_hub == actor.HubId()` (else 403 `wrong_hub`). `from == to` → 400 `same_hub`; either hub missing/inactive → 400 `inactive_hub`. Movements `transfer_out` (−q at from), `transfer_in` (+q at to).
  - `POST /api/stock/adjustments` `{"hub","variant","change":int≠0,"reason":non-empty}` — admin only. Movement `adjustment`. Bad input → 400 `invalid_input`.
  - Wrong role → 403 `forbidden_role`.

- [ ] **Step 1: Write the failing tests**

```go
func TestStockIn_KeeperMain(t *testing.T)             // keeper_main V1×4 → 200; Main V1 == 14 == ledgerSum
func TestStockIn_KeeperBForbidden(t *testing.T)       // keeper_b → 403 forbidden_role; seller_main → 403 forbidden_role
func TestStockIn_InactiveVariant(t *testing.T)        // V2.active=false; stock in V2 → 400 inactive_variant; no stock_ins record
func TestTransfer_KeeperFromOwnHub(t *testing.T)      // keeper_b B→Main V1×2 → 200; B V1 == 0, Main V1 == 12
func TestTransfer_KeeperOtherHub(t *testing.T)        // keeper_b Main→B → 403 wrong_hub
func TestTransfer_AllOrNothing(t *testing.T)          // admin Main→B [V1×3, V2×6] → 400 insufficient_stock (V2); Main V1 still 10, B V1 still 2, no transfers record
func TestTransfer_SameHubAndInactiveHub(t *testing.T) // Main→Main → 400 same_hub; to a deactivated hub → 400 inactive_hub
func TestAdjustment_AdminOnly(t *testing.T)           // admin Main V1 −3 "damaged" → V1 == 7; keeper_main → 403; empty reason → 400 invalid_input; −11 → insufficient_stock
```

- [ ] **Step 2: Run** `go test ./pocketstock/ -run 'TestStockIn|TestTransfer|TestAdjustment' -v` — Expected: FAIL (404).
- [ ] **Step 3: Implement** the three routes; `routes.go` defines `bindRoutes(app core.App)` with group `/api/stock` bound to `apis.RequireAuth()`.
- [ ] **Step 4: Run** the same — Expected: PASS.
- [ ] **Step 5: Commit** `feat(pocketstock): stock in, transfer and adjustment endpoints`

---

### Task 7: Sales and cancellation

**Files:**
- Create: `pocketstock/route_sales.go`, `pocketstock/sales_test.go`

**Interfaces:**
- Produces:
  - `func computeTotals(lines []Line, prices map[string]int, discountType string, discountValue int, maxPercent int) (subtotal, discountAmount, total int, err error)` — `percent`: value integer 0–100, refused if `> maxPercent`, amount = `(subtotal*value + 50) / 100` (round half up); `amount`: refused if `value*100 > subtotal*maxPercent` or `value > subtotal`; `none`: value must be 0. Errors `discount_too_high` / `invalid_input`.
  - `POST /api/stock/sales` — multipart: `@jsonPayload` = `{"hub"?, "client_name", "client_phone", "lines", "discount_type", "discount_value"}` read with `e.BindBody`; file `receipt` via `e.FindUploadedFiles("receipt")` (missing → 400 `receipt_required`). Seller: hub = `actor.HubId()`; a different `hub` in the body → 403 `wrong_hub`. Admin/superuser: `hub` required (400 `invalid_input`). `client_name` non-empty; `client_phone` matches `^\+?[0-9 ]{6,20}$`. Writes `sales` (`status` `completed`, `seller` = staff id, empty for superuser) and `sale_items` with snapshot `unit_price`/`line_total`; movements `sale` (−q). Receipt mime/size validation comes from the file field on save.
  - `POST /api/stock/sales/{id}/cancel` `{"reason": non-empty}` — admin only; already cancelled → 400 `sale_already_cancelled`; restores stock with `sale_cancel` (+q) movements; sets `status`, `cancel_reason`, `cancelled_by`, `cancelled_at`.

- [ ] **Step 1: Write the failing tests**

```go
func TestDiscount_CapEdges(t *testing.T) {
    _, d, tot, err := computeTotals(oneLine(999), prices, "percent", 20, 20); assertNil(t, err); assertEq(t, d, 200); assertEq(t, tot, 799)
    _, _, _, err = computeTotals(oneLine(999), prices, "amount", 200, 20);  assertCode(t, err, "discount_too_high")
    _, _, _, err = computeTotals(oneLine(1000), prices, "percent", 21, 20); assertCode(t, err, "discount_too_high")
    _, d, _, _ = computeTotals(oneLine(1000), prices, "amount", 200, 20);   assertEq(t, d, 200)
}
func TestSale_SellerOwnHub(t *testing.T)              // seller_b V1×2, "Sara", "+212 600000000", jpg receipt → 200; B V1 == 0; total 2000; sale_items unit_price 1000
func TestSale_SellerOtherHubForbidden(t *testing.T)   // seller_b with hub=Main → 403 wrong_hub; keeper_main → 403 forbidden_role
func TestSale_DuplicateLinesMerged(t *testing.T)      // seller_main [V1×6, V1×6] → 400 insufficient_stock, available 10, requested 12
func TestSale_InactiveVariant(t *testing.T)           // V1 inactive → 400 inactive_variant
func TestSale_ReceiptRequiredAndValidated(t *testing.T) // no file → receipt_required; 6 MB file → 400; text/plain → 400; stock unchanged each time
func TestSale_PriceSnapshot(t *testing.T)             // sell V1, then V1.price = 5000 → sale_items.unit_price still 1000
func TestSale_AdminMustPickHub(t *testing.T)          // admin without hub → 400 invalid_input; with hub = B → 200
func TestSaleCancel_RestoresStock(t *testing.T)       // admin cancels → B V1 back to 2, status cancelled, ledgerSum == stockOf; cancel again → sale_already_cancelled; seller cancel → 403
```

- [ ] **Step 2: Run** `go test ./pocketstock/ -run 'TestDiscount|TestSale' -v` — Expected: FAIL.
- [ ] **Step 3: Implement** `route_sales.go`.
- [ ] **Step 4: Run** `go test ./pocketstock/ -v` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(pocketstock): sales with discount cap and cancellation`

---

### Task 8: Reports, admin CLI, binary

**Files:**
- Create: `pocketstock/route_reports.go`, `pocketstock/reports_test.go`, `pocketstock/admincmd.go`, `cmd/pocketstock/main.go`

**Interfaces:**
- Produces:
  - `GET /api/stock/reports/sales?from=YYYY-MM-DD&to=YYYY-MM-DD&hub=<id>` — admin only; only `status='completed'`; `to` inclusive; days in UTC. Response `{"totals":{"count","gross","discounts","net"},"byHub":[{"hub","hubName","count","gross","discounts","net"}],"byDay":[{"day",…same}],"bySeller":[{"seller","sellerName",…same}]}` with `gross`=Σsubtotal, `discounts`=Σdiscount_amount, `net`=Σtotal.
  - `func newAdminCmd(app core.App) *cobra.Command` → `admin create <username> <password> <name>`: creates an active `staff` with roles `[admin]`. Added to `app.RootCmd` in `Register`.
  - `cmd/pocketstock/main.go` = `examples/base/main.go` with `pocketstock.Register(app)` before `app.Start()` and the `update` plugin block removed.

- [ ] **Step 1: Write the failing tests**

```go
func TestReports_Totals(t *testing.T)        // sales at B: 2000 and 2500 with 10 % → plus 1 cancelled at Main → totals {count 2, gross 4500, discounts 250, net 4250}; byHub only B
func TestReports_AdminOnly(t *testing.T)     // seller_b → 403
func TestAdminCmd_CreatesAdmin(t *testing.T) // cmd.SetArgs(["create","boss","12345678","Boss"]).Execute() on fixture app → staff boss with roles [admin] can auth-with-password
```

- [ ] **Step 2: Run** `go test ./pocketstock/ -run 'TestReports|TestAdminCmd' -v` — Expected: FAIL.
- [ ] **Step 3: Implement** with `tx.DB().Select(...)` aggregate queries over `sales`.
- [ ] **Step 4: Run** `go test ./pocketstock/... -v && go build -o /dev/null ./cmd/pocketstock` — Expected: PASS and build succeeds.
- [ ] **Step 5: Smoke:** `go run ./cmd/pocketstock serve --dir "$(mktemp -d)"` in the background → `curl -s -o /dev/null -w '%{http_code}' localhost:8090/api/health` prints `200`; stop that server.
- [ ] **Step 6: Commit** `feat(pocketstock): sales reports, admin CLI, pocketstock binary`

---

# Part 2 — Dashboard

There is no JS test runner in `ui/`. Pure helpers get `node --test`; pages get a browser check (playwright-cli skill, or manual) against `go run ./cmd/pocketstock serve --dev --dir <scratch>` seeded with the Task 1 fixture data (create it via the admin CLI and the API).

### Task 9: Generic `ui/` patches (non-superuser login, extension nav, guards, branding, RTL)

**Files:**
- Modify: `ui/src/store.js`, `ui/src/pb.js`, `ui/src/router.js`, `ui/src/auth/pageSuperuserLogin.js`, `ui/src/base/appHeader.js`, `ui/index.html`, `ui/src/css/{layout,base,form,table,dropdown,modal,toast}.css`; rebuild `ui/dist/`

**Interfaces (generic; no PocketStock names inside `ui/`):**
- `app.store.isSuperuser` getter: `app.store.superuser?.collectionName == "_superusers"` (`app.store.superuser` keeps holding the current auth record of any collection).
- `app.store.loginCollections = ["_superusers"]` — the login form tries each in order with `authWithPassword(identity, password)`; extensions may set `["staff", "_superusers"]`. Identity label "Username or email".
- `app.store.extraNav = []` — the header renders each `{ href, icon, label: () => string, visible: () => bool }`; technical nav (collections, logs, settings) and superuser dropdown entries render only when `isSuperuser`. Display name = `record.name || record.username || record.email`.
- `pb.js`: `loadCollections`, `loadSettings`, `loadOAuth2Providers` run only for superusers.
- `router.js`: new `app.routes.authOnly(path, handler)` (any authenticated record); `superuserOnly` redirects non-superusers to `app.routes.homePath` (default `"#/collections"`).
- Branding: `<title>PocketStock</title>`; the document title fallback name is "PocketStock".
- RTL: in the listed CSS files replace physical `left/right` properties with logical ones (`inset-inline-start`, `margin-inline-end`, `padding-inline-start`, `text-align: start`, …) so `html[dir=rtl]` mirrors header, sidebar, forms, tables, dropdowns, modals, toasts.

- [ ] **Step 1: Implement** the patches above.
- [ ] **Step 2: Build** `cd ui && npm ci && npm run build` — Expected: success; `ui/dist` updated.
- [ ] **Step 3: Browser check** (superuser, before the extension exists): login, collections, logs, settings behave as before; with `document.documentElement.dir = "rtl"` the header and sidebar mirror without overlap.
- [ ] **Step 4: Run** `go test ./apis/ -run Extension -v` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(ui): non-superuser login, extension nav, RTL-safe css, PocketStock title` (include `ui/dist`).

---

### Task 10: Extension skeleton, i18n, money, language switch

**Files:**
- Create: `pocketstock/uiext/embed.go`, `pocketstock/uiext/files/main.js`, `files/lib/{i18n,money,api,nav,lines}.js`, `files/i18n/{en,ar}.js`, `files/style.css`, `files/pages/home.js`, `pocketstock/uiext/tests/{i18n,money,lines}.test.mjs`, `pocketstock/uiext_test.go`; Modify: `pocketstock/pocketstock.go` (in `OnServe`, append `core.UIExtension{Name: "pocketstock", FS: uiext.FS}` to `se.UIExtensions`)

**Interfaces:**
- `lib/i18n.js`: `export const ERROR_CODES = [...]` (same list as Go `ErrorCodes`); `export function tr(key, params = {})` (falls back to `en`, then the key; `{name}` interpolation); `export function setLang(lang)` (sets `app.store.psLang`, `<html lang dir>`, `localStorage["psLang"]`, and for staff PATCHes `staff.language`); `export function errorText(err)` → `tr("err." + err.data.code, err.data.params)` or a generic message.
- `lib/money.js`: `export function formatMoney(minor, currency)` → `"12.50 MAD"`; `export function parseMoney(text)` → int minor units or `null`; `export function computeTotals(lines, prices, discountType, discountValue, maxPercent)` → `{subtotal, discount, total, error}`, same rules as Task 7.
- `lib/lines.js`: `export function mergeLines(lines)`, same rules as Task 5.
- `lib/api.js`: `export function post(path, body)`, `export function postMultipart(path, payload, files)` over `app.pb.send` (payload as `@jsonPayload`).
- `lib/nav.js`: `export const can = { manageAdmin, editProducts, stockIn, transfer, sell, cancelSale, adjust, reports }` getters from `app.store.superuser` (superuser → all true; `stockIn` only for admin or a stock_keeper whose hub is main — expand `hub` after login).
- `main.js`: loads modules with `await import(app.pb.buildURL("/_/extensions/pocketstock/lib/…"))`; sets `app.store.loginCollections = ["staff", "_superusers"]` and `app.routes.fallbackPath = app.routes.homePath = "#/stock"`; registers routes with `app.routes.authOnly`; pushes `extraNav` entries gated by `can`; loads `style.css`; language from `staff.language`, else `localStorage`, else `en`; adds a header toggle `عربي` / `English`.

- [ ] **Step 1: Write the failing tests**

```js
test("money", () => { assert.equal(formatMoney(1250, "MAD"), "12.50 MAD"); assert.equal(parseMoney("12.5"), 1250); assert.equal(parseMoney("abc"), null); });
test("totals mirror server", () => {
  assert.deepEqual(computeTotals([{variant:"a",quantity:1}], {a:999}, "percent", 20, 20), {subtotal:999, discount:200, total:799, error:null});
  assert.equal(computeTotals([{variant:"a",quantity:1}], {a:999}, "amount", 200, 20).error, "discount_too_high");
});
test("lines merge", () => assert.deepEqual(mergeLines([{variant:"a",quantity:6},{variant:"a",quantity:6}]), [{variant:"a",quantity:12}]));
test("dictionaries have identical keys", () => assert.deepEqual(Object.keys(en).sort(), Object.keys(ar).sort()));
test("every error code is translated", () => { for (const c of ERROR_CODES) assert.ok(en["err." + c] && ar["err." + c], c); });
```

Go: `TestUIExt_ErrorCodesInSync` (regex-extract `ERROR_CODES` from `files/lib/i18n.js`, compare with `ErrorCodes`), `TestUIExt_Served` (GET `/_/extensions.js` contains `pocketstock`; GET `/_/extensions/pocketstock/lib/money.js` → 200).

- [ ] **Step 2: Run** `node --test pocketstock/uiext/tests/ && go test ./pocketstock/ -run TestUIExt -v` — Expected: FAIL.
- [ ] **Step 3: Implement** the files above; the home page placeholder shows "Welcome, {name}".
- [ ] **Step 4: Run** the same — Expected: PASS.
- [ ] **Step 5: Browser check:** `seller_b` logs in on the shared login page and lands on `#/stock`; the header shows only stock nav; `#/collections` redirects to `#/stock`; switching to Arabic sets `dir=rtl`, shows Arabic labels, and survives reload; a superuser still sees technical nav plus stock nav.
- [ ] **Step 6: Commit** `feat(pocketstock): dashboard extension skeleton with ar/en`

---

### Tasks 11–15: Pages

Each page task: **Files** `pocketstock/uiext/files/pages/<page>.js` plus keys in both dictionaries; uses `lib/api.js`, `lib/i18n.js`, `lib/money.js`, `lib/nav.js`; follows existing page markup (`t.div({className: "page"}, …)`, `page-header`, `.table`) as in `ui/src/settings/crons/pageCronsSettings.js`. Steps for each: **(1)** implement; **(2)** run `node --test pocketstock/uiext/tests/ && go test ./pocketstock/ -run TestUIExt` — PASS; **(3)** browser checks below in **both languages at 360×740**; **(4)** commit with the message given.

**Task 11 — Products** (`#/stock/products`, `pages/products.js`) — commit `feat(pocketstock): products page`
- List: code, name, variant count, price range; search `code ~ q || name ~ q`; show-inactive toggle.
- Create/edit (admin, stock keeper): name, description, image; "Has sizes/colors" switch; variant rows (name, size, color, price). Create with `app.pb.createBatch()` (product + variants together); a product without variants gets one variant with empty name; codes shown read-only after save.
- Checks: create "Jeans" with 2 variants → `TSH0002`, `TSH000201`, `TSH000202`; a seller sees the list read-only.

**Task 12 — Stock, Stock in, Transfers, Adjustments** (`pages/stock.js`, `stockin.js`, `transfers.js`, `adjustments.js`, shared `lib/linePicker.js`) — commit `feat(pocketstock): stock, stock-in, transfer and adjustment pages`
- Stock: admin sees variant × hub grid with hub filter; staff see own hub; search by code/name.
- `lib/linePicker.js`: `export function linePicker({ hubId, onChange })` — search variant by code/name, add quantity rows, shows available stock at `hubId`.
- Stock in (only when `can.stockIn`); Transfers: form (from-hub locked to own hub for stock keepers) + history; Adjustments (admin): hub, variant, ±change, reason + history.
- Errors via `errorText` (e.g. "Not enough stock for TSH000102: 5 available").
- Checks: keeper_b transfers 1 × V1 to Main → both hubs update; an over-quantity transfer shows the translated error and nothing changes.

**Task 13 — New sale + Sales history** (`pages/sale.js`, `sales.js`) — commit `feat(pocketstock): sale and sales history pages`
- New sale (single column, phone-first): `linePicker` + live `computeTotals`; client name; phone `type=tel`; receipt `<input type=file accept="image/*" capture="environment">` with preview; discount type/value with the cap shown; Save disabled until lines, client and receipt are valid; on success reset the form and toast.
- Sales list: date, hub, seller, client, total, status; detail with items, receipt (`app.pb.files.getURL`), discount; admin "Cancel sale" with required reason.
- Checks at 360 px: seller_b sells V1 with a photo and 10 % discount → total correct, stock drops; 25 % shows the translated cap error; admin cancel restores stock.

**Task 14 — Hubs, Staff, Settings** (`pages/hubs.js`, `staff.js`, `settings.js`; admin only) — commit `feat(pocketstock): hubs, staff and settings pages`
- Hubs: list/create/edit/deactivate; main hub badge; type not editable.
- Staff: list/create/edit (name, username, password on create / reset, hub, role checkboxes, language, active); `last_admin` / `hub_required` shown translated.
- Settings: prefix with live preview ("Next code: TSH0003"), digit widths (disabled with explanation once products exist), max discount %, currency.
- Checks: a new seller at B can log in and sell at B only; deactivating the only admin shows the translated error.

**Task 15 — Home + Reports, final pass** (`pages/home.js`, `reports.js`) — commit `feat(pocketstock): home and reports pages`
- Home: admin → today's net sales per hub (reports endpoint with `from = to = today`) + quick links; staff → own-hub stock summary + quick actions per `can`.
- Reports: date range + hub filter; totals tiles; tables by hub, day, seller with formatted money.
- Final checks: full flow in Arabic at 360 px — admin creates a hub, a seller and a product; keeper_main stocks in and transfers to the hub; the seller sells with a receipt; admin sees it in reports and cancels it. Then `go test ./pocketstock/... ./apis/...` and `node --test pocketstock/uiext/tests/` pass, and `cd ui && npm run build` leaves no git diff.
