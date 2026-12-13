package pocketstock

import (
	"bytes"
	"strings"
	"testing"

	"github.com/pocketbase/pocketbase/core"
)

// A fresh data dir has only the system migrations applied (app migrations run on serve), so
// `admin create` must apply the pending app migrations itself.
func TestAdminCreate_FreshDir(t *testing.T) {
	app := core.NewBaseApp(core.BaseAppConfig{DataDir: t.TempDir()})
	if err := app.Bootstrap(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = app.ResetBootstrapState() })
	Bind(app)

	if _, err := app.FindCollectionByNameOrId(ColStaff); err == nil {
		t.Fatal("precondition: staff collection should not exist before the app migrations run")
	}

	cmd := newAdminCmd(app)
	var out bytes.Buffer
	cmd.SetOut(&out)
	cmd.SetArgs([]string{"create", "boss", "12345678", "Boss"})
	if err := cmd.Execute(); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(out.String(), "Created admin boss") {
		t.Fatalf("output: %q", out.String())
	}
	boss, err := app.FindFirstRecordByFilter(ColStaff, "username = 'boss'")
	if err != nil {
		t.Fatal(err)
	}
	assertEq(t, isActiveAdmin(boss), true)
	assertEq(t, boss.ValidatePassword("12345678"), true)

	// running it again (migrations already applied) still works
	cmd = newAdminCmd(app)
	cmd.SetOut(&out)
	cmd.SetArgs([]string{"create", "boss2", "12345678", "Boss 2"})
	if err := cmd.Execute(); err != nil {
		t.Fatal(err)
	}
}
