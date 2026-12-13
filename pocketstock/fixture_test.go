package pocketstock

import (
	"bytes"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tests"
	"github.com/pocketbase/pocketbase/tools/router"
)

func assertEq[T comparable](t testing.TB, got, want T) {
	t.Helper()
	if got != want {
		t.Fatalf("got %v, want %v", got, want)
	}
}

type fixture struct {
	App                                             *tests.TestApp
	Settings, MainHub, HubB                         *core.Record
	Admin, KeeperMain, KeeperB, SellerB, SellerMain *core.Record
	Product, V1, V2                                 *core.Record
}

func mustSave(t testing.TB, app core.App, r *core.Record) *core.Record {
	t.Helper()
	if err := app.Save(r); err != nil {
		t.Fatalf("save %s: %v", r.Collection().Name, err)
	}
	return r
}

func newFixture(t testing.TB) *fixture {
	t.Helper()
	app, err := tests.NewTestApp()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(app.Cleanup)
	Bind(app)

	f := &fixture{App: app}

	f.Settings, err = app.FindFirstRecordByFilter(ColSettings, "")
	if err != nil {
		t.Fatal(err)
	}
	f.Settings.Set("code_prefix", "TSH")
	mustSave(t, app, f.Settings)

	f.MainHub, err = app.FindFirstRecordByFilter(ColHubs, "type = 'main'")
	if err != nil {
		t.Fatal(err)
	}
	hubs, _ := app.FindCollectionByNameOrId(ColHubs)
	f.HubB = core.NewRecord(hubs)
	f.HubB.Set("name", "B")
	f.HubB.Set("type", "secondary")
	f.HubB.Set("active", true)
	mustSave(t, app, f.HubB)

	staffCol, _ := app.FindCollectionByNameOrId(ColStaff)
	mkStaff := func(username string, roles []string, hub *core.Record) *core.Record {
		r := core.NewRecord(staffCol)
		r.Set("username", username)
		r.Set("name", username)
		r.Set("roles", roles)
		r.Set("active", true)
		r.Set("language", "en")
		r.SetPassword("12345678")
		if hub != nil {
			r.Set("hub", hub.Id)
		}
		return mustSave(t, app, r)
	}
	f.Admin = mkStaff("admin", []string{RoleAdmin}, nil)
	f.KeeperMain = mkStaff("keeper_main", []string{RoleStockKeeper}, f.MainHub)
	f.KeeperB = mkStaff("keeper_b", []string{RoleStockKeeper}, f.HubB)
	f.SellerB = mkStaff("seller_b", []string{RoleSeller}, f.HubB)
	f.SellerMain = mkStaff("seller_main", []string{RoleSeller}, f.MainHub)

	productsCol, _ := app.FindCollectionByNameOrId(ColProducts)
	f.Product = core.NewRecord(productsCol)
	f.Product.Set("code", "TSH0001")
	f.Product.Set("name", "Classic T-shirt")
	f.Product.Set("active", true)
	mustSave(t, app, f.Product)

	variantsCol, _ := app.FindCollectionByNameOrId(ColVariants)
	mkVariant := func(code, name string, price int) *core.Record {
		r := core.NewRecord(variantsCol)
		r.Set("product", f.Product.Id)
		r.Set("code", code)
		r.Set("name", name)
		r.Set("price", price)
		r.Set("active", true)
		return mustSave(t, app, r)
	}
	f.V1 = mkVariant("TSH000101", "Red / M", 1000)
	f.V2 = mkVariant("TSH000102", "Blue / L", 2500)
	// reload so Original() reflects the codes assigned by the create hooks
	reload := func(r *core.Record) *core.Record {
		fresh, err := app.FindRecordById(r.Collection().Name, r.Id)
		if err != nil {
			t.Fatal(err)
		}
		return fresh
	}
	f.Product, f.V1, f.V2 = reload(f.Product), reload(f.V1), reload(f.V2)

	// Seed stock through the ledger.
	f.seedStock(t, f.MainHub, f.V1, 10)
	f.seedStock(t, f.MainHub, f.V2, 5)
	f.seedStock(t, f.HubB, f.V1, 2)
	return f
}

func (f *fixture) seedStock(t testing.TB, hub, variant *core.Record, qty int) {
	t.Helper()
	err := f.App.RunInTransaction(func(tx core.App) error {
		return changeStock(tx, hub.Id, variant.Id, qty, Movement{Kind: KindStockIn})
	})
	if err != nil {
		t.Fatal(err)
	}
}

func (f *fixture) stockOf(t testing.TB, hub, variant *core.Record) int {
	t.Helper()
	r, err := f.App.FindFirstRecordByFilter(ColStock, "hub = {:h} && variant = {:v}", map[string]any{"h": hub.Id, "v": variant.Id})
	if err != nil {
		return 0
	}
	return r.GetInt("quantity")
}

func (f *fixture) ledgerSum(t testing.TB, hub, variant *core.Record) int {
	t.Helper()
	var res struct {
		Sum int `db:"sum"`
	}
	err := f.App.DB().NewQuery("SELECT COALESCE(SUM(`change`), 0) AS sum FROM " + ColMovements + " WHERE hub = {:h} AND variant = {:v}").
		Bind(map[string]any{"h": hub.Id, "v": variant.Id}).One(&res)
	if err != nil {
		t.Fatal(err)
	}
	return res.Sum
}

func (f *fixture) serve(t testing.TB, req *http.Request, as *core.Record) (int, map[string]any) {
	t.Helper()
	if as != nil {
		token, err := as.NewAuthToken()
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Authorization", token)
	}

	r, err := apis.NewRouter(f.App)
	if err != nil {
		t.Fatal(err)
	}
	var serveCode int
	var serveBody map[string]any
	se := &core.ServeEvent{App: f.App, Router: r}
	if err := f.App.OnServe().Trigger(se, func(e *core.ServeEvent) error {
		mux, err := e.Router.BuildMux()
		if err != nil {
			return err
		}
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		res := rec.Result()
		defer res.Body.Close()
		t.Logf("%s %s -> %d", req.Method, req.URL.Path, res.StatusCode)
		out := map[string]any{}
		_ = json.NewDecoder(res.Body).Decode(&out)
		serveCode, serveBody = res.StatusCode, out
		return nil
	}); err != nil {
		t.Fatal(err)
	}
	return serveCode, serveBody
}

func (f *fixture) do(t testing.TB, method, url string, as *core.Record, body any) (int, map[string]any) {
	t.Helper()
	var buf bytes.Buffer
	if body != nil {
		if err := json.NewEncoder(&buf).Encode(body); err != nil {
			t.Fatal(err)
		}
	}
	req := httptest.NewRequest(method, url, &buf)
	req.Header.Set("Content-Type", "application/json")
	return f.serve(t, req, as)
}

func (f *fixture) doMultipart(t testing.TB, url string, as *core.Record, payload any, files map[string][]byte) (int, map[string]any) {
	t.Helper()
	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)
	pj, err := json.Marshal(payload)
	if err != nil {
		t.Fatal(err)
	}
	if err := mw.WriteField(router.JSONPayloadKey, string(pj)); err != nil {
		t.Fatal(err)
	}
	for name, content := range files {
		w, err := mw.CreateFormFile(name, name+".png")
		if err != nil {
			t.Fatal(err)
		}
		w.Write(content)
	}
	mw.Close()
	req := httptest.NewRequest(http.MethodPost, url, &buf)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	return f.serve(t, req, as)
}
