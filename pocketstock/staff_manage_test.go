package pocketstock

import "testing"

func pwBody(pw string) map[string]any {
	return map[string]any{"password": pw, "passwordConfirm": pw}
}

func canLogin(t *testing.T, f *fixture, identity, pw string) bool {
	t.Helper()
	code, body := f.do(t, "POST", "/api/collections/staff/auth-with-password", nil, map[string]any{"identity": identity, "password": pw})
	_, hasToken := body["token"]
	return code == 200 && hasToken
}

func TestStaffManage_AdminResetsPasswordWithoutOld(t *testing.T) {
	f := newFixture(t)
	code, _ := f.do(t, "PATCH", "/api/collections/staff/records/"+f.SellerB.Id, f.Admin, pwBody("brandnew123"))
	assertEq(t, code, 200)
	if !canLogin(t, f, "seller_b", "brandnew123") {
		t.Fatal("new password does not log in")
	}
}

func TestStaffManage_SellerCannotResetOthers(t *testing.T) {
	f := newFixture(t)
	code, _ := f.do(t, "PATCH", "/api/collections/staff/records/"+f.KeeperMain.Id, f.SellerB, pwBody("hijacked123"))
	if code == 200 {
		t.Fatal("seller reset another staff password")
	}
	if canLogin(t, f, f.KeeperMain.GetString("username"), "hijacked123") {
		t.Fatal("password was changed")
	}
}

func TestStaffManage_InactiveAdminCannotReset(t *testing.T) {
	f := newFixture(t)
	f.Admin.Set("active", false)
	mustSave(t, f.App, f.Admin)
	code, _ := f.do(t, "PATCH", "/api/collections/staff/records/"+f.SellerB.Id, f.Admin, pwBody("brandnew123"))
	if code == 200 {
		t.Fatal("inactive admin reset a password")
	}
	if canLogin(t, f, "seller_b", "brandnew123") {
		t.Fatal("password was changed")
	}
}

func TestStaffManage_SelfResetNeedsOldPassword(t *testing.T) {
	f := newFixture(t)
	url := "/api/collections/staff/records/" + f.SellerB.Id
	code, _ := f.do(t, "PATCH", url, f.SellerB, pwBody("selfchange123"))
	assertEq(t, code, 400)
	if canLogin(t, f, "seller_b", "selfchange123") {
		t.Fatal("password changed without oldPassword")
	}
	code, _ = f.do(t, "PATCH", url, f.SellerB, map[string]any{"password": "selfchange123", "passwordConfirm": "selfchange123", "oldPassword": "12345678"})
	assertEq(t, code, 200)
}
