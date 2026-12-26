package pocketstock

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/pocketbase/pocketbase/core"
)

var (
	pngBytes = []byte("\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15\xc4\x89")
	jpgBytes = []byte("\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00\xff\xd9")
)

func oneLine(n int) ([]Line, map[string]int) {
	return []Line{{"v", 1}}, map[string]int{"v": n}
}

func calc(t *testing.T, price int, typ string, val int) (int, error) {
	t.Helper()
	l, p := oneLine(price)
	_, d, _, err := computeTotals(l, p, typ, val, 20)
	return d, err
}

func TestDiscount_CapEdges(t *testing.T) {
	l, p := oneLine(999)
	_, d, tot, err := computeTotals(l, p, "percent", 20, 20)
	if err != nil {
		t.Fatal(err)
	}
	assertEq(t, d, 200)
	assertEq(t, tot, 799)
	_, err = calc(t, 999, "amount", 200)
	assertStockErr(t, err, ErrDiscountTooHigh)
	_, err = calc(t, 1000, "percent", 21)
	assertStockErr(t, err, ErrDiscountTooHigh)
	d, err = calc(t, 1000, "amount", 200)
	if err != nil {
		t.Fatal(err)
	}
	assertEq(t, d, 200)
	_, err = calc(t, 1000, "none", 5)
	assertStockErr(t, err, ErrInvalidInput)
	_, err = calc(t, 1000, "amount", -1)
	assertStockErr(t, err, ErrInvalidInput)
}

func TestSale_SellerOwnHub(t *testing.T) {
	f := newFixture(t)
	code, body := f.doMultipart(t, "/api/stock/sales", f.SellerB, map[string]any{
		"client_name": "Sara", "client_phone": "+212 600000000",
		"lines": []Line{{f.V1.Id, 2}}, "discount_type": "none", "discount_value": 0,
	}, map[string][]byte{"receipt": jpgBytes})
	assertEq(t, code, 200)
	assertEq(t, f.stockOf(t, f.HubB, f.V1), 0)
	assertEq(t, f.ledgerSum(t, f.HubB, f.V1), 0)
	assertEq(t, int(body["total"].(float64)), 2000)
	assertEq(t, body["seller"].(string), f.SellerB.Id)
	items, err := f.App.FindRecordsByFilter(ColSaleItems, "sale = {:s}", "", 0, 0, map[string]any{"s": body["id"]})
	if err != nil || len(items) != 1 {
		t.Fatalf("items %v %v", items, err)
	}
	assertEq(t, items[0].GetInt("unit_price"), 1000)
	assertEq(t, items[0].GetInt("line_total"), 2000)
}

func TestSale_SellerOtherHubForbidden(t *testing.T) {
	f := newFixture(t)
	p := map[string]any{"hub": f.MainHub.Id, "client_name": "Sara", "client_phone": "+212 600000000",
		"lines": []Line{{f.V1.Id, 1}}, "discount_type": "none"}
	files := map[string][]byte{"receipt": pngBytes}
	code, body := f.doMultipart(t, "/api/stock/sales", f.SellerB, p, files)
	assertEq(t, code, 403)
	assertEq(t, body["data"].(map[string]any)["code"].(string), ErrWrongHub)
	code, body = f.doMultipart(t, "/api/stock/sales", f.KeeperMain, p, files)
	assertEq(t, code, 403)
	assertEq(t, body["data"].(map[string]any)["code"].(string), ErrForbiddenRole)
	assertEq(t, f.stockOf(t, f.MainHub, f.V1), 10)
}

func TestSale_DuplicateLinesMerged(t *testing.T) {
	f := newFixture(t)
	code, body := f.doMultipart(t, "/api/stock/sales", f.SellerMain, map[string]any{
		"client_name": "Sara", "client_phone": "+212 600000000",
		"lines": []Line{{f.V1.Id, 6}, {f.V1.Id, 6}}, "discount_type": "none",
	}, map[string][]byte{"receipt": jpgBytes})
	assertEq(t, code, 400)
	d := body["data"].(map[string]any)
	assertEq(t, d["code"].(string), ErrInsufficientStock)
	params := d["params"].(map[string]any)
	assertEq(t, int(params["available"].(float64)), 10)
	assertEq(t, int(params["requested"].(float64)), 12)
}

func TestSale_InactiveVariant(t *testing.T) {
	f := newFixture(t)
	f.V1.Set("active", false)
	mustSave(t, f.App, f.V1)
	code, body := f.doMultipart(t, "/api/stock/sales", f.SellerMain, map[string]any{
		"client_name": "Sara", "client_phone": "+212 600000000",
		"lines": []Line{{f.V1.Id, 1}}, "discount_type": "none",
	}, map[string][]byte{"receipt": jpgBytes})
	assertEq(t, code, 400)
	assertEq(t, body["data"].(map[string]any)["code"].(string), ErrInactiveVariant)
}

func TestSale_ClientAndReceiptOptional(t *testing.T) {
	f := newFixture(t)
	code, body := f.doMultipart(t, "/api/stock/sales", f.SellerMain, map[string]any{
		"lines": []Line{{f.V1.Id, 1}}, "discount_type": "none",
	}, nil)
	assertEq(t, code, 200)
	assertEq(t, f.stockOf(t, f.MainHub, f.V1), 9)
	sale, err := f.App.FindRecordById(ColSales, body["id"].(string))
	if err != nil {
		t.Fatal(err)
	}
	assertEq(t, sale.GetString("client_name"), "")
	assertEq(t, sale.GetString("client_phone"), "")
	assertEq(t, sale.GetString("receipt"), "")

	// a phone, when given, must still be valid
	code, body = f.doMultipart(t, "/api/stock/sales", f.SellerMain, map[string]any{
		"client_name": "Sara", "client_phone": "abc",
		"lines": []Line{{f.V1.Id, 1}}, "discount_type": "none",
	}, nil)
	assertEq(t, code, 400)
	assertEq(t, body["data"].(map[string]any)["code"].(string), ErrInvalidInput)
	assertEq(t, f.stockOf(t, f.MainHub, f.V1), 9)
}

func TestSale_ReceiptValidated(t *testing.T) {
	f := newFixture(t)
	p := map[string]any{"client_name": "Sara", "client_phone": "+212 600000000",
		"lines": []Line{{f.V1.Id, 1}}, "discount_type": "none"}

	big := append(append([]byte{}, pngBytes...), bytes.Repeat([]byte{0}, 6<<20)...)
	code, body := f.doMultipart(t, "/api/stock/sales", f.SellerMain, p, map[string][]byte{"receipt": big})
	assertEq(t, code, 400)
	assertReceiptInvalid(t, body)
	assertEq(t, f.stockOf(t, f.MainHub, f.V1), 10)

	code, body = f.doMultipart(t, "/api/stock/sales", f.SellerMain, p, map[string][]byte{"receipt": []byte("just some text")})
	assertEq(t, code, 400)
	assertReceiptInvalid(t, body)
	assertEq(t, f.stockOf(t, f.MainHub, f.V1), 10)
	assertEq(t, f.ledgerSum(t, f.MainHub, f.V1), 10)
	n, _ := f.App.CountRecords(ColSales)
	assertEq(t, n, int64(0))
}

func TestSale_PriceSnapshot(t *testing.T) {
	f := newFixture(t)
	code, body := f.doMultipart(t, "/api/stock/sales", f.SellerMain, map[string]any{
		"client_name": "Sara", "client_phone": "+212 600000000",
		"lines": []Line{{f.V1.Id, 1}}, "discount_type": "none",
	}, map[string][]byte{"receipt": pngBytes})
	assertEq(t, code, 200)
	f.V1.Set("price", 5000)
	mustSave(t, f.App, f.V1)
	items, _ := f.App.FindRecordsByFilter(ColSaleItems, "sale = {:s}", "", 0, 0, map[string]any{"s": body["id"]})
	assertEq(t, items[0].GetInt("unit_price"), 1000)
}

func TestSale_AdminMustPickHub(t *testing.T) {
	f := newFixture(t)
	p := map[string]any{"client_name": "Sara", "client_phone": "+212 600000000",
		"lines": []Line{{f.V1.Id, 1}}, "discount_type": "none"}
	files := map[string][]byte{"receipt": jpgBytes}
	code, body := f.doMultipart(t, "/api/stock/sales", f.Admin, p, files)
	assertEq(t, code, 400)
	assertEq(t, body["data"].(map[string]any)["code"].(string), ErrInvalidInput)
	p["hub"] = f.HubB.Id
	code, _ = f.doMultipart(t, "/api/stock/sales", f.Admin, p, files)
	assertEq(t, code, 200)
	assertEq(t, f.stockOf(t, f.HubB, f.V1), 1)
}

func TestSale_DiscountOverCapRejected(t *testing.T) {
	f := newFixture(t)
	code, body := f.doMultipart(t, "/api/stock/sales", f.SellerMain, map[string]any{
		"client_name": "Sara", "client_phone": "+212 600000000",
		"lines": []Line{{f.V1.Id, 1}}, "discount_type": "percent", "discount_value": 21,
	}, map[string][]byte{"receipt": jpgBytes})
	assertEq(t, code, 400)
	assertEq(t, body["data"].(map[string]any)["code"].(string), ErrDiscountTooHigh)
	assertEq(t, f.stockOf(t, f.MainHub, f.V1), 10)
}

func TestSaleCancel_RestoresStock(t *testing.T) {
	f := newFixture(t)
	code, body := f.doMultipart(t, "/api/stock/sales", f.SellerB, map[string]any{
		"client_name": "Sara", "client_phone": "+212 600000000",
		"lines": []Line{{f.V1.Id, 2}}, "discount_type": "none",
	}, map[string][]byte{"receipt": jpgBytes})
	assertEq(t, code, 200)
	url := "/api/stock/sales/" + body["id"].(string) + "/cancel"
	code, b := f.do(t, http.MethodPost, url, f.SellerB, map[string]any{"reason": "x"})
	assertEq(t, code, 403)
	assertEq(t, b["data"].(map[string]any)["code"].(string), ErrForbiddenRole)
	assertEq(t, f.stockOf(t, f.HubB, f.V1), 0)

	code, b = f.do(t, http.MethodPost, url, f.Admin, map[string]any{"reason": "customer returned"})
	assertEq(t, code, 200)
	assertEq(t, f.stockOf(t, f.HubB, f.V1), 2)
	assertEq(t, f.ledgerSum(t, f.HubB, f.V1), 2)
	s, _ := f.App.FindRecordById(ColSales, body["id"].(string))
	assertEq(t, s.GetString("status"), "cancelled")
	assertEq(t, s.GetString("cancel_reason"), "customer returned")
	assertEq(t, s.GetString("cancelled_by"), f.Admin.Id)
	assertEq(t, s.GetDateTime("cancelled_at").IsZero(), false)

	code, b = f.do(t, http.MethodPost, url, f.Admin, map[string]any{"reason": "again"})
	assertEq(t, code, 400)
	assertEq(t, b["data"].(map[string]any)["code"].(string), ErrSaleAlreadyCancelled)
	assertEq(t, f.stockOf(t, f.HubB, f.V1), 2)

	code, b = f.do(t, http.MethodPost, "/api/stock/sales/nope/cancel", f.Admin, map[string]any{"reason": "x"})
	assertEq(t, code, 404)
	assertEq(t, b["data"].(map[string]any)["code"].(string), ErrNotFound)
}

func assertReceiptInvalid(t *testing.T, body map[string]any) {
	t.Helper()
	d := body["data"].(map[string]any)
	assertEq(t, d["code"].(string), ErrInvalidInput)
	assertEq(t, d["params"].(map[string]any)["field"].(string), "receipt")
}

func TestSale_SuperuserFlag(t *testing.T) {
	f := newFixture(t)
	supers, _ := f.App.FindCollectionByNameOrId(core.CollectionNameSuperusers)
	su := core.NewRecord(supers)
	su.SetEmail("root@example.com")
	su.SetPassword("1234567890")
	mustSave(t, f.App, su)
	p := map[string]any{"client_name": "Sara", "client_phone": "+212 600000000",
		"lines": []Line{{f.V1.Id, 1}}, "discount_type": "none", "hub": f.HubB.Id}
	files := map[string][]byte{"receipt": jpgBytes}
	code, body := f.doMultipart(t, "/api/stock/sales", su, p, files)
	assertEq(t, code, 200)
	s, _ := f.App.FindRecordById(ColSales, body["id"].(string))
	assertEq(t, s.GetString("seller"), "")
	assertEq(t, s.GetBool("by_superuser"), true)

	delete(p, "hub")
	code, body = f.doMultipart(t, "/api/stock/sales", f.SellerB, p, files)
	assertEq(t, code, 200)
	s, _ = f.App.FindRecordById(ColSales, body["id"].(string))
	assertEq(t, s.GetString("seller"), f.SellerB.Id)
	assertEq(t, s.GetBool("by_superuser"), false)
}

func TestSale_InactiveProduct(t *testing.T) {
	f := newFixture(t)
	f.Product.Set("active", false)
	mustSave(t, f.App, f.Product)
	code, body := f.doMultipart(t, "/api/stock/sales", f.SellerMain, map[string]any{
		"client_name": "Sara", "client_phone": "+212 600000000",
		"lines": []Line{{f.V1.Id, 1}}, "discount_type": "none",
	}, map[string][]byte{"receipt": jpgBytes})
	assertEq(t, code, 400)
	assertEq(t, errCode(t, body), ErrInactiveVariant)
	assertEq(t, f.stockOf(t, f.MainHub, f.V1), 10)
	// stock movements are refused as well
	code, body = f.do(t, http.MethodPost, "/api/stock/in", f.Admin, map[string]any{"lines": lines(Line{f.V1.Id, 1})})
	assertEq(t, code, 400)
	assertEq(t, errCode(t, body), ErrInactiveVariant)
}

func TestSale_ReceiptProtected(t *testing.T) {
	f := newFixture(t)
	code, body := f.doMultipart(t, "/api/stock/sales", f.SellerMain, map[string]any{
		"client_name": "Sara", "client_phone": "+212 600000000",
		"lines": []Line{{f.V1.Id, 1}}, "discount_type": "none",
	}, map[string][]byte{"receipt": jpgBytes})
	assertEq(t, code, 200)
	url := "/api/files/" + ColSales + "/" + body["id"].(string) + "/" + body["receipt"].(string)

	// no token: refused even for a staff member who can view the sale
	code, _ = f.do(t, http.MethodGet, url, nil, nil)
	assertEq(t, code, 404)
	code, _ = f.do(t, http.MethodGet, url, f.SellerMain, nil)
	assertEq(t, code, 404)

	fileToken := func(as *core.Record) string {
		code, tb := f.do(t, http.MethodPost, "/api/files/token", as, nil)
		assertEq(t, code, 200)
		return tb["token"].(string)
	}
	// a file token of a staff member who can view the sale works
	req := httptest.NewRequest(http.MethodGet, url+"?token="+fileToken(f.SellerMain), nil)
	code, _ = f.serve(t, req, nil)
	assertEq(t, code, 200)
	// a seller of another hub cannot view the sale, so their token is refused
	req = httptest.NewRequest(http.MethodGet, url+"?token="+fileToken(f.SellerB), nil)
	code, _ = f.serve(t, req, nil)
	assertEq(t, code, 404)
}

func TestSale_ChangedPrice(t *testing.T) {
	sell := func(t *testing.T, f *fixture, as *core.Record, lines []map[string]any, extra map[string]any) (int, map[string]any) {
		t.Helper()
		p := map[string]any{"hub": f.MainHub.Id, "lines": lines, "discount_type": "none"}
		for k, v := range extra {
			p[k] = v
		}
		return f.doMultipart(t, "/api/stock/sales", as, p, nil)
	}
	line := func(f *fixture, qty, price int) map[string]any {
		return map[string]any{"variant": f.V1.Id, "quantity": qty, "price": price}
	}
	pct := map[string]any{"discount_type": "percent", "discount_value": 10}

	t.Run("a higher price is charged and the normal one kept", func(t *testing.T) {
		f := newFixture(t)
		code, body := sell(t, f, f.SellerMain, []map[string]any{line(f, 2, 1250)}, nil)
		assertEq(t, code, 200)
		assertEq(t, int(body["total"].(float64)), 2500)
		items, _ := f.App.FindRecordsByFilter(ColSaleItems, "sale = {:s}", "", 0, 0, map[string]any{"s": body["id"]})
		assertEq(t, items[0].GetInt("unit_price"), 1250)
		assertEq(t, items[0].GetInt("list_price"), 1000)
		assertEq(t, items[0].GetInt("line_total"), 2500)
	})
	t.Run("a seller's cut stays within the maximum discount (20%)", func(t *testing.T) {
		f := newFixture(t)
		code, _ := sell(t, f, f.SellerMain, []map[string]any{line(f, 1, 800)}, nil)
		assertEq(t, code, 200)
		code, body := sell(t, f, f.SellerMain, []map[string]any{line(f, 1, 799)}, nil)
		assertEq(t, code, 400)
		assertEq(t, errCode(t, body), ErrPriceTooLow)
		// the discount counts on top of the cut: 850 - 10% = 765
		code, body = sell(t, f, f.SellerMain, []map[string]any{line(f, 1, 850)}, pct)
		assertEq(t, code, 400)
		assertEq(t, errCode(t, body), ErrPriceTooLow)
		assertEq(t, f.stockOf(t, f.MainHub, f.V1), 9)
	})
	t.Run("an administrator can set any price", func(t *testing.T) {
		f := newFixture(t)
		code, body := sell(t, f, f.Admin, []map[string]any{line(f, 1, 100)}, nil)
		assertEq(t, code, 200)
		assertEq(t, int(body["total"].(float64)), 100)
	})
	t.Run("bad prices are refused", func(t *testing.T) {
		f := newFixture(t)
		for _, p := range []int{-1, maxUnitPrice + 1} {
			code, body := sell(t, f, f.Admin, []map[string]any{line(f, 1, p)}, nil)
			assertEq(t, code, 400)
			assertEq(t, errCode(t, body), ErrInvalidInput)
		}
		code, body := sell(t, f, f.Admin, []map[string]any{line(f, 1, 900), line(f, 1, 950)}, nil)
		assertEq(t, code, 400)
		assertEq(t, errCode(t, body), ErrInvalidLines)
		code, body = sell(t, f, f.Admin, []map[string]any{line(f, 1, 900), {"variant": f.V1.Id, "quantity": 1}}, nil)
		assertEq(t, code, 400)
		assertEq(t, errCode(t, body), ErrInvalidLines)
		assertEq(t, f.stockOf(t, f.MainHub, f.V1), 10)
	})
}
