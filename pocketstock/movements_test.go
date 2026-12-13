package pocketstock

import (
	"net/http"
	"testing"

	"github.com/pocketbase/pocketbase/core"
)

func (f *fixture) countRecords(t testing.TB, col string) int {
	t.Helper()
	n, err := f.App.CountRecords(col)
	if err != nil {
		t.Fatal(err)
	}
	return int(n)
}

func lines(ls ...Line) []Line { return ls }

func TestStockIn_KeeperMain(t *testing.T) {
	f := newFixture(t)
	code, body := f.do(t, http.MethodPost, "/api/stock/in", f.KeeperMain, map[string]any{
		"lines": lines(Line{f.V1.Id, 4}), "note": "delivery"})
	assertEq(t, code, 200)
	assertEq(t, body["hub"].(string), f.MainHub.Id)
	assertEq(t, f.stockOf(t, f.MainHub, f.V1), 14)
	assertEq(t, f.ledgerSum(t, f.MainHub, f.V1), 14)
	assertEq(t, f.countRecords(t, ColStockInItems), 1)
}

func TestStockIn_KeeperBForbidden(t *testing.T) {
	f := newFixture(t)
	for _, as := range []*core.Record{f.KeeperB, f.SellerMain} {
		code, body := f.do(t, http.MethodPost, "/api/stock/in", as, map[string]any{"lines": lines(Line{f.V1.Id, 1})})
		assertEq(t, code, 403)
		assertEq(t, errCode(t, body), ErrForbiddenRole)
	}
}

func TestStockIn_InactiveVariant(t *testing.T) {
	f := newFixture(t)
	f.V2.Set("active", false)
	mustSave(t, f.App, f.V2)
	code, body := f.do(t, http.MethodPost, "/api/stock/in", f.Admin, map[string]any{"lines": lines(Line{f.V2.Id, 1})})
	assertEq(t, code, 400)
	assertEq(t, errCode(t, body), ErrInactiveVariant)
	assertEq(t, f.countRecords(t, ColStockIns), 0)
}

func TestTransfer_KeeperFromOwnHub(t *testing.T) {
	f := newFixture(t)
	code, _ := f.do(t, http.MethodPost, "/api/stock/transfers", f.KeeperB, map[string]any{
		"from_hub": f.HubB.Id, "to_hub": f.MainHub.Id, "lines": lines(Line{f.V1.Id, 2})})
	assertEq(t, code, 200)
	assertEq(t, f.stockOf(t, f.HubB, f.V1), 0)
	assertEq(t, f.stockOf(t, f.MainHub, f.V1), 12)
	assertEq(t, f.ledgerSum(t, f.HubB, f.V1), 0)
	assertEq(t, f.ledgerSum(t, f.MainHub, f.V1), 12)
}

func TestTransfer_KeeperOtherHub(t *testing.T) {
	f := newFixture(t)
	code, body := f.do(t, http.MethodPost, "/api/stock/transfers", f.KeeperB, map[string]any{
		"from_hub": f.MainHub.Id, "to_hub": f.HubB.Id, "lines": lines(Line{f.V1.Id, 1})})
	assertEq(t, code, 403)
	assertEq(t, errCode(t, body), ErrWrongHub)
}

func TestTransfer_AllOrNothing(t *testing.T) {
	f := newFixture(t)
	movBefore := f.countRecords(t, ColMovements)
	code, body := f.do(t, http.MethodPost, "/api/stock/transfers", f.Admin, map[string]any{
		"from_hub": f.MainHub.Id, "to_hub": f.HubB.Id, "lines": lines(Line{f.V1.Id, 3}, Line{f.V2.Id, 6})})
	assertEq(t, code, 400)
	assertEq(t, errCode(t, body), ErrInsufficientStock)
	assertEq(t, f.stockOf(t, f.MainHub, f.V1), 10)
	assertEq(t, f.stockOf(t, f.HubB, f.V1), 2)
	assertEq(t, f.countRecords(t, ColTransfers), 0)
	assertEq(t, f.countRecords(t, ColTransferItems), 0)
	assertEq(t, f.countRecords(t, ColMovements), movBefore)
}

func TestTransfer_SameHubAndInactiveHub(t *testing.T) {
	f := newFixture(t)
	code, body := f.do(t, http.MethodPost, "/api/stock/transfers", f.Admin, map[string]any{
		"from_hub": f.MainHub.Id, "to_hub": f.MainHub.Id, "lines": lines(Line{f.V1.Id, 1})})
	assertEq(t, code, 400)
	assertEq(t, errCode(t, body), ErrSameHub)

	hubs, _ := f.App.FindCollectionByNameOrId(ColHubs)
	h := core.NewRecord(hubs)
	h.Set("name", "C")
	h.Set("type", "secondary")
	h.Set("active", true)
	mustSave(t, f.App, h)
	h, err := f.App.FindRecordById(ColHubs, h.Id)
	if err != nil {
		t.Fatal(err)
	}
	h.Set("active", false)
	mustSave(t, f.App, h)
	code, body = f.do(t, http.MethodPost, "/api/stock/transfers", f.Admin, map[string]any{
		"from_hub": f.MainHub.Id, "to_hub": h.Id, "lines": lines(Line{f.V1.Id, 1})})
	assertEq(t, code, 400)
	assertEq(t, errCode(t, body), ErrInactiveHub)
}

func TestAdjustment_AdminOnly(t *testing.T) {
	f := newFixture(t)
	adj := func(as *core.Record, change int, reason string) (int, map[string]any) {
		return f.do(t, http.MethodPost, "/api/stock/adjustments", as, map[string]any{
			"hub": f.MainHub.Id, "variant": f.V1.Id, "change": change, "reason": reason})
	}
	code, _ := adj(f.Admin, -3, "damaged")
	assertEq(t, code, 200)
	assertEq(t, f.stockOf(t, f.MainHub, f.V1), 7)
	assertEq(t, f.ledgerSum(t, f.MainHub, f.V1), 7)

	code, body := adj(f.KeeperMain, -1, "x")
	assertEq(t, code, 403)
	assertEq(t, errCode(t, body), ErrForbiddenRole)

	code, body = adj(f.Admin, -1, "")
	assertEq(t, code, 400)
	assertEq(t, errCode(t, body), ErrInvalidInput)

	code, body = adj(f.Admin, 0, "zero")
	assertEq(t, code, 400)
	assertEq(t, errCode(t, body), ErrInvalidInput)

	code, body = adj(f.Admin, -11, "too much")
	assertEq(t, code, 400)
	assertEq(t, errCode(t, body), ErrInsufficientStock)
}

func TestMovements_ActorFlags(t *testing.T) {
	f := newFixture(t)
	supers, err := f.App.FindCollectionByNameOrId(core.CollectionNameSuperusers)
	if err != nil {
		t.Fatal(err)
	}
	su := core.NewRecord(supers)
	su.SetEmail("root@example.com")
	su.SetPassword("1234567890")
	mustSave(t, f.App, su)

	adj := func(as *core.Record) {
		code, _ := f.do(t, http.MethodPost, "/api/stock/adjustments", as, map[string]any{
			"hub": f.MainHub.Id, "variant": f.V1.Id, "change": 1, "reason": "count"})
		assertEq(t, code, 200)
	}
	last := func() *core.Record {
		recs, err := f.App.FindRecordsByFilter(ColMovements, "kind = 'adjustment'", "-created", 1, 0)
		if err != nil || len(recs) != 1 {
			t.Fatalf("movement lookup: %v", err)
		}
		return recs[0]
	}
	adj(su)
	m := last()
	assertEq(t, m.GetBool("by_superuser"), true)
	assertEq(t, m.GetString("by_staff"), "")
	adj(f.Admin)
	m = last()
	assertEq(t, m.GetBool("by_superuser"), false)
	assertEq(t, m.GetString("by_staff"), f.Admin.Id)
}
