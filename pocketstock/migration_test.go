package pocketstock

import (
	"testing"

	"github.com/pocketbase/pocketbase/tests"
)

func TestMigration_SeedsAndCollections(t *testing.T) {
	app, err := tests.NewTestApp()
	if err != nil {
		t.Fatal(err)
	}
	defer app.Cleanup()

	for _, name := range []string{ColSettings, ColHubs, ColStaff, ColProducts, ColVariants, ColStock, ColMovements,
		ColStockIns, ColStockInItems, ColTransfers, ColTransferItems, ColSales, ColSaleItems, ColAdjustments} {
		if _, err := app.FindCollectionByNameOrId(name); err != nil {
			t.Fatalf("missing %s", name)
		}
	}
	s, err := app.FindFirstRecordByFilter(ColSettings, "")
	if err != nil {
		t.Fatal(err)
	}
	assertEq(t, s.GetInt("product_digits"), 4)
	assertEq(t, s.GetInt("variant_digits"), 2)
	assertEq(t, s.GetInt("max_discount_percent"), 20)
	assertEq(t, s.GetInt("next_product_number"), 1)
	mains, err := app.FindRecordsByFilter(ColHubs, "type = 'main'", "", 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	assertEq(t, len(mains), 1)
	assertEq(t, app.Settings().Meta.AppName, "PocketStock")
}

func TestFixture_Builds(t *testing.T) {
	f := newFixture(t)
	assertEq(t, f.stockOf(t, f.MainHub, f.V1), 10)
	assertEq(t, f.ledgerSum(t, f.MainHub, f.V1), 10)
	assertEq(t, f.stockOf(t, f.HubB, f.V1), 2)
}

func TestFixture_HTTPAuthAndRules(t *testing.T) {
	f := newFixture(t)

	// unauthenticated: staff cannot list hubs
	code, body := f.do(t, "GET", "/api/collections/hubs/records", nil, nil)
	assertEq(t, code, 200) // list rule evaluates to an empty result for guests
	assertEq(t, len(body["items"].([]any)), 0)

	// staff can list hubs
	_, body = f.do(t, "GET", "/api/collections/hubs/records", f.SellerB, nil)
	assertEq(t, len(body["items"].([]any)), 2)

	// seller B only sees own hub stock
	_, body = f.do(t, "GET", "/api/collections/stock/records", f.SellerB, nil)
	assertEq(t, len(body["items"].([]any)), 1)

	// admin sees all stock rows (Main V1, V2 + B V1)
	_, body = f.do(t, "GET", "/api/collections/stock/records", f.Admin, nil)
	assertEq(t, len(body["items"].([]any)), 3)

	// seller cannot create hubs
	code, _ = f.do(t, "POST", "/api/collections/hubs/records", f.SellerB, map[string]any{"name": "X", "type": "secondary", "active": true})
	assertEq(t, code, 400) // PocketBase answers a failed create rule with 400
	// admin can
	code, _ = f.do(t, "POST", "/api/collections/hubs/records", f.Admin, map[string]any{"name": "X", "type": "secondary", "active": true})
	assertEq(t, code, 200)
}

func TestRoleRules_ByRole(t *testing.T) {
	f := newFixture(t)
	// staff list: admin sees everyone, a seller only self
	_, body := f.do(t, "GET", "/api/collections/staff/records", f.Admin, nil)
	assertEq(t, len(body["items"].([]any)), 5)
	_, body = f.do(t, "GET", "/api/collections/staff/records", f.SellerB, nil)
	assertEq(t, len(body["items"].([]any)), 1)
	// sales visible only to sellers/admin: keeper sees none, and sellers of other hubs none
	_, body = f.do(t, "GET", "/api/collections/sales/records", f.KeeperMain, nil)
	assertEq(t, len(body["items"].([]any)), 0)
	// stock_ins list rule: keeper allowed, seller not (both empty here, but must not error)
	code, _ := f.do(t, "GET", "/api/collections/stock_ins/records", f.SellerMain, nil)
	assertEq(t, code, 200)
}
