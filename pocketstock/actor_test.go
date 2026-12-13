package pocketstock

import (
	"net/http/httptest"
	"testing"

	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/router"
)

func bindActorRoute(f *fixture) {
	f.App.OnServe().BindFunc(func(se *core.ServeEvent) error {
		se.Router.GET("/test/actor", func(e *core.RequestEvent) error {
			a, err := actorFromRequest(e)
			if err != nil {
				return err
			}
			return e.JSON(200, map[string]any{"admin": a.IsAdmin(), "hub": a.HubId()})
		})
		return se.Next()
	})
}

func data(body map[string]any) map[string]any {
	d, _ := body["data"].(map[string]any)
	return d
}

func TestActor_AdminSellerSuperuser(t *testing.T) {
	f := newFixture(t)
	bindActorRoute(f)

	code, body := f.do(t, "GET", "/test/actor", f.Admin, nil)
	assertEq(t, code, 200)
	assertEq(t, body["admin"], any(true))
	assertEq(t, body["hub"], any(""))

	code, body = f.do(t, "GET", "/test/actor", f.SellerB, nil)
	assertEq(t, code, 200)
	assertEq(t, body["admin"], any(false))
	assertEq(t, body["hub"], any(f.HubB.Id))

	supers, err := f.App.FindCollectionByNameOrId(core.CollectionNameSuperusers)
	if err != nil {
		t.Fatal(err)
	}
	su := core.NewRecord(supers)
	su.SetEmail("root@example.com")
	su.SetPassword("1234567890")
	mustSave(t, f.App, su)
	code, body = f.do(t, "GET", "/test/actor", su, nil)
	assertEq(t, code, 200)
	assertEq(t, body["admin"], any(true))
	assertEq(t, body["hub"], any(""))

	code, _ = f.do(t, "GET", "/test/actor", nil, nil)
	assertEq(t, code, 401)
}

func TestActor_InactiveRefused(t *testing.T) {
	f := newFixture(t)
	bindActorRoute(f)
	// mint the token while seller_b is still active, then deactivate
	token, err := f.SellerB.NewAuthToken()
	if err != nil {
		t.Fatal(err)
	}
	stale, err := f.App.FindRecordById(ColStaff, f.SellerB.Id) // in-memory copy with active=true
	if err != nil {
		t.Fatal(err)
	}
	f.SellerB.Set("active", false)
	mustSave(t, f.App, f.SellerB)

	req := httptest.NewRequest("GET", "/test/actor", nil)
	req.Header.Set("Authorization", token)
	code, body := f.serve(t, req, nil)
	assertEq(t, code, 403)
	assertEq(t, data(body)["code"], any(ErrInactiveStaff))

	// PocketBase's loadAuthToken middleware (apis/middlewares.go) already loads the record
	// per request, so also exercise the re-read directly with a stale in-memory record.
	e := &core.RequestEvent{App: f.App, Auth: stale}
	if !stale.GetBool("active") {
		t.Fatal("stale record should still be active")
	}
	_, aerr := actorFromRequest(e)
	apiErr, ok := aerr.(*router.ApiError)
	if !ok {
		t.Fatalf("want ApiError, got %v", aerr)
	}
	assertEq(t, apiErr.Status, 403)
	assertEq(t, apiErr.Data["code"], any(ErrInactiveStaff))
}

func TestActor_UsersCollectionRefused(t *testing.T) {
	f := newFixture(t)
	bindActorRoute(f)
	users, err := f.App.FindAllRecords("users")
	if err != nil || len(users) == 0 {
		t.Fatalf("no users: %v", err)
	}
	code, body := f.do(t, "GET", "/test/actor", users[0], nil)
	assertEq(t, code, 403)
	assertEq(t, data(body)["code"], any(ErrForbiddenRole))
}
