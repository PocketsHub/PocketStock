package pocketstock

import (
	"strings"
	"testing"

	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tests"
	"github.com/pocketbase/pocketbase/tools/filesystem"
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
	assertEq(t, app.Settings().Batch.Enabled, true)

	// no public sign-up on the unused default users collection
	users, err := app.FindCollectionByNameOrId("users")
	if err != nil {
		t.Fatal(err)
	}
	if users.CreateRule != nil {
		t.Fatalf("users.CreateRule = %q, want nil", *users.CreateRule)
	}

	// receipts are private files with a thumb
	sales, err := app.FindCollectionByNameOrId(ColSales)
	if err != nil {
		t.Fatal(err)
	}
	rf := sales.Fields.GetByName("receipt").(*core.FileField)
	assertEq(t, rf.Protected, true)
	assertEq(t, strings.Join(rf.Thumbs, ","), "200x200")

	// the client's name, phone and the receipt are optional; the phone keeps its format check
	assertEq(t, rf.Required, false)
	cn := sales.Fields.GetByName("client_name").(*core.TextField)
	cp := sales.Fields.GetByName("client_phone").(*core.TextField)
	assertEq(t, cn.Required, false)
	assertEq(t, cp.Required, false)
	assertEq(t, cp.Pattern != "", true)
}

func TestMigration_UsersSignUpClosed(t *testing.T) {
	f := newFixture(t)
	code, _ := f.do(t, "POST", "/api/collections/users/records", nil, map[string]any{
		"email": "x@example.com", "password": "12345678", "passwordConfirm": "12345678",
	})
	assertEq(t, code, 403)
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

// tinyPNG is a valid 1x1 PNG used as a sale receipt.
var tinyPNG = []byte{
	0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
	0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
	0x89, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0xf8, 0xff, 0xff, 0x3f,
	0x00, 0x05, 0xfe, 0x02, 0xfe, 0xa7, 0x35, 0x81, 0x84, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e,
	0x44, 0xae, 0x42, 0x60, 0x82,
}

func countFor(t *testing.T, f *fixture, col string, as *core.Record) int {
	t.Helper()
	code, body := f.do(t, "GET", "/api/collections/"+col+"/records", as, nil)
	assertEq(t, code, 200)
	return len(body["items"].([]any))
}

func TestRoleRules_ByRole(t *testing.T) {
	f := newFixture(t)
	app := f.App

	// staff list: admin sees everyone, a seller only self
	assertEq(t, countFor(t, f, ColStaff, f.Admin), 5)
	assertEq(t, countFor(t, f, ColStaff, f.SellerB), 1)

	// seed a sale at hub B (saved through app.Save, with a real PNG receipt)
	salesCol, _ := app.FindCollectionByNameOrId(ColSales)
	sale := core.NewRecord(salesCol)
	sale.Set("hub", f.HubB.Id)
	sale.Set("seller", f.SellerB.Id)
	sale.Set("client_name", "John")
	sale.Set("client_phone", "+212 600000000")
	receipt, err := filesystem.NewFileFromBytes(tinyPNG, "receipt.png")
	if err != nil {
		t.Fatal(err)
	}
	sale.Set("receipt", receipt)
	sale.Set("status", "completed")
	mustSave(t, app, sale)

	itemsCol, _ := app.FindCollectionByNameOrId(ColSaleItems)
	item := core.NewRecord(itemsCol)
	item.Set("sale", sale.Id)
	item.Set("variant", f.V1.Id)
	item.Set("quantity", 1)
	mustSave(t, app, item)

	for _, col := range []string{ColSales, ColSaleItems} {
		assertEq(t, countFor(t, f, col, f.SellerB), 1)    // seller of same hub
		assertEq(t, countFor(t, f, col, f.Admin), 1)      // admin
		assertEq(t, countFor(t, f, col, f.SellerMain), 0) // seller of another hub
		assertEq(t, countFor(t, f, col, f.KeeperB), 0)    // keeper, even same hub
		assertEq(t, countFor(t, f, col, f.KeeperMain), 0) // keeper
	}

	// seed a stock_in at the main hub
	siCol, _ := app.FindCollectionByNameOrId(ColStockIns)
	si := core.NewRecord(siCol)
	si.Set("hub", f.MainHub.Id)
	mustSave(t, app, si)
	siiCol, _ := app.FindCollectionByNameOrId(ColStockInItems)
	sii := core.NewRecord(siiCol)
	sii.Set("stock_in", si.Id)
	sii.Set("variant", f.V1.Id)
	sii.Set("quantity", 3)
	mustSave(t, app, sii)

	for _, col := range []string{ColStockIns, ColStockInItems} {
		assertEq(t, countFor(t, f, col, f.KeeperMain), 1)
		assertEq(t, countFor(t, f, col, f.Admin), 1)
		assertEq(t, countFor(t, f, col, f.SellerMain), 0)
		assertEq(t, countFor(t, f, col, f.SellerB), 0)
	}

	// transfers: Main -> B, and B -> C (does not touch Main)
	hubsCol, _ := app.FindCollectionByNameOrId(ColHubs)
	hubC := core.NewRecord(hubsCol)
	hubC.Set("name", "C")
	hubC.Set("type", "secondary")
	hubC.Set("active", true)
	mustSave(t, app, hubC)

	trCol, _ := app.FindCollectionByNameOrId(ColTransfers)
	triCol, _ := app.FindCollectionByNameOrId(ColTransferItems)
	mkTransfer := func(from, to *core.Record) {
		tr := core.NewRecord(trCol)
		tr.Set("from_hub", from.Id)
		tr.Set("to_hub", to.Id)
		mustSave(t, app, tr)
		tri := core.NewRecord(triCol)
		tri.Set("transfer", tr.Id)
		tri.Set("variant", f.V1.Id)
		tri.Set("quantity", 1)
		mustSave(t, app, tri)
	}
	mkTransfer(f.MainHub, f.HubB)
	mkTransfer(f.HubB, hubC)

	for _, col := range []string{ColTransfers, ColTransferItems} {
		assertEq(t, countFor(t, f, col, f.KeeperB), 2)    // touches B in both
		assertEq(t, countFor(t, f, col, f.KeeperMain), 1) // only Main -> B
		assertEq(t, countFor(t, f, col, f.Admin), 2)
		assertEq(t, countFor(t, f, col, f.SellerB), 0)
	}
}
