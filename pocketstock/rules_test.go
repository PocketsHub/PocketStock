package pocketstock

import (
	"testing"
)

func TestRules_SellerSeesOnlyOwnHubStock(t *testing.T) {
	f := newFixture(t)
	code, body := f.do(t, "GET", "/api/collections/stock/records", f.SellerB, nil)
	assertEq(t, code, 200)
	assertEq(t, body["totalItems"], any(float64(1)))
	items := body["items"].([]any)
	assertEq(t, items[0].(map[string]any)["hub"], any(f.HubB.Id))
}

func TestRules_StaffCannotEscalate(t *testing.T) {
	f := newFixture(t)
	url := "/api/collections/staff/records/" + f.SellerB.Id
	code, _ := f.do(t, "PATCH", url, f.SellerB, map[string]any{"roles": []string{"admin"}})
	if code == 200 {
		t.Fatal("escalation allowed")
	}
	fresh, err := f.App.FindRecordById(ColStaff, f.SellerB.Id)
	if err != nil {
		t.Fatal(err)
	}
	roles := fresh.GetStringSlice("roles")
	if len(roles) != 1 || roles[0] != RoleSeller {
		t.Fatalf("roles changed: %v", roles)
	}
	code, _ = f.do(t, "PATCH", url, f.SellerB, map[string]any{"language": "ar"})
	assertEq(t, code, 200)
}

func TestRules_SettingsCounterNotWritable(t *testing.T) {
	f := newFixture(t)
	url := "/api/collections/stock_settings/records/" + f.Settings.Id
	code, _ := f.do(t, "PATCH", url, f.Admin, map[string]any{"next_product_number": 99})
	if code == 200 {
		t.Fatal("counter write allowed")
	}
	fresh, _ := f.App.FindRecordById(ColSettings, f.Settings.Id)
	if fresh.GetInt("next_product_number") == 99 {
		t.Fatal("counter changed")
	}
	code, _ = f.do(t, "PATCH", url, f.Admin, map[string]any{"max_discount_percent": 30})
	assertEq(t, code, 200)
}

func TestRules_StockNotWritable(t *testing.T) {
	f := newFixture(t)
	code, _ := f.do(t, "POST", "/api/collections/stock/records", f.Admin,
		map[string]any{"hub": f.HubB.Id, "variant": f.V2.Id, "quantity": 5})
	assertEq(t, code, 403)
}

func TestRules_InactiveStaffCannotLogin(t *testing.T) {
	f := newFixture(t)
	f.SellerB.Set("active", false)
	mustSave(t, f.App, f.SellerB)
	// PocketBase answers 403 when the collection authRule rejects the record.
	code, body := f.do(t, "POST", "/api/collections/staff/auth-with-password", nil,
		map[string]any{"identity": "seller_b", "password": "12345678"})
	assertEq(t, code, 403)
	if _, ok := body["token"]; ok {
		t.Fatal("token issued to inactive staff")
	}
}

func TestRules_KeeperCannotSetVariantCounterOnCreate(t *testing.T) {
	f := newFixture(t)
	code, _ := f.do(t, "POST", "/api/collections/products/records", f.KeeperMain,
		map[string]any{"name": "Sneaky", "active": true, "next_variant_number": 500})
	if code == 200 {
		t.Fatal("counter set on create")
	}
	if _, err := f.App.FindFirstRecordByFilter(ColProducts, "name = 'Sneaky'"); err == nil {
		t.Fatal("product was created")
	}
	code, _ = f.do(t, "POST", "/api/collections/products/records", f.KeeperMain,
		map[string]any{"name": "Fine", "active": true})
	assertEq(t, code, 200)
}
