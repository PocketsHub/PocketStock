package pocketstock

import (
	"github.com/pocketbase/pocketbase"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/pocketstock/uiext"

	// register the PocketStock app migrations
	_ "github.com/pocketbase/pocketbase/pocketstock/psmigrations"
)

// Bind registers the PocketStock hooks on the app. Later tasks add their binds here.
func Bind(app core.App) {
	bindCodeHooks(app)
	bindGuards(app)
	bindRoutes(app)
	app.OnServe().BindFunc(func(se *core.ServeEvent) error {
		se.UIExtensions = append(se.UIExtensions, core.UIExtension{Name: "pocketstock", FS: uiext.FS})
		return se.Next()
	})
}

// Register binds the PocketStock hooks and adds the admin CLI command.
func Register(app *pocketbase.PocketBase) {
	Bind(app)
	app.RootCmd.AddCommand(newAdminCmd(app))
}
