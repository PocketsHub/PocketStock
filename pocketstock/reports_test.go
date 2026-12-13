package pocketstock

import (
	"net/http"
	"testing"
)

func TestReports_Totals(t *testing.T) {
	f := newFixture(t)
	f.seedStock(t, f.HubB, f.V2, 3)
	sale := func(seller interface{}, lines []Line, dt string, dv int) string {
		t.Helper()
		var code int
		var body map[string]any
		payload := map[string]any{
			"client_name": "Sara", "client_phone": "+212 600000000",
			"lines": lines, "discount_type": dt, "discount_value": dv,
		}
		files := map[string][]byte{"receipt": pngBytes}
		if seller == "b" {
			code, body = f.doMultipart(t, "/api/stock/sales", f.SellerB, payload, files)
		} else {
			code, body = f.doMultipart(t, "/api/stock/sales", f.SellerMain, payload, files)
		}
		assertEq(t, code, 200)
		return body["id"].(string)
	}
	sale("b", []Line{{f.V1.Id, 2}}, "none", 0)
	sale("b", []Line{{f.V2.Id, 1}}, "percent", 10)
	mainSale := sale("m", []Line{{f.V1.Id, 1}}, "none", 0)
	code, _ := f.do(t, http.MethodPost, "/api/stock/sales/"+mainSale+"/cancel", f.Admin, map[string]any{"reason": "oops"})
	assertEq(t, code, 200)

	code, body := f.do(t, http.MethodGet, "/api/stock/reports/sales", f.Admin, nil)
	assertEq(t, code, 200)
	tot := body["totals"].(map[string]any)
	assertEq(t, int(tot["count"].(float64)), 2)
	assertEq(t, int(tot["gross"].(float64)), 4500)
	assertEq(t, int(tot["discounts"].(float64)), 250)
	assertEq(t, int(tot["net"].(float64)), 4250)

	byHub := body["byHub"].([]any)
	assertEq(t, len(byHub), 1)
	h := byHub[0].(map[string]any)
	assertEq(t, h["hub"].(string), f.HubB.Id)
	assertEq(t, h["hubName"].(string), "B")
	assertEq(t, int(h["net"].(float64)), 4250)
	assertEq(t, len(body["byDay"].([]any)), 1)
	bs := body["bySeller"].([]any)
	assertEq(t, len(bs), 1)
	assertEq(t, bs[0].(map[string]any)["seller"].(string), f.SellerB.Id)
	assertEq(t, bs[0].(map[string]any)["sellerName"].(string), "seller_b")

	// hub filter and validation
	code, body = f.do(t, http.MethodGet, "/api/stock/reports/sales?hub="+f.MainHub.Id, f.Admin, nil)
	assertEq(t, code, 200)
	assertEq(t, int(body["totals"].(map[string]any)["count"].(float64)), 0)
	code, body = f.do(t, http.MethodGet, "/api/stock/reports/sales?from=2000-01-01&to=2000-01-02", f.Admin, nil)
	assertEq(t, code, 200)
	assertEq(t, int(body["totals"].(map[string]any)["count"].(float64)), 0)
	code, body = f.do(t, http.MethodGet, "/api/stock/reports/sales?from=bad", f.Admin, nil)
	assertEq(t, code, 400)
	assertEq(t, body["data"].(map[string]any)["code"].(string), ErrInvalidInput)
	code, _ = f.do(t, http.MethodGet, "/api/stock/reports/sales?from=2026-02-02&to=2026-02-01", f.Admin, nil)
	assertEq(t, code, 400)
}

func TestReports_AdminOnly(t *testing.T) {
	f := newFixture(t)
	code, body := f.do(t, http.MethodGet, "/api/stock/reports/sales", f.SellerB, nil)
	assertEq(t, code, 403)
	assertEq(t, body["data"].(map[string]any)["code"].(string), ErrForbiddenRole)
}

func TestAdminCmd_CreatesAdmin(t *testing.T) {
	f := newFixture(t)
	cmd := newAdminCmd(f.App)
	cmd.SetArgs([]string{"create", "boss", "12345678", "Boss"})
	if err := cmd.Execute(); err != nil {
		t.Fatal(err)
	}
	rec, err := f.App.FindFirstRecordByData(ColStaff, "username", "boss")
	if err != nil {
		t.Fatal(err)
	}
	assertEq(t, rec.GetBool("active"), true)
	code, body := f.do(t, http.MethodPost, "/api/collections/staff/auth-with-password", nil,
		map[string]any{"identity": "boss", "password": "12345678"})
	assertEq(t, code, 200)
	if body["token"] == "" || body["token"] == nil {
		t.Fatal("no token")
	}
	bad := newAdminCmd(f.App)
	bad.SetArgs([]string{"create", "x"})
	if bad.Execute() == nil {
		t.Fatal("expected arg error")
	}
}
