package pocketstock

import (
	"testing"

	"github.com/pocketbase/pocketbase/core"
)

func errCode(t testing.TB, body map[string]any) string {
	t.Helper()
	data, _ := body["data"].(map[string]any)
	c, _ := data["code"].(string)
	return c
}

func TestHubs_OnlyOneMain(t *testing.T) {
	f := newFixture(t)
	code, body := f.do(t, "POST", "/api/collections/hubs/records", f.Admin, map[string]any{"name": "X", "type": "main", "active": true})
	assertEq(t, code, 400)
	assertEq(t, errCode(t, body), ErrMainHubExists)
}

func TestHubs_MainLocked(t *testing.T) {
	f := newFixture(t)
	url := "/api/collections/hubs/records/" + f.MainHub.Id
	code, body := f.do(t, "PATCH", url, f.Admin, map[string]any{"type": "secondary"})
	assertEq(t, code, 400)
	assertEq(t, errCode(t, body), ErrMainHubLocked)
	code, body = f.do(t, "PATCH", url, f.Admin, map[string]any{"active": false})
	assertEq(t, code, 400)
	assertEq(t, errCode(t, body), ErrMainHubLocked)
}

func TestHubs_InUseNotDeletable(t *testing.T) {
	f := newFixture(t)
	code, body := f.do(t, "DELETE", "/api/collections/hubs/records/"+f.HubB.Id, f.Admin, nil)
	assertEq(t, code, 400)
	assertEq(t, errCode(t, body), ErrHubInUse)

	col, _ := f.App.FindCollectionByNameOrId(ColHubs)
	h := core.NewRecord(col)
	h.Set("name", "Empty")
	h.Set("type", "secondary")
	h.Set("active", true)
	mustSave(t, f.App, h)
	code, _ = f.do(t, "DELETE", "/api/collections/hubs/records/"+h.Id, f.Admin, nil)
	assertEq(t, code, 204)
}

func newStaffBody(username string, roles []string, hub string) map[string]any {
	b := map[string]any{
		"username": username, "name": username, "roles": roles, "active": true,
		"language": "en", "password": "12345678", "passwordConfirm": "12345678",
	}
	if hub != "" {
		b["hub"] = hub
	}
	return b
}

func TestStaff_HubRequiredUnlessAdmin(t *testing.T) {
	f := newFixture(t)
	code, body := f.do(t, "POST", "/api/collections/staff/records", f.Admin, newStaffBody("s1", []string{RoleSeller}, ""))
	assertEq(t, code, 400)
	assertEq(t, errCode(t, body), ErrHubRequired)
	code, _ = f.do(t, "POST", "/api/collections/staff/records", f.Admin, newStaffBody("a2", []string{RoleAdmin}, ""))
	assertEq(t, code, 200)
}

func TestStaff_LastAdmin(t *testing.T) {
	f := newFixture(t)
	url := "/api/collections/staff/records/" + f.Admin.Id
	code, body := f.do(t, "PATCH", url, f.Admin, map[string]any{"active": false})
	assertEq(t, code, 400)
	assertEq(t, errCode(t, body), ErrLastAdmin)
	code, body = f.do(t, "DELETE", url, f.Admin, nil)
	assertEq(t, code, 400)
	assertEq(t, errCode(t, body), ErrLastAdmin)

	code, _ = f.do(t, "POST", "/api/collections/staff/records", f.Admin, newStaffBody("a2", []string{RoleAdmin}, ""))
	assertEq(t, code, 200)
	code, _ = f.do(t, "PATCH", url, f.Admin, map[string]any{"active": false})
	assertEq(t, code, 200)
}

func TestStaff_LastAdminRoleRemoval(t *testing.T) {
	f := newFixture(t)
	code, body := f.do(t, "PATCH", "/api/collections/staff/records/"+f.Admin.Id, f.Admin,
		map[string]any{"roles": []string{RoleSeller}, "hub": f.MainHub.Id})
	assertEq(t, code, 400)
	assertEq(t, errCode(t, body), ErrLastAdmin)
}
