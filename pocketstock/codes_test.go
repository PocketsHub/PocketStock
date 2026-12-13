package pocketstock

import (
	"fmt"
	"sort"
	"sync"
	"testing"

	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/router"
)

func newProduct(app core.App, name string) (*core.Record, error) {
	col, err := app.FindCollectionByNameOrId(ColProducts)
	if err != nil {
		return nil, err
	}
	r := core.NewRecord(col)
	r.Set("name", name)
	r.Set("active", true)
	return r, app.Save(r)
}

func TestFormatCodes(t *testing.T) {
	assertEq(t, FormatProductCode("TSH", 1, 4), "TSH0001")
	assertEq(t, FormatProductCode("", 1, 4), "0001")
	assertEq(t, FormatProductCode("TSH", 10000, 4), "TSH10000")
	assertEq(t, FormatVariantCode("TSH0001", 1, 2), "TSH000101")
	assertEq(t, FormatVariantCode("TSH0001", 100, 2), "TSH0001100")
}

func TestCodes_AssignedOnCreate(t *testing.T) {
	f := newFixture(t)
	assertEq(t, f.Product.GetString("code"), "TSH0001")
	assertEq(t, f.V1.GetString("code"), "TSH000101")
	assertEq(t, f.V2.GetString("code"), "TSH000102")

	code, _ := f.do(t, "POST", "/api/collections/products/records", f.KeeperMain, map[string]any{"name": "x", "code": "HACK"})
	if code == 200 {
		t.Fatal("client code accepted")
	}
	if _, err := f.App.FindFirstRecordByFilter(ColProducts, "code = 'HACK'"); err == nil {
		t.Fatal("HACK product exists")
	}
	code, body := f.do(t, "POST", "/api/collections/products/records", f.KeeperMain, map[string]any{"name": "y"})
	assertEq(t, code, 200)
	assertEq(t, body["code"].(string), "TSH0002")
}

func TestCodes_PrefixChangeKeepsCounter(t *testing.T) {
	f := newFixture(t)
	code, _ := f.do(t, "PATCH", "/api/collections/stock_settings/records/"+f.Settings.Id, f.Admin, map[string]any{"code_prefix": "ab"})
	assertEq(t, code, 200)
	s, _ := f.App.FindRecordById(ColSettings, f.Settings.Id)
	assertEq(t, s.GetString("code_prefix"), "AB")
	p, err := newProduct(f.App, "n")
	if err != nil {
		t.Fatal(err)
	}
	assertEq(t, p.GetString("code"), "AB0002")
	old, _ := f.App.FindRecordById(ColProducts, f.Product.Id)
	assertEq(t, old.GetString("code"), "TSH0001")
}

func TestCodes_EmptyPrefix(t *testing.T) {
	f := newFixture(t)
	s, _ := f.App.FindRecordById(ColSettings, f.Settings.Id)
	s.Set("code_prefix", "")
	mustSave(t, f.App, s)
	p, err := newProduct(f.App, "n")
	if err != nil {
		t.Fatal(err)
	}
	assertEq(t, p.GetString("code"), "0002")
}

func TestCodes_ImmutableOnUpdate(t *testing.T) {
	f := newFixture(t)
	p, _ := f.App.FindRecordById(ColProducts, f.Product.Id)
	p.Set("code", "NEW")
	err := f.App.Save(p)
	ae, ok := err.(*router.ApiError)
	if !ok {
		t.Fatalf("want ApiError, got %v", err)
	}
	assertEq(t, ae.Data["code"].(string), ErrInvalidInput)
	fresh, _ := f.App.FindRecordById(ColProducts, f.Product.Id)
	assertEq(t, fresh.GetString("code"), "TSH0001")

	v, _ := f.App.FindRecordById(ColVariants, f.V1.Id)
	v.Set("code", "NEW")
	if f.App.Save(v) == nil {
		t.Fatal("variant code change allowed")
	}
}

func TestCodes_ConcurrentCreatesUnique(t *testing.T) {
	f := newFixture(t)
	var wg sync.WaitGroup
	var mu sync.Mutex
	var codes []string
	var errs []error
	for i := 0; i < 20; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			p, err := newProduct(f.App, fmt.Sprintf("p%d", i))
			mu.Lock()
			defer mu.Unlock()
			if err != nil {
				errs = append(errs, err)
				return
			}
			codes = append(codes, p.GetString("code"))
		}(i)
	}
	wg.Wait()
	if len(errs) > 0 {
		t.Fatalf("errors: %v", errs)
	}
	sort.Strings(codes)
	for i, c := range codes {
		assertEq(t, c, fmt.Sprintf("TSH%04d", i+2))
	}
	assertEq(t, len(codes), 20)
}

func TestSettings_DigitsLockedAndPrefixValidated(t *testing.T) {
	f := newFixture(t)
	url := "/api/collections/stock_settings/records/" + f.Settings.Id
	code, body := f.do(t, "PATCH", url, f.Admin, map[string]any{"product_digits": 5})
	assertEq(t, code, 400)
	assertEq(t, body["data"].(map[string]any)["code"].(string), ErrDigitsLocked)
	code, body = f.do(t, "PATCH", url, f.Admin, map[string]any{"code_prefix": "T-1"})
	assertEq(t, code, 400)
	assertEq(t, body["data"].(map[string]any)["code"].(string), ErrInvalidPrefix)
}
