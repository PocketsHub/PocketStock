package pocketstock

import (
	"testing"

	"github.com/pocketbase/pocketbase/core"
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
	// the fixture mints the token while seller_b is still active
	if _, err := f.SellerB.NewAuthToken(); err != nil {
		t.Fatal(err)
	}
	f.SellerB.Set("active", false)
	mustSave(t, f.App, f.SellerB)
	code, body := f.do(t, "GET", "/test/actor", f.SellerB, nil)
	assertEq(t, code, 403)
	assertEq(t, data(body)["code"], any(ErrInactiveStaff))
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
