package pocketstock

import (
	"errors"
	"reflect"
	"testing"

	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/router"
)

func assertStockErr(t *testing.T, err error, code string) *router.ApiError {
	t.Helper()
	var ae *router.ApiError
	if !errors.As(err, &ae) {
		t.Fatalf("want ApiError %s, got %v", code, err)
	}
	d := ae.Data
	if d["code"] != code {
		t.Fatalf("want code %s, got %v", code, d["code"])
	}
	return ae
}

func TestMergeLines_Duplicates(t *testing.T) {
	got, err := mergeLines([]Line{{"V1", 6}, {"V2", 1}, {"V1", 6}})
	if err != nil {
		t.Fatal(err)
	}
	want := []Line{{"V1", 12}, {"V2", 1}}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %v want %v", got, want)
	}
}

func TestMergeLines_Invalid(t *testing.T) {
	for _, in := range [][]Line{nil, {{"V1", 0}}, {{"", 1}}, {{"V1", -2}}} {
		_, err := mergeLines(in)
		assertStockErr(t, err, ErrInvalidLines)
	}
}

func TestChangeStock_RefusesNegative(t *testing.T) {
	f := newFixture(t)
	err := f.App.RunInTransaction(func(tx core.App) error {
		return changeStock(tx, f.MainHub.Id, f.V2.Id, -6, Movement{Kind: KindSale, RefField: "ref_sale", RefId: "x"})
	})
	ae := assertStockErr(t, err, ErrInsufficientStock)
	p := ae.Data["params"].(map[string]any)
	assertEq(t, p["available"].(int), 5)
	assertEq(t, p["requested"].(int), 6)
	assertEq(t, p["variant"].(string), f.V2.GetString("code"))
	assertEq(t, f.stockOf(t, f.MainHub, f.V2), 5)
	assertEq(t, f.ledgerSum(t, f.MainHub, f.V2), 5)
}

func TestChangeStock_CreatesRowAndLedger(t *testing.T) {
	f := newFixture(t)
	err := f.App.RunInTransaction(func(tx core.App) error {
		return changeStock(tx, f.HubB.Id, f.V2.Id, 3, Movement{Kind: KindStockIn, Actor: &Actor{Record: f.KeeperB}})
	})
	if err != nil {
		t.Fatal(err)
	}
	assertEq(t, f.stockOf(t, f.HubB, f.V2), 3)
	assertEq(t, f.ledgerSum(t, f.HubB, f.V2), 3)
	m, err := f.App.FindFirstRecordByFilter(ColMovements, "hub = {:h} && variant = {:v}", map[string]any{"h": f.HubB.Id, "v": f.V2.Id})
	if err != nil {
		t.Fatal(err)
	}
	assertEq(t, m.GetString("by_staff"), f.KeeperB.Id)
}

func TestChangeStock_ZeroAndInactiveVariants(t *testing.T) {
	f := newFixture(t)
	err := f.App.RunInTransaction(func(tx core.App) error {
		return changeStock(tx, f.MainHub.Id, f.V1.Id, 0, Movement{Kind: KindAdjustment})
	})
	assertStockErr(t, err, ErrInvalidLines)

	v2, err := f.App.FindRecordById(ColVariants, f.V2.Id)
	if err != nil {
		t.Fatal(err)
	}
	v2.Set("active", false)
	mustSave(t, f.App, v2)
	_, err = loadActiveVariants(f.App, []string{f.V1.Id, f.V2.Id})
	ae := assertStockErr(t, err, ErrInactiveVariant)
	assertEq(t, ae.Data["params"].(map[string]any)["variant"].(string), f.V2.Id)
	_, err = loadActiveVariants(f.App, []string{"missing"})
	assertStockErr(t, err, ErrInactiveVariant)
	m, err := loadActiveVariants(f.App, []string{f.V1.Id})
	if err != nil || m[f.V1.Id] == nil {
		t.Fatal(err)
	}
}

func TestChangeStock_RefValidation(t *testing.T) {
	f := newFixture(t)
	for _, mv := range []Movement{
		{Kind: KindAdjustment, RefField: "change", RefId: "x"},
		{Kind: KindAdjustment, RefField: "bogus", RefId: "x"},
		{Kind: KindAdjustment, RefField: "ref_sale"},
		{Kind: KindAdjustment, RefId: "x"},
	} {
		err := f.App.RunInTransaction(func(tx core.App) error {
			return changeStock(tx, f.MainHub.Id, f.V1.Id, 1, mv)
		})
		if err == nil {
			t.Fatalf("want error for %+v", mv)
		}
		var ae *router.ApiError
		if errors.As(err, &ae) {
			t.Fatalf("want plain error, got ApiError for %+v", mv)
		}
	}
	assertEq(t, f.stockOf(t, f.MainHub, f.V1), 10)
	assertEq(t, f.ledgerSum(t, f.MainHub, f.V1), 10)

	col, _ := f.App.FindCollectionByNameOrId(ColStockIns)
	si := core.NewRecord(col)
	si.Set("hub", f.MainHub.Id)
	mustSave(t, f.App, si)
	err := f.App.RunInTransaction(func(tx core.App) error {
		return changeStock(tx, f.MainHub.Id, f.V1.Id, 1, Movement{Kind: KindStockIn, RefField: "ref_stock_in", RefId: si.Id})
	})
	if err != nil {
		t.Fatal(err)
	}
	m, err := f.App.FindFirstRecordByFilter(ColMovements, "ref_stock_in = {:r}", map[string]any{"r": si.Id})
	if err != nil {
		t.Fatal(err)
	}
	assertEq(t, m.GetInt("change"), 1)
	assertEq(t, f.stockOf(t, f.MainHub, f.V1), 11)
}

func TestLoadActiveVariants_InactiveProduct(t *testing.T) {
	f := newFixture(t)
	f.Product.Set("active", false)
	mustSave(t, f.App, f.Product)
	_, err := loadActiveVariants(f.App, []string{f.V1.Id})
	ae := assertStockErr(t, err, ErrInactiveVariant)
	assertEq(t, ae.Data["params"].(map[string]any)["variant"].(string), f.V1.Id)
}
