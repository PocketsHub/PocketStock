package pocketstock

import (
	"net/http"
	"net/http/httptest"
	"os"
	"regexp"
	"strings"
	"testing"

	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
)

func TestUIExt_ErrorCodesInSync(t *testing.T) {
	src, err := os.ReadFile("uiext/files/lib/i18n.js")
	if err != nil {
		t.Fatal(err)
	}
	m := regexp.MustCompile(`(?s)ERROR_CODES\s*=\s*\[(.*?)\]`).FindSubmatch(src)
	if m == nil {
		t.Fatal("ERROR_CODES not found")
	}
	var got []string
	for _, s := range regexp.MustCompile(`"([a-z_]+)"`).FindAllSubmatch(m[1], -1) {
		got = append(got, string(s[1]))
	}
	if strings.Join(got, ",") != strings.Join(ErrorCodes, ",") {
		t.Fatalf("js %v != go %v", got, ErrorCodes)
	}
}

func TestUIExt_Served(t *testing.T) {
	f := newFixture(t)
	r, err := apis.NewRouter(f.App)
	if err != nil {
		t.Fatal(err)
	}
	se := &core.ServeEvent{App: f.App, Router: r}
	if err := f.App.OnServe().Trigger(se, func(e *core.ServeEvent) error {
		mux, err := e.Router.BuildMux()
		if err != nil {
			return err
		}
		get := func(path string) *httptest.ResponseRecorder {
			rec := httptest.NewRecorder()
			mux.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
			return rec
		}
		rec := get("/_/extensions.js")
		if rec.Code != 200 || !strings.Contains(rec.Body.String(), "pocketstock") {
			t.Errorf("extensions.js: %d", rec.Code)
		}
		if cc := rec.Header().Get("Cache-Control"); cc != "no-cache" {
			t.Errorf("extensions.js Cache-Control = %q, want no-cache", cc)
		}
		rec = get("/_/extensions/pocketstock/lib/money.js")
		if rec.Code != 200 {
			t.Errorf("money.js: %d", rec.Code)
		}
		if cc := rec.Header().Get("Cache-Control"); cc != "no-cache" {
			t.Errorf("money.js Cache-Control = %q, want no-cache", cc)
		}
		rec = get("/_/extensions/pocketstock/sw.js")
		if rec.Code != 200 {
			t.Errorf("sw.js: %d", rec.Code)
		}
		if h := rec.Header().Get("Service-Worker-Allowed"); h != "/_/" {
			t.Errorf("sw.js Service-Worker-Allowed = %q, want /_/", h)
		}
		rec = get("/_/extensions/pocketstock/manifest.json")
		if rec.Code != 200 || !strings.Contains(rec.Body.String(), "PocketStock") {
			t.Errorf("manifest.json: %d", rec.Code)
		}
		if h := rec.Header().Get("Service-Worker-Allowed"); h != "" {
			t.Errorf("manifest.json has Service-Worker-Allowed %q", h)
		}
		return nil
	}); err != nil {
		t.Fatal(err)
	}
}
