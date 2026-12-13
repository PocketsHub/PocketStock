package pocketstock

import (
	"strings"

	"github.com/pocketbase/pocketbase"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/pocketstock/uiext"

	// register the PocketStock app migrations
	_ "github.com/pocketbase/pocketbase/pocketstock/psmigrations"
)

// swPath is where the extension's service worker is served, below the dashboard root.
const swPath = "extensions/pocketstock/sw.js"

// Bind registers the PocketStock hooks on the app. Later tasks add their binds here.
func Bind(app core.App) {
	bindCodeHooks(app)
	bindGuards(app)
	bindRoutes(app)
	app.OnServe().BindFunc(func(se *core.ServeEvent) error {
		se.UIExtensions = append(se.UIExtensions, core.UIExtension{Name: "pocketstock", FS: uiext.FS})
		// The extension files have no version in their URLs, so they must be revalidated on every
		// load or phones keep an old UI after an upgrade. This router-level middleware runs before
		// the "/_" group middleware, which only sets its long max-age when the header is still empty.
		se.Router.BindFunc(func(e *core.RequestEvent) error {
			if strings.HasPrefix(e.Request.URL.Path, "/_/extensions") {
				e.Response.Header().Set("Cache-Control", "no-cache")
				// The installable app's service worker lives with the extension files but has to
				// control the whole dashboard, so allow it the dashboard root as its scope.
				if p := e.Request.URL.Path; strings.HasSuffix(p, swPath) {
					e.Response.Header().Set("Service-Worker-Allowed", strings.TrimSuffix(p, swPath))
				}
			}
			return e.Next()
		})
		return se.Next()
	})
}

// Register binds the PocketStock hooks and adds the admin CLI command.
func Register(app *pocketbase.PocketBase) {
	Bind(app)
	app.RootCmd.AddCommand(newAdminCmd(app))
}
